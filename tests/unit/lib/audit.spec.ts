import { describe, expect, it } from "vitest";
import {
  dominantDepartment,
  groupSummary,
  subjectUses,
  assignListIDs,
  isIgnored,
  isPetitioned,
  manualProgress,
  programSubtitle,
  sortCoursesList,
  thresholdParts,
} from "../../../src/lib/audit";
import type { ReqListEntry, RequirementNode } from "../../../src/lib/types";
import { reqTree, type PartialReqNode } from "./fixtures";

function entry(key: string, title: string): ReqListEntry {
  return {
    key,
    "short-title": title,
    "medium-title": title,
    title,
    "title-no-degree": title,
  };
}

describe("sortCoursesList", () => {
  it("orders majors numerically first, then minors, then others", () => {
    const list = [
      entry("girs", "GIRs"),
      entry("minor21M", "21M Minor"),
      entry("major18", "18 Major"),
      entry("major6-3", "6-3 Major"),
      entry("major2", "2 Major"),
    ];
    const sorted = sortCoursesList(list).map((c) => c.key);
    expect(sorted).toEqual([
      "major2",
      "major6-3",
      "major18",
      "minor21M",
      "girs",
    ]);
  });

  it("reads a trailing letter as part of the course number", () => {
    const list = [
      entry("major21M", "21M Major"),
      entry("major6", "6 Major"),
      entry("major18", "18 Major"),
    ];
    expect(sortCoursesList(list).map((c) => c.key)).toEqual([
      "major6",
      "major18",
      "major21M",
    ]);
  });

  it("breaks a numeric tie by the full title", () => {
    const list = [
      entry("major6-2", "6-2 Major"),
      entry("major6-1", "6-1 Major"),
    ];
    expect(sortCoursesList(list).map((c) => c.key)).toEqual([
      "major6-1",
      "major6-2",
    ]);
  });

  it("keeps non-numeric majors after numeric ones, in input order", () => {
    const list = [
      entry("majorWGS", "wgs Major"),
      entry("majorCMS", "cms Major"),
      entry("major18", "18 Major"),
    ];
    // Non-numeric pairs compare as equal, so their input order is
    // preserved by the stable sort.
    expect(sortCoursesList(list).map((c) => c.key)).toEqual([
      "major18",
      "majorWGS",
      "majorCMS",
    ]);
  });
});

describe("assignListIDs", () => {
  it("strips .reql, assigns hierarchical ids and unique keys", () => {
    const tree = reqTree({
      "list-id": "major6.reql",
      reqs: [{ reqs: [{ req: "6.0001" }], "list-id": "x" }, { req: "8.01" }],
    });
    assignListIDs(tree, 0);
    expect(tree["list-id"]).toBe("major6");
    expect(tree.uniqueKey).toBe("0-major6");
    expect(tree.reqs![0]["list-id"]).toBe("major6.0");
    expect(tree.reqs![0].reqs![0]["list-id"]).toBe("major6.0.0");
    expect(tree.reqs![1]["list-id"]).toBe("major6.1");
  });
});

describe("petition state", () => {
  const assertions = {
    "major6.0": { substitutions: ["8.01"] },
    "major6.1": { ignore: true },
    "major6.3": { override: 4 },
  };

  it("detects petitioned requirements", () => {
    expect(isPetitioned(assertions, "major6.0")).toBe(true);
    expect(isPetitioned(assertions, "major6.1")).toBe(false);
    expect(isPetitioned(assertions, "major6.2")).toBe(false);
    expect(isPetitioned(assertions, undefined)).toBe(false);
    // A typed count is not a substitution.
    expect(isPetitioned(assertions, "major6.3")).toBe(false);
  });

  it("reads a typed count from the assertion, then the deprecated map", () => {
    const contents = {
      progressAssertions: assertions,
      progressOverrides: { "major6.3": 1, "major6.4": 2 },
    };
    expect(manualProgress(contents, "major6.3")).toBe(4);
    expect(manualProgress(contents, "major6.4")).toBe(2);
    expect(manualProgress(contents, "major6.5")).toBeUndefined();
  });

  it("detects ignored requirements", () => {
    expect(isIgnored(assertions, "major6.1")).toBe(true);
    expect(isIgnored(assertions, "major6.0")).toBe(false);
    expect(isIgnored(assertions, "nope")).toBe(false);
  });
});

describe("subjectUses", () => {
  // Trimmed from FireRoad's 18 (General) progress for a real road.
  const tree = reqTree({
    title: "18 Major (General)",
    reqs: [
      {
        title: "Required Subjects",
        reqs: [{ req: "18.03", sat_courses: ["18.03"], fulfilled: true }],
      },
      {
        title: "Restricted Electives",
        reqs: [
          {
            reqs: [
              { req: "18.06", sat_courses: ["18.06"], fulfilled: true },
              { req: "18.701", sat_courses: ["18.701"], fulfilled: true },
            ],
          },
          {
            req: "6 subjects (first decimal ≥ 1)",
            "plain-string": true,
            sat_courses: ["18.300"],
          },
        ],
      },
      {
        title: "Communication-Intensive Subjects",
        reqs: [{ req: "18.200", sat_courses: ["18.200", "18.06"] }],
      },
    ],
  });

  it("names the requirement group each subject already counts toward", () => {
    const uses = subjectUses(tree);
    expect(uses.get("18.03")).toEqual(["Required Subjects"]);
    expect(uses.get("18.06")).toEqual([
      "Restricted Electives",
      "Communication-Intensive Subjects",
    ]);
  });

  it("ignores plain-string leaves, whose subjects are only a choice", () => {
    expect(subjectUses(tree).has("18.300")).toBe(false);
  });
});

