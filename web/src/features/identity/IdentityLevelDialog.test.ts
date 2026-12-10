import { flushPromises, mount } from "@vue/test-utils";
import { ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import IdentityLevelDialog from "@/features/identity/IdentityLevelDialog.vue";
import type { CreateResult, MintState, useIdentityManager } from "@/features/identity/useIdentityManager";
import type { StoredIdentity } from "@/shared/services/localPersistence";

type Manager = ReturnType<typeof useIdentityManager>;

const saved: StoredIdentity = { id: "a", label: "Alpha", privateMaterial: "x", createdAt: 0, lastUsedAt: 0 };

type Raise = (level: number, options: { signal?: AbortSignal }) => Promise<CreateResult>;

function fakeManager(raiseLevel: Raise, selectedId = "a") {
  const mintState = ref<MintState>({ phase: "idle" });
  const manager = {
    identities: ref([saved]),
    selectedId: ref(selectedId),
    mintState,
    raiseLevel: vi.fn<Raise>(async (level, options) => {
      mintState.value = { phase: "minting" };
      const result = await raiseLevel(level, options);
      mintState.value = result.ok ? { phase: "done" } : { phase: "error", code: result.code };
      return result;
    }),
  };
  return manager as unknown as Manager & { raiseLevel: typeof manager.raiseLevel };
}

async function mountDialog(manager: Manager, level = 24) {
  const wrapper = mount(IdentityLevelDialog, {
    props: { modelValue: true, "onUpdate:modelValue": () => {}, manager, level },
    attachTo: document.body,
  });
  await flushPromises(); // reka portals the dialog content on open
  return wrapper;
}

const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);

afterEach(() => {
  document.body.innerHTML = "";
});

describe("IdentityLevelDialog", () => {
  it("offers to raise the selected identity, and emits raised once it is saved", async () => {
    const manager = fakeManager(async () => ({ ok: true, identity: saved }));
    const wrapper = await mountDialog(manager);
    expect(document.body.textContent).toContain("security level 24 or higher");
    button("Raise to level 24 and join")!.click();
    await flushPromises();
    expect(manager.raiseLevel).toHaveBeenCalledWith(24, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(wrapper.emitted("raised")).toHaveLength(1);
    expect(wrapper.emitted("update:modelValue")).toEqual([[false]]);
  });

  it("offers a new identity when none is selected", async () => {
    await mountDialog(fakeManager(async () => ({ ok: true, identity: saved }), "gone"));
    expect(button("Create identity and join")).toBeDefined();
    expect(document.body.textContent).toContain("A new identity at that level");
  });

  it("names a failure and lets the user try again", async () => {
    const manager = fakeManager(async () => ({ ok: false, code: "MINT_BUSY" }));
    const wrapper = await mountDialog(manager);
    button("Raise to level 24 and join")!.click();
    await flushPromises();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("busy");
    expect(button("Raise to level 24 and join")!.disabled).toBe(false);
    expect(wrapper.emitted("raised")).toBeUndefined();
  });

  it("tells how long the search usually takes on this device once the speed is known", async () => {
    const manager = fakeManager(() => new Promise(() => {}));
    await mountDialog(manager);
    button("Raise to level 24 and join")!.click();
    await flushPromises();
    manager.mintState.value = { phase: "searching" };
    await flushPromises();
    expect(document.body.textContent).toContain("Raising security level…");
    manager.mintState.value = { phase: "searching", seconds: 150 };
    await flushPromises();
    expect(document.body.textContent).toContain("usually takes about 2 minutes on this device");
  });

  it("aborts a running raise when closed", async () => {
    let signal: AbortSignal | undefined;
    const manager = fakeManager((_level, options) => {
      signal = options.signal;
      return new Promise(() => {});
    });
    const wrapper = await mountDialog(manager);
    button("Raise to level 24 and join")!.click();
    await flushPromises();
    await wrapper.setProps({ modelValue: false });
    expect(signal?.aborted).toBe(true);
  });
});
