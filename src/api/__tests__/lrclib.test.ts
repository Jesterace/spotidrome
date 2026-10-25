import { describe, expect, it } from "vitest";
import { parseLrc } from "../lrclib";

describe("parseLrc", () => {
  it("parses plain timed lines", () => {
    expect(parseLrc("[00:01.50] Hello\n[00:03.00] World")).toEqual([
      { start: 1500, value: "Hello" },
      { start: 3000, value: "World" },
    ]);
  });

  it("splits lines with several timestamps and sorts by time", () => {
    expect(parseLrc("[ar:Someone]\n[00:10.00]Verse\n[00:05.00][00:20.00]Chorus\n")).toEqual([
      { start: 5000, value: "Chorus" },
      { start: 10000, value: "Verse" },
      { start: 20000, value: "Chorus" },
    ]);
  });

  it("applies the [offset:] tag (positive = sooner)", () => {
    expect(parseLrc("[offset:+500]\n[00:02.00]A")).toEqual([{ start: 1500, value: "A" }]);
    expect(parseLrc("[offset:-250]\n[00:02.00]A")).toEqual([{ start: 2250, value: "A" }]);
  });

  it("handles 1- and 2-digit fractions and 3-digit minutes", () => {
    expect(parseLrc("[00:02.5]A\n[00:02.05]B")).toEqual([
      { start: 2050, value: "B" },
      { start: 2500, value: "A" },
    ]);
    expect(parseLrc("[100:00.00]Long")).toEqual([{ start: 6_000_000, value: "Long" }]);
  });

  it("strips per-word timestamps and keeps empty gap lines", () => {
    expect(parseLrc("[00:01.00]<00:01.00>Hel<00:01.40>lo")).toEqual([{ start: 1000, value: "Hello" }]);
    expect(parseLrc("[00:04.00]")).toEqual([{ start: 4000, value: "" }]);
  });

  it("ignores untimed lines and metadata", () => {
    expect(parseLrc("just text\n\n[ti:Title]")).toEqual([]);
  });
});
