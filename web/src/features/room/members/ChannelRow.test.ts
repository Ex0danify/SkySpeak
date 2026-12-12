import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import ChannelRow from "@/features/room/members/ChannelRow.vue";
import type { TreeChannel } from "@/features/room/roomTypes";

const channel: TreeChannel = {
  id: "2",
  parentID: "0",
  order: "0",
  name: "Public",
  description: "",
  depth: 0,
  members: [],
  rootId: "2",
  isLastChild: true,
  ancestorLines: [],
};

function mountRow(extra: Partial<TreeChannel> = {}, props: { showOptions?: boolean } = {}) {
  return mount(ChannelRow, { props: { channel: { ...channel, ...extra }, active: false, dragOver: false, ...props } });
}

describe("ChannelRow options button", () => {
  it("is there only when asked for, named after the channel, and does not join the channel", async () => {
    expect(mountRow().findAll("button")).toHaveLength(1);
    const wrapper = mountRow({}, { showOptions: true });
    const options = wrapper.findAll("button")[1]!;
    expect(options.attributes("aria-label")).toBe("Options for Public");
    let joined = false;
    wrapper.element.addEventListener("click", () => (joined = true));
    await options.trigger("click");
    expect(joined).toBe(false);
  });
});

describe("ChannelRow password marker", () => {
  it("shows a lock with screen reader text for a protected channel", () => {
    const wrapper = mountRow({ hasPassword: true });
    expect(wrapper.find(".sr-only").text()).toBe("Password protected");
    expect(wrapper.find("svg").exists()).toBe(true);
  });

  it("shows nothing for an open channel", () => {
    expect(mountRow().text()).not.toContain("Password protected");
  });
});
