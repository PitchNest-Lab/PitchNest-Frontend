/** A short, in-memory ring buffer for PCM frames captured before a confirmed interruption. */
export class PcmPrebuffer {
  private frames: ArrayBuffer[] = [];

  constructor(private readonly maxFrames: number) {
    if (!Number.isSafeInteger(maxFrames) || maxFrames <= 0) {
      throw new Error("maxFrames must be a positive integer");
    }
  }

  push(frame: ArrayBuffer): void {
    this.frames.push(frame.slice(0));
    if (this.frames.length > this.maxFrames) {
      this.frames.splice(0, this.frames.length - this.maxFrames);
    }
  }

  drain(): ArrayBuffer[] {
    const frames = this.frames;
    this.frames = [];
    return frames;
  }

  clear(): void {
    this.frames = [];
  }

  get length(): number {
    return this.frames.length;
  }
}
