// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import type { ReqListEntry } from "../../../src/lib/types";
import { reqTree, type PartialReqNode } from "../lib/fixtures";

const mocks = vi.hoisted(() => ({
  getProgress: vi.fn(),
}));

vi.mock("../../../src/stores/fireroadClient", () => ({
  setFireroadToken: vi.fn(),
  fireroad: {
    getProgress: mocks.getProgress,
  },
}));

import ProgramSection from "../../../src/components/audit/ProgramSection.vue";
import { useAuditStore } from "../../../src/stores/audit";

/** A program whose progress request failed renders a terminal state with a retry. */

let wrapper: VueWrapper | undefined;

beforeEach(() => {
  setActivePinia(createPinia());
  mocks.getProgress.mockReset();
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
});

function listEntry(
  key: string,
  mediumTitle: string,
  titleNoDegree: string,
): ReqListEntry {
  return {
    key,
    "short-title": key,
    "medium-title": mediumTitle,
    title: mediumTitle,
    "title-no-degree": titleNoDegree,
  };
}

describe("ProgramSection failure state", () => {
  it("shows the failed state and retries the one program", async () => {
    const audit = useAuditStore();
    audit.failedPrograms = { major18: true };
    mocks.getProgress.mockResolvedValue({ data: { fulfilled: false } });

    wrapper = mount(ProgramSection, {
      props: { programKey: "major18", tree: null },
    });
    expect(wrapper.text()).toContain("Progress didn't load");
    expect(wrapper.text()).not.toContain("Loading progress...");

    await wrapper.find('[data-cy="programRetryButton"]').trigger("click");
    // The retry recomputes exactly this program (the default road exists,
    // so the request goes out immediately).
    expect(mocks.getProgress).toHaveBeenCalledTimes(1);
    expect(mocks.getProgress.mock.calls[0][0]).toBe("major18");
  });

  it("keeps 'computing...' for a program still in flight", () => {
    wrapper = mount(ProgramSection, {
      props: { programKey: "major6-3", tree: null },
    });
    expect(wrapper.text()).toContain("Loading progress...");
    expect(wrapper.text()).not.toContain("Progress didn't load");
  });
});

/**
 * The header's sub-label names the state the tree is in. "Loading progress..."
 * belongs to a program whose tree has not arrived; once it has, a percent
 * FireRoad reports as "N/A", or one that is not a number, is not stated,
 * and the ring draws no arc for it.
 */
describe("ProgramSection sub-label", () => {
  function subLabel(tree: PartialReqNode | null) {
    wrapper = mount(ProgramSection, {
      props: {
        programKey: "major6-2",
        tree: tree === null ? null : reqTree(tree),
      },
    });
    return wrapper.find(".program-sub").text();
  }

  it("states nothing for an N/A percent once the tree has arrived", () => {
    expect(subLabel({ percent_fulfilled: "N/A", reqs: [] })).toBe("");
  });

  it("never states NaN for a percent that is not a number", () => {
    expect(
      subLabel({ percent_fulfilled: "unknown" as unknown as number, reqs: [] }),
    ).toBe("");
  });

  it("still states a numeric percent, and Complete over it", () => {
    expect(subLabel({ percent_fulfilled: 41.6, reqs: [] })).toBe(
      "42% complete",
    );
    wrapper?.unmount();
    expect(subLabel({ percent_fulfilled: 97, fulfilled: true, reqs: [] })).toBe(
      "Complete",
    );
  });

  it("draws no arc for a percent it does not state", () => {
    // A NaN dash array is invalid and would draw the full ring.
    subLabel({ percent_fulfilled: "unknown" as unknown as number, reqs: [] });
    // Only the track is drawn: no fill circle, so no round-cap dot either.
    expect(wrapper?.find(".program-ring .ring-fill").exists()).toBe(false);
    expect(wrapper?.find(".program-ring .ring-track").exists()).toBe(true);
  });
});

describe("ProgramSection official link", () => {
  it("links the program's official page from its definition", () => {
    const audit = useAuditStore();
    audit.reqList = [listEntry("minor6", "6 Minor", "Computer Science")];
    audit.programUrls = { minor6: "https://www.eecs.mit.edu/csminor" };
    wrapper = mount(ProgramSection, {
      props: {
        programKey: "minor6",
        tree: reqTree({ reqs: [] }),
        startOpen: true,
      },
    });
    const link = wrapper.find('a[href="https://www.eecs.mit.edu/csminor"]');
    expect(link.exists()).toBe(true);
    expect(link.text()).toContain("Official 6 Minor requirements");
  });
});

