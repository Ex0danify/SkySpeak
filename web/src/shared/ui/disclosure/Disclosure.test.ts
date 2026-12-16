import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import Disclosure from "@/shared/ui/disclosure/Disclosure.vue";

const slots = { default: '<p data-test="content">Hidden text</p>' };

describe("Disclosure", () => {
  it("opens and closes from its title, which is a button", async () => {
    const wrapper = mount(Disclosure, { props: { title: "More" }, slots, attachTo: document.body });
    const trigger = wrapper.get("button");
    expect(trigger.text()).toBe("More");
    expect(trigger.attributes("aria-expanded")).toBe("false");
    expect(wrapper.find('[data-test="content"]').exists()).toBe(false);

    await trigger.trigger("click");
    expect(trigger.attributes("aria-expanded")).toBe("true");
    expect(wrapper.find('[data-test="content"]').exists()).toBe(true);

    await trigger.trigger("click");
    expect(wrapper.find('[data-test="content"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it("draws a box by default and none for the plain variant", () => {
    const boxed = mount(Disclosure, { props: { title: "More" }, slots });
    const plain = mount(Disclosure, { props: { title: "More", variant: "plain" }, slots });
    expect(boxed.classes()).toContain("border");
    expect(plain.classes()).not.toContain("border");
    expect(plain.get("button").classes()).toContain("text-accent");
  });

  it("keeps the content mounted but hidden while closed when asked to", async () => {
    const wrapper = mount(Disclosure, { props: { title: "More", keepMounted: true }, slots, attachTo: document.body });
    const content = wrapper.get('[data-test="content"]');
    const region = () => content.element.parentElement?.parentElement;
    expect(region()?.hasAttribute("hidden")).toBe(true);

    await wrapper.get("button").trigger("click");
    expect(region()?.hasAttribute("hidden")).toBe(false);
    wrapper.unmount();
  });

  it("passes the class to the wrapper", () => {
    const wrapper = mount(Disclosure, { props: { title: "More", class: "my-0.5" }, slots });
    expect(wrapper.classes()).toContain("my-0.5");
  });
});
