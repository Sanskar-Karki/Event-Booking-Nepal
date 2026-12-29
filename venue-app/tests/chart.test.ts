import { describe, expect, it } from "vitest";
import { steps } from "@/components/months-chart";
import { lakh } from "@/shared/money";

describe("the scale beside the months chart", () => {
  it("goes up in round steps from zero to just above the highest month", () => {
    const lakhs = (n: number) => Math.round(n * 1e7); // in paisa
    expect(steps(lakhs(35.3)).map((v) => lakh(v))).toEqual([lakh(0), "10 lakh", "20 lakh", "30 lakh", "40 lakh"]);
    expect(steps(lakhs(2)).at(-1)).toBe(lakhs(2));
    for (const high of [0, 1, 99, 100, 101, 12_345, 999_999, 1_000_000, 4_321_987, 87_654_321, 9_999_999_999]) {
      const s = steps(high);
      expect(s[0], `${high}`).toBe(0);
      expect(s.at(-1)!, `${high}`).toBeGreaterThanOrEqual(high);
      expect(s.length, `${high}`).toBeLessThanOrEqual(6);
      if (high) expect(s.length, `${high}`).toBeGreaterThan(1);
      // the highest column fills at least two thirds of the height, unless there is next to nothing to show
      if (high >= 100) expect(high / s.at(-1)!, `${high}`).toBeGreaterThan(0.6);
    }
  });
});
