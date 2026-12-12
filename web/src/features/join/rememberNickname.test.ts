import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rememberNickname } from "@/features/join/rememberNickname";
import { useJoinFormStore } from "@/features/join/stores/joinFormStore";

const saveLocalPreferences = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/shared/services/localPersistence", () => ({ saveLocalPreferences }));

beforeEach(() => {
  setActivePinia(createPinia());
  localStorage.clear();
  saveLocalPreferences.mockClear();
});

describe("rememberNickname", () => {
  it("puts the name into the join form, the stored nickname and the preferences", () => {
    useJoinFormStore().nickname = "roka";
    rememberNickname("Ex0-web");
    expect(useJoinFormStore().nickname).toBe("Ex0-web");
    expect(localStorage.getItem("skyspeak:nickname")).toBe("Ex0-web");
    expect(saveLocalPreferences).toHaveBeenCalledWith({ schemaVersion: 1, lastNickname: "Ex0-web" });
  });
});
