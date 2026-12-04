import { describe, expect, it } from "vitest";
import { PcmPrebuffer } from "../lib/pcmPrebuffer";

function frame(value: number): ArrayBuffer {
  return new Uint8Array([value]).buffer;
}

function values(frames: ArrayBuffer[]): number[] {
  return frames.map((item) => new Uint8Array(item)[0]);
}

describe("PCM interruption prebuffer", () => {
  it("keeps the newest frames in capture order within its bound", () => {
    const buffer = new PcmPrebuffer(3);
    buffer.push(frame(1));
    buffer.push(frame(2));
    buffer.push(frame(3));
    buffer.push(frame(4));

    expect(buffer.length).toBe(3);
    expect(values(buffer.drain())).toEqual([2, 3, 4]);
    expect(buffer.length).toBe(0);
  });

  it("copies frames and clears buffered audio after drain or clear", () => {
    const buffer = new PcmPrebuffer(2);
    const original = new Uint8Array([7]);
    buffer.push(original.buffer);
    original[0] = 9;
    expect(values(buffer.drain())).toEqual([7]);

    buffer.push(frame(10));
    buffer.clear();
    expect(buffer.drain()).toEqual([]);
  });

  it("requires a positive integer frame limit", () => {
    expect(() => new PcmPrebuffer(0)).toThrow();
    expect(() => new PcmPrebuffer(1.5)).toThrow();
  });
});
