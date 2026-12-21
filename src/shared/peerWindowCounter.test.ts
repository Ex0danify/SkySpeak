import { describe, expect, it } from "vitest";
import { PeerWindowCounter } from "./peerWindowCounter.js";

describe("PeerWindowCounter", () => {
  it("counts the hits of one peer and keeps peers apart", () => {
    const counter = new PeerWindowCounter(1000, 10);
    expect(counter.hit("a", 0)).toBe(1);
    expect(counter.hit("a", 10)).toBe(2);
    expect(counter.hit("b", 20)).toBe(1);
    expect(counter.count("a", 30)).toBe(2);
    expect(counter.count("c", 30)).toBe(0);
  });

  it("measures the window from the first hit and does not extend it", () => {
    const counter = new PeerWindowCounter(1000, 10);
    counter.hit("a", 100);
    counter.hit("a", 900);
    expect(counter.remainingMs("a", 900)).toBe(200);
    expect(counter.remainingMs("c", 900)).toBe(0);
  });

  it("ends the window exactly after its length and starts a new one", () => {
    const counter = new PeerWindowCounter(1000, 10);
    counter.hit("a", 0);
    expect(counter.count("a", 999)).toBe(1);
    expect(counter.count("a", 1000)).toBe(0);
    expect(counter.remainingMs("a", 1000)).toBe(0);
    expect(counter.hit("a", 1000)).toBe(1);
    expect(counter.remainingMs("a", 1000)).toBe(1000);
  });

  it("forgets a peer on reset", () => {
    const counter = new PeerWindowCounter(1000, 10);
    counter.hit("a", 0);
    counter.reset("a");
    expect(counter.count("a", 1)).toBe(0);
  });

  it("evicts the oldest of the peers with the fewest hits when the table is full", () => {
    const counter = new PeerWindowCounter(1000, 3);
    counter.hit("busy", 0);
    counter.hit("busy", 1);
    counter.hit("old", 2);
    counter.hit("new", 3);
    counter.hit("fresh", 4);
    expect(counter.count("busy", 5)).toBe(2);
    expect(counter.count("old", 5)).toBe(0);
    expect(counter.count("new", 5)).toBe(1);
    expect(counter.count("fresh", 5)).toBe(1);
  });

  it("evicts the oldest peer when every peer has the same hits", () => {
    const counter = new PeerWindowCounter(1000, 2);
    counter.hit("a", 0);
    counter.hit("b", 1);
    counter.hit("c", 2);
    expect(counter.count("a", 3)).toBe(0);
    expect(counter.count("b", 3)).toBe(1);
  });

  it("drops expired peers before it evicts a live one", () => {
    const counter = new PeerWindowCounter(1000, 2);
    counter.hit("gone", 0);
    counter.hit("live", 900);
    counter.hit("live", 950);
    counter.hit("new", 1100);
    expect(counter.count("live", 1100)).toBe(2);
    expect(counter.count("new", 1100)).toBe(1);
  });
});
