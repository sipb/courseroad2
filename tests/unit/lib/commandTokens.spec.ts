import { describe, expect, it } from "vitest";
import {
  buildSearchFilterGroups,
  emptyChosenFilters,
} from "../../../src/lib/filters";
import {
  chosenFiltersFor,
  genericTokens,
  TOKEN_DEFS,
} from "../../../src/lib/commandTokens";
import { SearchIndex } from "../../../src/lib/search";
import { GENERIC_COURSES, SUBJECTS, makeSubject } from "./fixtures";

describe("TOKEN_DEFS", () => {
  it("points every token at a filter that exists", () => {
    const groups = buildSearchFilterGroups();
    const empty = emptyChosenFilters();
    for (const token of TOKEN_DEFS) {
      expect(groups[token.group].filters[token.index], token.key).toBeDefined();
      expect(empty[token.group].length).toBe(
        groups[token.group].filters.length,
      );
    }
  });
});

describe("GIR subject tokens", () => {
  it("filter to exactly that GIR", () => {
    const index = new SearchIndex();
    index.setSubjects(SUBJECTS);
    const phy1 = TOKEN_DEFS.filter((t) => t.key === "phy1");
    const ids = index
      .search("", chosenFiltersFor(phy1))
      .map((s) => s.subject_id);
    // 8.02 is PHY2, so it stays out.
    expect(ids).toEqual(["8.01"]);
  });
});

describe("genericTokens", () => {
  it("maps a GIR generic to its GIR token", () => {
    expect(genericTokens(GENERIC_COURSES[0])).toEqual(["phy1"]);
  });

  it("maps a HASS generic to its HASS token", () => {
    expect(genericTokens(GENERIC_COURSES[1])).toEqual(["hass-a"]);
  });

  it("ignores the bare HASS a generic CI subject carries", () => {
    const ci = makeSubject({
      subject_id: "CI-HW",
      communication_requirement: "CI-HW",
      hass_attribute: "HASS",
    });
    expect(genericTokens(ci)).toEqual(["ci-hw"]);
  });

  it("combines CI and HASS for a CI-H HASS generic", () => {
    const both = makeSubject({
      subject_id: "CI-H HASS-S",
      communication_requirement: "CI-H",
      hass_attribute: "HASS-S",
    });
    expect(genericTokens(both)).toEqual(["ci-h", "hass-s"]);
  });

  it("maps Lab and REST", () => {
    expect(genericTokens(makeSubject({ gir_attribute: "LAB" }))).toEqual([
      "lab",
    ]);
    expect(genericTokens(makeSubject({ gir_attribute: "REST" }))).toEqual([
      "rest",
    ]);
  });
});