describe("programSubtitle", () => {
  const list = [
    {
      ...entry("major6-3", "6-3 Major"),
      "title-no-degree": "Computer Science",
    },
    { ...entry("girs", "GIRs"), "title-no-degree": "" },
    { ...entry("x", "Same"), "title-no-degree": " Same " },
    {
      ...entry("minor15F", "15 Minor (Finance)"),
      "title-no-degree": "Finance",
    },
  ];

  it("gives the program's title without the degree", () => {
    expect(programSubtitle(list, "major6-3")).toBe("Computer Science");
  });

  it("gives nothing when it is empty, in the title already, or unknown", () => {
    expect(programSubtitle(list, "girs")).toBeUndefined();
    expect(programSubtitle(list, "x")).toBeUndefined();
    expect(programSubtitle(list, "minor15F")).toBeUndefined();
    expect(programSubtitle(list, "nope")).toBeUndefined();
  });
});

describe("dominantDepartment", () => {
  // Shaped like 21S's Anthropology track in FireRoad's data.
  const anthropology = reqTree({
    title: "Anthropology",
    reqs: [
      { req: "8 elective subjects", "plain-string": true },
      { reqs: [{ req: "21A.00" }, { req: "21A.01" }, { req: "21A.157" }] },
    ],
  });

  it("names the department a track's subjects come from", () => {
    expect(dominantDepartment(anthropology)).toBe("21A");
  });

  it("names none for a mix, such as all of 21S", () => {
    const humanities = reqTree({
      reqs: [
        anthropology,
        { reqs: [{ req: "21H.001" }, { req: "21H.002" }, { req: "21H.003" }] },
      ],
    });
    expect(dominantDepartment(humanities)).toBeUndefined();
  });

  it("needs two subjects, and skips text and attribute leaves", () => {
    expect(
      dominantDepartment(
        reqTree({ reqs: [{ req: "17.55" }, { req: "GIR:PHY1" }] }),
      ),
    ).toBeUndefined();
    expect(
      dominantDepartment(reqTree({ req: "6 subjects", "plain-string": true })),
    ).toBeUndefined();
  });
});

describe("thresholdParts", () => {
  const parts = (node: Partial<RequirementNode>) =>
    thresholdParts(node as RequirementNode);

  it("keeps a plain threshold as its text", () => {
    expect(parts({ "threshold-desc": " select any 6 units " })).toEqual({
      optional: false,
      text: "select any 6 units",
    });
  });

  it("reads optional from the text, keeping only a category clause", () => {
    expect(parts({ "threshold-desc": "optional - select any" })).toEqual({
      optional: true,
      text: "",
    });
    expect(
      parts({
        "threshold-desc": "optional - select any from at least 2 categories",
      }),
    ).toEqual({ optional: true, text: "from at least 2 categories" });
  });

  it("reads optional from a zero cutoff, not from max", () => {
    expect(
      parts({ threshold: { type: "GTE", cutoff: 0, criterion: "subjects" } })
        .optional,
    ).toBe(true);
    expect(parts({ max: 0 }).optional).toBe(false);
  });
});

describe("groupSummary", () => {
  const group = (reqs: PartialReqNode[]) => reqTree({ reqs });

  it("names a group by its children's ids, else their titles", () => {
    expect(groupSummary(group([{ req: "4.021" }, { req: "4.02A" }]))).toBe(
      "4.021, 4.02A",
    );
    expect(
      groupSummary(
        group([{ req: "8.01", title: "Physics I" }, { title: "Lab" }]),
      ),
    ).toBe("8.01, Lab");
  });

  it("names two and counts the rest, but never '+1 more'", () => {
    const ids = (n: number) =>
      group(
        ["5.03", "5.07", "5.13", "5.36", "5.37"]
          .slice(0, n)
          .map((req) => ({ req })),
      );
    expect(groupSummary(ids(3))).toBe("5.03, 5.07, 5.13");
    expect(groupSummary(ids(5))).toBe("5.03, 5.07 +3 more");
  });

  it("only counts a long group", () => {
    const subjects = Array.from({ length: 28 }, (_, i) => ({ req: `6.${i}` }));
    expect(groupSummary(group(subjects))).toBe("28 subjects");
    const pair = { reqs: [{ req: "6.100A" }, { req: "16.C20" }] };
    expect(groupSummary(group([...subjects.slice(0, 5), pair]))).toBe(
      "6 requirements",
    );
  });

  it("counts untitled subgroups instead of spelling them out", () => {
    // major6-3's programming requirement: one subject or one of four pairs
    const pair = { reqs: [{ req: "6.100A" }, { req: "16.C20" }] };
    expect(
      groupSummary(group([{ req: "6.1000" }, pair, pair, pair, pair])),
    ).toBe("6.1000 +4 more");
  });
});
