/* Palette constants the app reads at runtime. The color fitting lives in
   departmentPalette.ts, which only the build runs. */

/** Text on a department fill, primary first. The lower-emphasis greys are
 *  opaque: a faded --dept-on picks up the fill's hue and loses contrast. */
export const DEPT_ON = {
  light: ["#ffffff", "#f0f0f0", "#eaeaea"],
  dark: ["#f6f7f9", "#e8eaed", "#e2e4e8"],
} as const;

/** The legacy app's hexes, indexed by the "@N" custom_color roads save.
 *  They render through CUSTOM_SWATCHES in departmentPalette.ts. */
export const CUSTOM_COLORS = [
  "#b55757", "#b58657", "#b5b557", "#86b557", "#57b557", "#57b586",
  "#de4343", "#de9043", "#dede43", "#90de43", "#43de43", "#43de90",
  "#b51616", "#b56516", "#b5b516", "#65b516", "#16b516", "#16b565",
  "#57b5b5", "#5786b5", "#5757b5", "#8657b5", "#b557b5", "#b55786",
  "#43dede", "#4390de", "#4343de", "#9043de", "#de43de", "#de4390",
  "#16b5b5", "#1665b5", "#1616b5", "#6516b5", "#b516b5", "#b51665",
  "#000000", "#262626", "#4d4d4d", "#737373", "#999999", "#bfbfbf",
]; // prettier-ignore

/** Dark text for the light custom presets, primary first. */
export const CUSTOM_ON_DARK = ["#111111", "#222222", "#2c2c2c"] as const;
