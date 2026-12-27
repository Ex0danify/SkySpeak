import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import Popover from "@/shared/ui/popover/Popover.vue";
import { settleOverlay } from "@/testSupport/settleOverlay";

afterEach(() => {
  document.body.innerHTML = "";
});

function mountPopover() {
  return mount(
    {
      components: { Popover },
      template: '<Popover label="Volume"><template #trigger><button type="button">Open</button></template><p>Panel</p></Popover>',
    },
    { attachTo: document.body },
  );
}

describe("Popover", () => {
  // A modal dialog marks everything outside it aria-hidden as it opens, so an element left behind would hide a popover opened later.
  it("leaves nothing in the page while it is closed", async () => {
    const wrapper = mountPopover();
    await settleOverlay();
    expect(document.body.children).toHaveLength(1);
    wrapper.unmount();
  });

  it("puts its panel in the page when it opens", async () => {
    const wrapper = mountPopover();
    wrapper.get("button").element.click();
    await settleOverlay();
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toBe("Panel");
    wrapper.unmount();
  });
});
