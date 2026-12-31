import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

// Mock the FireRoad client singleton before the audit store imports it.
const mocks = vi.hoisted(() => ({
  getProgress: vi.fn(),
  getRequirementDefinition: vi.fn(),
}));

vi.mock("../../../src/stores/fireroadClient", () => ({
  setFireroadToken: vi.fn(),
  fireroad: {
    getProgress: mocks.getProgress,
    getRequirementDefinition: mocks.getRequirementDefinition,
  },
}));

import { newRoad } from "../../../src/lib/roads";
import { useAuditStore } from "../../../src/stores/audit";
import { useCourseDataStore } from "../../../src/stores/courseData";

interface PendingRequest {
  resolve: (response: { data: { title: string } }) => void;
  reject: (error: Error) => void;
}

/** Overlapping what-if previews: only the latest request may touch state. */
describe("audit preview", () => {
  let requests: PendingRequest[];

  beforeEach(() => {
    setActivePinia(createPinia());
    requests = [];
    mocks.getProgress.mockReset();
    mocks.getProgress.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          requests.push({ resolve, reject });
        }),
    );
    mocks.getRequirementDefinition.mockReset();
    mocks.getRequirementDefinition.mockResolvedValue({ data: {} });
    const store = useCourseDataStore();
    store.roads = { $0$: newRoad("Mine", ["girs"]) };
    store.activeRoad = "$0$";
  });

  it("keeps loading when a superseded program's response arrives", async () => {
    const audit = useAuditStore();
    const first = audit.startPreview("major6-3");
    const second = audit.startPreview("major18");

    requests[0].resolve({ data: { title: "stale" } });
    await first;
    expect(audit.previewLoading).toBe(true);
    expect(audit.previewTree).toBeNull();

    requests[1].resolve({ data: { title: "current" } });
    await second;
    expect(audit.previewLoading).toBe(false);
    expect(audit.previewTree?.title).toBe("current");
  });

  it("ignores an older response for the same program", async () => {
    const audit = useAuditStore();
    const first = audit.startPreview("major6-3");
    const second = audit.startPreview("major6-3");

    requests[1].resolve({ data: { title: "current" } });
    await second;
    requests[0].resolve({ data: { title: "stale" } });
    await first;
    expect(audit.previewTree?.title).toBe("current");
  });

  it("ignores an older failure for the same program", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const audit = useAuditStore();
    const first = audit.startPreview("major6-3");
    const second = audit.startPreview("major6-3");

    requests[0].reject(new Error("offline"));
    await first;
    expect(audit.previewProgram).toBe("major6-3");
    expect(audit.previewLoading).toBe(true);

    requests[1].resolve({ data: { title: "current" } });
    await second;
    expect(audit.previewTree?.title).toBe("current");
    warn.mockRestore();
  });

  it("ignores a response that arrives after the preview is cleared", async () => {
    const audit = useAuditStore();
    const first = audit.startPreview("major6-3");
    audit.clearPreview();
    requests[0].resolve({ data: { title: "stale" } });
    await first;
    expect(audit.previewTree).toBeNull();
    expect(audit.previewLoading).toBe(false);
  });

  it("clears the preview when the current request fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const audit = useAuditStore();
    const only = audit.startPreview("major6-3");
    requests[0].reject(new Error("offline"));
    await only;
    expect(audit.previewProgram).toBeNull();
    expect(audit.previewLoading).toBe(false);
    warn.mockRestore();
  });
});
