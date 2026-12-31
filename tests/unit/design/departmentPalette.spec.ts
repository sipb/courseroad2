import { describe, expect, it } from "vitest";
import {
  CUSTOM_SWATCHES,
  DEPARTMENT_COLORS,
  contrastRatio,
} from "../../../src/design/departmentPalette";
import {
  CUSTOM_COLORS,
  CUSTOM_ON_DARK,
  DEPT_ON,
} from "../../../src/design/paletteConstants";

const THEMES = ["light", "dark"] as const;

describe("department palette", () => {
  it.each(THEMES)("gives every class a distinct %s color", (theme) => {
    const values = Object.values(DEPARTMENT_COLORS).map((c) => c[theme]);
    expect(new Set(values).size).toBe(values.length);
  });

  // --dept-on-2/-3 are lower-emphasis text on a full card fill, so they
  // need AA on every department, not just the primary on-color.
  it.each(THEMES)("keeps all %s on-colors at 4.5:1 on every fill", (theme) => {
    for (const [key, color] of Object.entries(DEPARTMENT_COLORS)) {
      for (const on of DEPT_ON[theme]) {
        expect(
          contrastRatio(on, color[theme]),
          `${on} on ${key}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps every custom preset's text at 4.5:1", () => {
    for (const { fill, on } of CUSTOM_SWATCHES) {
      for (const color of on) {
        expect(
          contrastRatio(color, fill),
          `${color} on ${fill}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps the custom presets distinct", () => {
    const fills = CUSTOM_SWATCHES.map((s) => s.fill);
    expect(new Set(fills).size).toBe(CUSTOM_COLORS.length);
  });

  it("renders a preset that already reads at its saved hex", () => {
    const reads = (fill: string) =>
      [DEPT_ON.light, CUSTOM_ON_DARK].some((on) =>
        on.every((o) => contrastRatio(o, fill) >= 4.5),
      );
    CUSTOM_COLORS.forEach((legacy, i) => {
      if (reads(legacy)) {
        expect(CUSTOM_SWATCHES[i].fill, legacy).toBe(legacy);
      }
    });
  });
});
