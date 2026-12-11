import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import BrandMark from "@/shared/components/BrandMark.vue";

describe("BrandMark", () => {
  it("is hidden from screen readers without a label, so the product name next to it is not read twice", () => {
    const svg = mount(BrandMark).get("svg");
    expect(svg.attributes("aria-hidden")).toBe("true");
    expect(svg.attributes("role")).toBeUndefined();
  });

  it("is announced as an image with its label", () => {
    const svg = mount(BrandMark, { props: { label: "SkySpeak" } }).get("svg");
    expect(svg.attributes("role")).toBe("img");
    expect(svg.attributes("aria-label")).toBe("SkySpeak");
    expect(svg.attributes("aria-hidden")).toBeUndefined();
  });

  it("takes size classes from the caller", () => {
    expect(
      mount(BrandMark, { props: { class: "size-8" } })
        .get("svg")
        .classes(),
    ).toEqual(expect.arrayContaining(["block", "size-8"]));
  });
});
