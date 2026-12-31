/** GIR, HASS and CI attribute names and FireRoad search codes. */

import type { Subject } from "./types";

/** Code -> [name, FireRoad search code]. */
export const GIR_ATTRIBUTES: Record<string, [string, string]> = {
  PHY1: ["Physics 1 GIR", "p1"],
  PHY2: ["Physics 2 GIR", "p2"],
  CHEM: ["Chemistry GIR", "c"],
  BIOL: ["Biology GIR", "b"],
  CAL1: ["Calculus I GIR", "m1"],
  CAL2: ["Calculus II GIR", "m2"],
  LAB: ["Lab GIR", "l1"],
  REST: ["REST GIR", "r"],
};
export const HASS_ATTRIBUTES: Record<string, [string, string]> = {
  "HASS-A": ["HASS Arts", "ha"],
  "HASS-S": ["HASS Social Sciences", "hs"],
  "HASS-H": ["HASS Humanities", "hh"],
  "HASS-E": ["HASS Elective", "ht"],
};
export const CI_ATTRIBUTES: Record<string, [string, string]> = {
  "CI-H": ["Communication Intensive", "hc"],
  "CI-HW": ["Communication Intensive with Writing", "hw"],
};

/** LAB2 lives here, not in GIR_ATTRIBUTES: every key there becomes a generic course. */
const GIR_NAMES: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(GIR_ATTRIBUTES).map(([code, [name]]) => [code, name]),
  ),
  LAB2: "Half Lab GIR",
};

/** GIRs show by name; HASS and CI by code, with the full name as title. */
export interface SubjectAttribute {
  label: string;
  title?: string;
}

export function subjectAttributes(subject: Subject): SubjectAttribute[] {
  const out: SubjectAttribute[] = [];
  const gir = subject.gir_attribute;
  if (gir) {
    out.push({ label: GIR_NAMES[gir] ?? `${gir} GIR` });
  }
  for (const code of (subject.hass_attribute ?? "").split(",")) {
    if (code) {
      out.push({ label: code, title: HASS_ATTRIBUTES[code]?.[0] });
    }
  }
  const ci = subject.communication_requirement;
  if (ci) {
    out.push({ label: ci, title: CI_ATTRIBUTES[ci]?.[0] });
  }
  return out;
}
