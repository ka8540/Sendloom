import { afterEach, describe, expect, it, vi } from "vitest";

import { OverviewTourLauncher } from "./overview-tour-launcher";
import { workspaceManual } from "@/manuals/workspaceManual";

const guide = vi.hoisted(() => ({
  openManualStage: vi.fn(),
  isStageComplete: vi.fn(() => false)
}));

vi.mock("@/components/manual/ManualProvider", () => ({
  useManual: () => ({ ...guide, manual: workspaceManual, isOpen: false })
}));

// Replay effect setup → cleanup → setup with the same ref, as in Strict Mode.
// The Node suite has no DOM renderer, so leave timer handling to the real launcher.
vi.mock("react", () => ({
  useRef: (current: boolean) => ({ current }),
  useEffect: (setup: () => (() => void) | undefined) => {
    const cleanup = setup();
    cleanup?.();
    setup();
  }
}));

function mountEmptyOverview() {
  vi.useFakeTimers();
  vi.stubGlobal("window", { setTimeout, clearTimeout });
  vi.stubGlobal("document", { documentElement: { dataset: {} }, querySelector: () => null });
  OverviewTourLauncher({
    state: {
      hasImports: false, hasTemplates: false, hasSequences: false, hasActiveSequences: false,
      hasRecentSequences: false, hasActivity: false, hasAttentionItems: false,
      hasGmailSenders: false, hasMultipleSequencePages: false
    }
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("Overview guide startup", () => {
  it("opens the starter exactly once after the first timer is cancelled", () => {
    mountEmptyOverview();
    expect(guide.openManualStage).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(guide.openManualStage).toHaveBeenCalledExactlyOnceWith("starter");
  });

  it("honors a dismissal in another tab during the delay", () => {
    mountEmptyOverview();
    guide.isStageComplete.mockReturnValue(true);
    vi.runAllTimers();
    expect(guide.openManualStage).not.toHaveBeenCalled();
  });
});
