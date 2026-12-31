/**
 * The department and custom-activity palette, served as CSS by vite.config.ts.
 * Build-time only: the app imports paletteConstants.ts, never this file.
 * departmentPalette.spec.ts holds every fill in both themes to 4.5:1.
 */

import { CUSTOM_COLORS, CUSTOM_ON_DARK, DEPT_ON } from "./paletteConstants.ts";

type Rgb = [number, number, number];
export interface ThemedColor {
  light: string;
  dark: string;
}

function oklchToLinear(L: number, C: number, hueDegrees: number): Rgb {
  const h = (hueDegrees * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function inGamut(L: number, C: number, hueDegrees: number): boolean {
  return oklchToLinear(L, C, hueDegrees).every(
    (c) => c >= -1e-4 && c <= 1 + 1e-4,
  );
}

function oklchToRgb(L: number, C: number, hueDegrees: number): Rgb {
  return oklchToLinear(L, C, hueDegrees).map((c) => {
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
    return Math.min(1, Math.max(0, v));
  }) as Rgb;
}

function toLinear(v: number): number {
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function rgbToOklch(rgb: Rgb): { L: number; C: number; h: number } {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    C: Math.hypot(A, B),
    h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360,
  };
}

function hex([r, g, b]: Rgb): string {
  const to = (v: number) =>
    Math.round(v * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

function fromHex(value: string): Rgb {
  const n = parseInt(value.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function relativeLuminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two "#rrggbb" colors. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(fromHex(a));
  const lb = relativeLuminance(fromHex(b));
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/* Light caps chroma at 0.16 so neon legacy colors don't read as highlighters.
   Dark can't get much lighter and still carry light text, so it keeps 85% of
   the old chroma (capped at 0.14) to tell departments apart. */
interface ThemeFit {
  maxL: number;
  chromaScale: number;
  maxC: number;
}
const THEME_FIT: Record<"light" | "dark", ThemeFit> = {
  light: { maxL: 1, chromaScale: 1, maxC: 0.16 },
  dark: { maxL: 0.49, chromaScale: 0.85, maxC: 0.14 },
};

/**
 * The legacy app's color per department, so returning students recognize
 * it. THEME_FIT says how each theme renders it.
 */
const DEPARTMENTS: Record<string, string> = {
  // Engineering
  1: "#de4343", // Civil & Environmental
  2: "#de7643", // Mechanical
  3: "#4369de", // Materials
  6: "#4390de", // EECS
  10: "#b55757", // Chemical
  16: "#43b2de", // AeroAstro
  20: "#57b56e", // Biological Eng
  22: "#b55757", // Nuclear
  // Sciences
  5: "#43deaf", // Chemistry
  7: "#5779b5", // Biology
  8: "#8157b5", // Physics
  9: "#8143de", // Brain & Cog
  12: "#43de4f", // EAPS
  18: "#575db5", // Math
  // HASS
  4: "#57b563", // Architecture
  11: "#b55773", // Urban Studies
  14: "#de9043", // Economics
  15: "#b55c57", // Management
  17: "#de43b7", // Political Science
  24: "#7657b5", // Linguistics & Philosophy
  // Course 21 family
  21: "#57b573",
  "21A": "#57b573", // Anthropology
  "21G": "#57b599", // Global Languages
  "21H": "#57b5a5", // History
  "21L": "#57b5b2", // Literature
  "21M": "#57acb5", // Music
  "21T": "#5e9da6", // Theater Arts
  "21W": "#57b580", // Writing
  // Interdisciplinary & misc
  CC: "#4fde43", // Concourse
  CMS: "#57b58c", // Comparative Media
  CSB: "#579ab5", // Computational & Systems Bio
  EC: "#76b557", // Edgerton
  EM: "#576eb5", // Engineering and Management
  ES: "#5a57b5", // ESG
  HST: "#5779b5", // Health Sciences
  IDS: "#57b586", // IDSS
  MAS: "#57b55a", // Media Arts
  SCM: "#57b573", // Supply Chain
  STS: "#8f57b5", // Science, Technology & Society
  WGS: "#579fb5", // Women's & Gender Studies
  SP: "#4343de", // Special Programs (Interphase, Terrascope, ...)
  SWE: "#b56b57", // Engineering School-Wide
};

/** OKLCH hue offsets (degrees) for classes that would otherwise land on the
 *  same hex in either theme. */
const HUE_NUDGE: Record<string, number> = {
  "course-22": -3,
  "course-HST": 3,
  "course-21A": 2,
  "course-SCM": 4,
  "generic-HASS-S": 3,
};

/** ROTC: the legacy app painted all three the same grey; each gets a
 *  faint chroma at its own hue so they stay distinct. */
const ROTC: Record<string, [number, number]> = {
  AS: [250, 0.02], // Air Force
  MS: [40, 0.02], // Army
  NS: [150, 0.02], // Navy
};
/* The neutral grey's lightness at C≈0, so ROTC tints weigh the same. */
const NEUTRAL_LIGHT_L = 0.51;
const NEUTRAL_DARK_L = 0.48;

/** Generic categories, by the same legacy-color rule as departments. */
const GENERICS: Record<string, string> = {
  GIR: "#bf6139",
  "HASS-A": "#3997bf",
  "HASS-H": "#3946bf",
  "HASS-S": "#7c39bf",
  "HASS-E": "#39bf97",
  "CI-H": "#bf39b1",
  "CI-HW": "#bf3961",
};

/* "No department": a full-card fill like any department, so it needs the
   same 4.5:1 with the on-colors in both themes. */
const NEUTRAL: ThemedColor = { light: "#666666", dark: "#5c6168" };

/* The lightest shade at this hue and chroma (gamut allowing) that every
   on-color reads on. */
function fit(L: number, C: number, hue: number, on: readonly string[]): string {
  for (let l = L; l > 0; l -= 0.002) {
    let c = C;
    while (c > 0 && !inGamut(l, c, hue)) c -= 0.002;
    const fill = hex(oklchToRgb(l, Math.max(c, 0), hue));
    if (on.every((o) => contrastRatio(o, fill) >= 4.5)) return fill;
  }
  throw new Error(`no readable shade at hue ${hue}`);
}

function fromLegacy(legacy: string, nudge = 0): ThemedColor {
  const { L, C, h } = rgbToOklch(fromHex(legacy));
  const hue = (h + nudge + 360) % 360;
  const themed = (theme: "light" | "dark") => {
    const { maxL, chromaScale, maxC } = THEME_FIT[theme];
    return fit(
      Math.min(L, maxL),
      Math.min(C * chromaScale, maxC),
      hue,
      DEPT_ON[theme],
    );
  };
  return { light: themed("light"), dark: themed("dark") };
}

/** Keyed by colors.ts's color classes. */
export const DEPARTMENT_COLORS: Record<string, ThemedColor> = {
  ...Object.fromEntries(
    Object.entries(DEPARTMENTS).map(([dept, legacy]) => [
      `course-${dept}`,
      fromLegacy(legacy, HUE_NUDGE[`course-${dept}`]),
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(ROTC).map(([dept, [hue, chroma]]) => [
      `course-${dept}`,
      {
        light: hex(oklchToRgb(NEUTRAL_LIGHT_L, chroma, hue)),
        dark: hex(oklchToRgb(NEUTRAL_DARK_L, chroma, hue)),
      },
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(GENERICS).map(([key, legacy]) => [
      `generic-${key}`,
      fromLegacy(legacy, HUE_NUDGE[`generic-${key}`]),
    ]),
  ),
  "course-none": NEUTRAL,
};

export interface CustomSwatch {
  fill: string;
  on: readonly [string, string, string];
}

function mix(rgb: Rgb, toward: number, t: number): Rgb {
  return rgb.map((v) => v + (toward - v) * t) as Rgb;
}

/* Same in both themes, so each takes whichever text reads on it; a
   mid-tone neither clears is shaded until one does. */
function readableSwatch(legacy: string): CustomSwatch {
  const sets = [
    { on: DEPT_ON.light, toward: 0 },
    { on: CUSTOM_ON_DARK, toward: 1 },
  ];
  for (let step = 0; step <= 50; step++) {
    for (const { on, toward } of sets) {
      const fill = hex(mix(fromHex(legacy), toward, step / 100));
      if (on.every((o) => contrastRatio(o, fill) >= 4.5)) {
        return { fill, on };
      }
    }
  }
  throw new Error(`no readable text for ${legacy}`);
}

/** What each custom preset renders as: CUSTOM_COLORS is what roads save. */
export const CUSTOM_SWATCHES: CustomSwatch[] =
  CUSTOM_COLORS.map(readableSwatch);

export function departmentColorsCss(): string {
  const block = (theme: "light" | "dark") => [
    ...Object.entries(DEPARTMENT_COLORS).map(
      ([key, color]) => `  --dept-${key}: ${color[theme]};`,
    ),
    `  --dept-on: ${DEPT_ON[theme][0]};`,
    `  --dept-on-2: ${DEPT_ON[theme][1]};`,
    `  --dept-on-3: ${DEPT_ON[theme][2]};`,
  ];
  return [
    ":root {",
    ...block("light"),
    ...CUSTOM_SWATCHES.flatMap(({ fill, on }, i) => [
      `  --custom-color-${i}: ${fill};`,
      `  --custom-color-${i}-on: ${on[0]};`,
      `  --custom-color-${i}-on-2: ${on[1]};`,
      `  --custom-color-${i}-on-3: ${on[2]};`,
    ]),
    "}",
    "",
    '[data-theme="dark"] {',
    ...block("dark"),
    "}",
    "",
  ].join("\n");
}
