import { describe, expect, it, vi } from "vitest";
import { useNicknameChange } from "@/features/room/profile/useNicknameChange";

describe("useNicknameChange", () => {
  it("renames on the server and then hands the name on to the next join", async () => {
    const calls: string[] = [];
    const setNickname = vi.fn(async (nickname: string) => void calls.push(`server:${nickname}`));
    const rememberNickname = vi.fn((nickname: string) => void calls.push(`remember:${nickname}`));
    await useNicknameChange({ setNickname, rememberNickname })("Ex0-web");
    expect(calls).toEqual(["server:Ex0-web", "remember:Ex0-web"]);
  });

  it("remembers nothing when the server refuses", async () => {
    const setNickname = vi.fn().mockRejectedValue(new Error("taken"));
    const rememberNickname = vi.fn();
    await expect(useNicknameChange({ setNickname, rememberNickname })("Ex0-web")).rejects.toThrow("taken");
    expect(rememberNickname).not.toHaveBeenCalled();
  });
});
