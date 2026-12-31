/**
 * Renders a road as a self-contained, typeset SVG poster: the whole-road
 * canvas in print/image form, independent of the live DOM, no app
 * chrome. Vector so it scales cleanly; rasterizeToPng turns it into a
 * PNG via an offscreen canvas, no external dependencies.
 */

import type { CatalogView, Road } from "./types";
import { courseColorStyle, resolveCssColor } from "./colors";
import { DEPT_ON } from "../design/paletteConstants";
import { semesterInformation } from "./hours";
import {
  NUM_SEMESTERS,
  YEAR_NAMES,
  baseYear,
  semesterForYear,
  semesterCalendarYearShort,
  semesterType,
} from "./offering";
import { saveFile, type SaveFileOutcome } from "./download";
import overpassUrl from "@fontsource-variable/overpass/files/overpass-latin-wght-normal.woff2?url";

let fontFaceCss = "";
let fontFacesPromise: Promise<void> | undefined;

async function toBase64(url: string): Promise<string> {
  const buffer = await (await fetch(url)).arrayBuffer();
  let binary = "";
  for (const byte of new Uint8Array(buffer)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/** Fetch and cache the poster's embedded fonts once; safe to call repeatedly. */
export function preparePosterFonts(): Promise<void> {
  fontFacesPromise ??= (async () => {
    try {
      const sans = await toBase64(overpassUrl);
      fontFaceCss =
        `<style>` +
        `@font-face{font-family:'Overpass Variable';font-weight: 100 900;src:url(data:font/woff2;base64,${sans}) format('woff2');}` +
        `</style>`;
    } catch {
      // Offline or blocked: renders with the system font instead.
      fontFaceCss = "";
    }
  })();
  return fontFacesPromise;
}

export interface PosterTheme {
  bg: string;
  surface: string;
  /* term-cell working surface */
  cell: string;
  line: string;
  /* the current term's border: heavier than a hairline, never cardinal */
  lineStrong: string;
  ink: string;
  ink2: string;
  ink3: string;
  /* the Now label, the poster's one cardinal mark besides the wordmark */
  brandInk: string;
  /* used for text contrast */
  deptOn: string;
  deptOn2: string;
}

/* Mirrors of tokens.css, since the poster renders outside the app's
   stylesheet. poster.spec.ts fails if one drifts. */
const LIGHT_THEME: PosterTheme = {
  bg: "#eef1f3",
  surface: "#ffffff",
  cell: "#ffffff",
  line: "#dde2e5",
  lineStrong: "#c3c9ce",
  ink: "#191c20",
  ink2: "#484d54",
  ink3: "#62676f",
  brandInk: "#a31f34",
  deptOn: DEPT_ON.light[0],
  deptOn2: DEPT_ON.light[1],
};

/* --base-mark: the wordmark tile is cardinal in both themes, so it is not part
   of PosterTheme. */
export const MARK_TILE = "#a31f34";

const DARK_THEME: PosterTheme = {
  bg: "#10141b",
  surface: "#171b23",
  cell: "#1e232c",
  line: "#262b35",
  lineStrong: "#383f4c",
  ink: "#ececee",
  ink2: "#b6b7bc",
  ink3: "#999ba1",
  brandInk: "#e06c7e",
  deptOn: DEPT_ON.dark[0],
  deptOn2: DEPT_ON.dark[1],
};

/** Both theme tables, exported for the tokens.css sync test. */
export const POSTER_THEMES: Record<"light" | "dark", PosterTheme> = {
  light: LIGHT_THEME,
  dark: DARK_THEME,
};

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Restrict a value to a safe CSS color token before it is interpolated
 * into an SVG `fill` attribute: courseColor() can echo a subject_id into
 * the token, so a hostile id could otherwise break out of the attribute.
 * Closed by construction, no escaping needed.
 */
export function sanitizeColorToken(value: string | undefined): string {
  const v = (value ?? "").trim();
  if (
    /^#[0-9a-fA-F]{3,8}$/.test(v) || // hex
    /^rgba?\([\d.,%\s/]+\)$/.test(v) || // rgb()/rgba() (getComputedStyle form)
    /^hsla?\([\d.,%\s/]+\)$/.test(v) || // hsl()/hsla()
    /^var\(--[\w-]+\)$/.test(v) || // a bare CSS custom property
    /^[a-zA-Z]+$/.test(v) // a named color
  ) {
    return v;
  }
  return "#888888";
}

/** Resolve a CSS var or literal color through the live document. */
function resolveColor(value: string | undefined): string {
  return sanitizeColorToken(resolveCssColor(value ?? "") || "#888888");
}

export interface PosterOptions {
  userYear: number;
  dark: boolean;
  hideIAP: boolean;
}

/** Build an SVG poster string for a road. */
export function buildRoadPoster(
  road: Road,
  catalog: CatalogView,
  options: PosterOptions,
): string {
  const theme = POSTER_THEMES[options.dark ? "dark" : "light"];
  const base = baseYear(options.userYear);
  const selected = road.contents.selectedSubjects;
  const currentSemester = semesterForYear(options.userYear);

  // Which terms to draw: Prior Credit (if used) + 4 or 5 years × 3.
  const usesFifth = selected.slice(13, NUM_SEMESTERS).some((b) => b.length > 0);
  const usesPrior = selected[0].length > 0;
  const years = usesFifth ? 5 : 4;

  const padding = 56;
  const colGap = 20;
  const rowGap = 28;
  const colWidth = options.hideIAP ? 330 : 220;
  const headerH = 120;
  const termHeaderH = 44;
  const cardH = 30;
  const cardGap = 6;

  const cols = options.hideIAP ? 2 : 3; // Fall, IAP, Spring
  const width = padding * 2 + colWidth * cols + colGap * (cols - 1);

  // Compute per-term card counts to size rows.
  const maxCardsByYear: number[] = [];
  for (let y = 0; y < years; y++) {
    let maxCards = 0;
    for (let c = 0; c < 3; c++) {
      if (!options.hideIAP || c !== 1) {
        maxCards = Math.max(maxCards, selected[1 + y * 3 + c].length);
      }
    }
    maxCardsByYear.push(maxCards);
  }

  const parts: string[] = [];
  let cursorY = headerH;

  // Prior credit strip
  if (usesPrior) {
    const priorH = termHeaderH + selected[0].length * (cardH + cardGap) + 16;
    parts.push(
      termBlock(
        "Prior credit",
        "",
        selected[0],
        padding,
        cursorY,
        width - padding * 2,
        theme,
        { isPrior: true, isCurrent: false },
      ),
    );
    cursorY += priorH + rowGap;
    void priorH;
  }

  // Year rows
  for (let y = 0; y < years; y++) {
    const rowH = termHeaderH + maxCardsByYear[y] * (cardH + cardGap) + 16;
    parts.push(
      `<text x="${padding}" y="${cursorY - 8}" font-family="'Overpass Variable',sans-serif" font-size="16" font-weight="600" fill="${theme.ink}">${esc(YEAR_NAMES[y])}</text>`,
    );
    for (let c = 0; c < 3; c++) {
      const index = 1 + y * 3 + c;
      if (options.hideIAP && c === 1) continue;
      const x =
        padding +
        c * (colWidth + colGap) -
        (options.hideIAP && c > 1 ? colGap + colWidth : 0);
      const season = semesterType(index);
      const yr = semesterCalendarYearShort(index, base);
      parts.push(
        termBlock(
          season,
          `’${yr}`,
          selected[index],
          x,
          cursorY,
          colWidth,
          theme,
          { isPrior: false, isCurrent: index === currentSemester },
        ),
      );
    }
    cursorY += rowH + rowGap;
  }

  const height = cursorY + padding - rowGap;

  // Header
  const totalUnits = selected.reduce(
    (sum, bucket) => sum + semesterInformation(bucket, catalog).totalUnits,
    0,
  );
  const header = `
    <rect x="0" y="0" width="${width}" height="${height}" fill="${theme.bg}"/>
    <g transform="translate(${padding} ${padding - 8})">
      <rect x="0" y="0" width="24" height="24" rx="3" fill="${MARK_TILE}"/>
      <path d="M2.077 18.449A2 2 0 0 0 4 21h16a2 2 0 0 0 1.924-2.55l-4-14A2 2 0 0 0 16 3H8a2 2 0 0 0-1.924 1.45z" fill="#ffffff" stroke="${MARK_TILE}" stroke-width="2.5"/>
      <line x1="12" y1="21" x2="12" y2="17" stroke="${MARK_TILE}" stroke-width="2.1" stroke-linecap="round"/>
      <line x1="12" y1="12" x2="12" y2="9" stroke="${MARK_TILE}" stroke-width="1.9" stroke-linecap="round"/>
      <line x1="12" y1="5" x2="12" y2="3" stroke="${MARK_TILE}" stroke-width="1.7" stroke-linecap="round"/>
    </g>
    <text x="${padding + 34}" y="${padding + 10}" font-family="'Overpass Variable',sans-serif" font-size="22" font-weight="600" fill="${theme.ink}">${esc(truncateTitle(road.name))}</text>
    <text x="${padding + 34}" y="${padding + 32}" font-family="'Overpass Variable',sans-serif" font-size="13" fill="${theme.ink3}">${totalUnits} units</text>
    <text x="${width - padding}" y="${padding + 32}" text-anchor="end" font-family="'Overpass Variable',sans-serif" font-size="13" fill="${theme.ink3}">Planned in CourseRoad</text>
  `;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
${fontFaceCss}
${header}
${parts.join("\n")}
</svg>`;
}

/**
 * SVG text does not wrap or clip, so the title is capped like subject
 * titles: 48 characters of 22px Overpass fit the 812px sheet. Sliced
 * by code point so the cut never splits an astral character.
 */
function truncateTitle(name: string): string {
  const chars = Array.from(name);
  return chars.length > 48 ? chars.slice(0, 45).join("") + "..." : name;
}

interface TermBlockFlags {
  /** Prior credit: sentence-case label, transparent dashed box, never "now". */
  isPrior: boolean;
  /** TermCell.is-current: line-strong border, ink label, a "Now" label. */
  isCurrent: boolean;
}

function termBlock(
  season: string,
  yearLabel: string,
  subjects: Road["contents"]["selectedSubjects"][number],
  x: number,
  y: number,
  w: number,
  theme: PosterTheme,
  { isPrior, isCurrent }: TermBlockFlags,
): string {
  const cardH = 30;
  const cardGap = 6;
  const headerH = 44;
  const blockH = headerH + subjects.length * (cardH + cardGap) + 8;
  const parts: string[] = [];
  // TermCell: --base-cell (not --base-surface), --radius-md (6px, not 10), and
  // prior credit sits on a dashed, transparent (not filled) box.
  parts.push(
    `<rect x="${x}" y="${y}" width="${w}" height="${blockH}" rx="6" ` +
      `fill="${isPrior ? "none" : theme.cell}" stroke="${isCurrent ? theme.lineStrong : theme.line}" ` +
      `stroke-width="1"${isPrior ? ' stroke-dasharray="4 3"' : ""}/>`,
  );
  if (isPrior) {
    // Prior credit is a row name, not a column header: sentence case, no
    // caps treatment (TermCell's .term-name.is-prior).
    parts.push(
      `<text x="${x + 14}" y="${y + 24}" font-family="'Overpass Variable',sans-serif" font-size="12.5" fill="${theme.ink3}">${esc(season)}</text>`,
    );
  } else {
    // TermCell's .term-name: ink while current, the year at full ink-3
    // (any fade takes it under 4.5:1), then the inline Now label.
    parts.push(
      `<text x="${x + 14}" y="${y + 24}" font-family="'Overpass Variable',sans-serif" font-size="12.5" font-weight="500" fill="${isCurrent ? theme.ink : theme.ink3}">` +
        `<tspan>${esc(season)}</tspan><tspan dx="3" fill="${theme.ink3}">${esc(yearLabel)}</tspan>` +
        (isCurrent
          ? `<tspan dx="8" font-size="11" font-weight="700" fill="${theme.brandInk}">Now</tspan>`
          : "") +
        `</text>`,
    );
  }
  let cy = y + headerH;
  for (const subj of subjects) {
    // The subject's color fills the whole card (tokens.css, "Course chips
    // and cards").
    const style = courseColorStyle(subj);
    const color = resolveColor(style["--dept-color"]);
    // custom presets carry their own text greys (departmentPalette.ts)
    const on =
      style["--dept-on"] !== undefined
        ? resolveColor(style["--dept-on"])
        : theme.deptOn;
    const on2 =
      style["--dept-on-2"] !== undefined
        ? resolveColor(style["--dept-on-2"])
        : theme.deptOn2;
    parts.push(
      `<rect x="${x + 10}" y="${cy}" width="${w - 20}" height="${cardH}" rx="4" fill="${color}"/>`,
    );
    // A subject missing subject_id/title (a pre-migration save or a
    // malformed import) must not take down the whole poster.
    const subjectId = subj.subject_id ?? "?";
    parts.push(
      `<text x="${x + 14}" y="${cy + 13}" font-family="'Overpass Variable',sans-serif" font-size="11" font-weight="700" fill="${on}">${esc(subjectId)}</text>`,
    );
    const rawTitle = subj.title ?? "";
    const title =
      rawTitle.length > 38 ? rawTitle.slice(0, 35) + "..." : rawTitle;
    parts.push(
      `<text x="${x + 14}" y="${cy + 24}" font-family="'Overpass Variable',sans-serif" font-size="10" fill="${on2}">${esc(title)}</text>`,
    );
    cy += cardH + cardGap;
  }
  return parts.join("\n");
}

/** Rasterize an SVG string to a PNG data URL via an offscreen canvas. */
export function rasterizeToPng(svg: string, scale = 2): Promise<string> {
  return new Promise((resolve, reject) => {
    const widthMatch = /width="(\d+)"/.exec(svg);
    const heightMatch = /height="(\d+)"/.exec(svg);
    const w = widthMatch ? Number(widthMatch[1]) : 1000;
    const h = heightMatch ? Number(heightMatch[1]) : 1400;
    const img = new Image();
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = w * scale;
      canvas.height = h * scale;
      const ctx = canvas.getContext("2d");
      if (ctx === null) {
        reject(new Error("no 2d context"));
        return;
      }
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

export async function savePng(
  dataUrl: string,
  filename: string,
): Promise<SaveFileOutcome> {
  const blob = await (await fetch(dataUrl)).blob();
  return saveFile(new File([blob], filename, { type: "image/png" }), dataUrl);
}
