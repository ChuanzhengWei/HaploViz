import { describe, expect, it } from "vitest";

import { arcPath } from "./geometry";

describe("arcPath", () => {
  it("draws a full circle with two SVG arcs", () => {
    const path = arcPath(0, 0, 10, 0, 360);
    expect(path.match(/\bA\b/g)).toHaveLength(2);
    expect(path).not.toContain("L ");
  });

  it("draws an ordinary pie slice from the center", () => {
    expect(arcPath(0, 0, 10, 0, 90)).toContain("L ");
  });
});