describe("ProgramSection titles", () => {
  it("names the program from the requirements list, with its subtitle", () => {
    useAuditStore().reqList = [
      listEntry("major6-3", "6-3 Major", "Computer Science"),
    ];
    wrapper = mount(ProgramSection, {
      props: { programKey: "major6-3", tree: null },
    });
    expect(wrapper.find(".program-title").text()).toBe("6-3 Major");
    expect(wrapper.find(".program-name").text()).toBe("Computer Science");
  });

  it("falls back to the key, with no subtitle, before the list loads", () => {
    wrapper = mount(ProgramSection, {
      props: { programKey: "major6-3", tree: null },
    });
    expect(wrapper.find(".program-title").text()).toBe("major6-3");
    expect(wrapper.find(".program-name").exists()).toBe(false);
  });

  it("shows no subtitle for a program without one", () => {
    useAuditStore().reqList = [listEntry("girs", "GIRs", "")];
    wrapper = mount(ProgramSection, {
      props: { programKey: "girs", tree: null },
    });
    expect(wrapper.find(".program-name").exists()).toBe(false);
  });
});

describe("ProgramSection expand all", () => {
  it("offers Expand all while its groups start closed, then Collapse all", async () => {
    const tree = reqTree({
      "list-id": "major6-3",
      reqs: [
        { "list-id": "major6-3.0", reqs: [{ req: "6.1010" }] },
        { "list-id": "major6-3.1", reqs: [{ req: "6.1200" }] },
      ],
    });
    wrapper = mount(ProgramSection, {
      props: { programKey: "major6-3", tree, startOpen: true },
    });
    const toggle = () => wrapper!.find(".program-expandall");
    expect(toggle().attributes("aria-label")).toMatch(/^Expand all of /);
    expect(wrapper.findAll(".branch-row .branch-chevron")).toHaveLength(2);
    expect(wrapper.findAll(".leaf-row")).toHaveLength(0);

    await toggle().trigger("click");
    expect(toggle().attributes("aria-label")).toMatch(/^Collapse all of /);
    expect(wrapper.findAll(".leaf-row")).toHaveLength(2);
  });
});

describe("RequirementTreeNode rows", () => {
  /** Mounts one branch under a program, all open; returns its thresholds. */
  async function mountBranch(branch: PartialReqNode) {
    const tree = reqTree({
      "list-id": "major11",
      reqs: [{ "list-id": "major11.1", ...branch }],
    });
    wrapper = mount(ProgramSection, {
      props: { programKey: "major11", tree, startOpen: true },
    });
    await wrapper.find(".program-expandall").trigger("click");
    return {
      branch: wrapper.findAll(".branch-threshold").map((t) => t.text())[0],
      leaves: wrapper.findAll(".leaf-threshold").map((t) => t.text()),
    };
  }

  it("drops a threshold its flags already state", async () => {
    // FireRoad's major11 Planned Electives, as the progress response sends it
    const { leaves } = await mountBranch({
      title: "Planned Electives",
      "threshold-desc": "select any 78 units",
      reqs: [
        {
          "list-id": "major11.1.0",
          req: "78 units",
          "plain-string": true,
          "threshold-desc": "select any 78 units",
          threshold: { cutoff: 78, criterion: "units", type: "GTE" },
        },
        {
          "list-id": "major11.1.1",
          req: "11.027",
          title: "Urban Field Experience",
          "threshold-desc": "optional - select any",
          max: 0,
        },
        {
          "list-id": "major11.1.2",
          req: "6.100A",
          "threshold-desc": "select any 6 units",
        },
      ],
    });
    expect(leaves).toEqual(["(optional)", "(select any 6 units)"]);
  });

  it("names an untitled group by what it holds", async () => {
    // FireRoad's major4 Required Subjects opens with an untitled either
    const { branch } = await mountBranch({
      "threshold-desc": "select either",
      reqs: [
        { "list-id": "major11.1.0", req: "4.021" },
        { "list-id": "major11.1.1", req: "4.02A" },
      ],
    });
    expect(wrapper!.find(".branch-title").text()).toBe("4.021, 4.02A");
    expect(branch).toBe("(select either)");
  });

  it("folds optional into one label, ignoring max", async () => {
    // max is 0 on an ignored row too, so it does not make a row optional
    const result = await mountBranch({
      title: "Extra Credit",
      "threshold-desc": "optional - select any from at least 2 categories",
      reqs: [
        {
          "list-id": "major11.1.0",
          req: "11.027",
          "threshold-desc": "optional - select any",
          max: 0,
        },
        { "list-id": "major11.1.1", req: "11.001", max: 0 },
      ],
    });
    expect(result).toEqual({
      branch: "optional, from at least 2 categories",
      leaves: ["(optional)"],
    });
  });
});
