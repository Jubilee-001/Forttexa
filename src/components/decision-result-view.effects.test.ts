import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EngineDecisionResult } from "@/components/decision-result-view";

/**
 * Drives DecisionResultView's effect without a DOM. React's hooks are mocked so
 * the component can be invoked directly and its effect committed explicitly,
 * letting us assert how many times the live region is written.
 */
const { liveNode, refs, mockState } = vi.hoisted(() => {
  const mockState = {
    refCursor: 0,
    pendingEffects: [] as Array<() => void>,
    writes: [] as string[],
  };

  const nodeData = { text: "" };
  const liveNode = {} as { textContent: string };
  Object.defineProperty(liveNode, "textContent", {
    configurable: true,
    get: () => nodeData.text,
    set: (value: string) => {
      nodeData.text = value;
      mockState.writes.push(value);
    },
  });

  const refs: Array<{ current: unknown }> = [];
  return { liveNode, refs, mockState };
});

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  return {
    ...actual,
    useRef: (initialValue: unknown) => {
      const index = mockState.refCursor++;
      if (!refs[index]) {
        // The first ref the component requests is the live-region element.
        refs[index] = { current: index === 0 ? liveNode : initialValue };
      }
      return refs[index];
    },
    useEffect: (effect: () => void) => {
      mockState.pendingEffects.push(effect);
    },
  };
});

import { DecisionResultView } from "@/components/decision-result-view";

function allowResult(explanation: string): EngineDecisionResult {
  return {
    decision: "APPROVE",
    explanation,
    riskScore: 10,
    triggeredPolicies: [],
    riskFindings: [],
  };
}

type RenderProps = {
  result: EngineDecisionResult | null | undefined;
  evaluationId?: number | string;
  error?: string | null;
};

function runRender(props: RenderProps) {
  mockState.refCursor = 0;
  mockState.pendingEffects = [];
  // Invoke the component the way React would, then commit its effect.
  DecisionResultView(props);
  for (const effect of mockState.pendingEffects) effect();
}

describe("DecisionResultView live announcer", () => {
  beforeEach(() => {
    refs.length = 0;
    mockState.refCursor = 0;
    mockState.pendingEffects = [];
    mockState.writes = [];
    // Reset the visible text without recording it as an announcement.
    liveNode.textContent = "";
    mockState.writes = [];
  });

  it("announces each of two distinct consecutive evaluations that return the same decision", () => {
    runRender({ result: allowResult("first"), evaluationId: 1 });
    expect(mockState.writes).toEqual(["Decision approved. Action is allowed."]);

    runRender({ result: allowResult("second"), evaluationId: 2 });
    expect(mockState.writes).toEqual([
      "Decision approved. Action is allowed.",
      "Decision approved. Action is allowed.",
    ]);
  });

  it("announces consecutive same-decision evaluations that share no explicit id via distinct result objects", () => {
    const first = allowResult("first");
    const second = allowResult("second");
    runRender({ result: first });
    runRender({ result: second });
    expect(mockState.writes).toHaveLength(2);
  });

  it("does not re-announce when the same evaluation re-renders", () => {
    const result = allowResult("stable");
    runRender({ result, evaluationId: 7 });
    runRender({ result, evaluationId: 7 });
    expect(mockState.writes).toHaveLength(1);
  });

  it("announces a failed evaluation that follows a successful one", () => {
    runRender({ result: allowResult("allowed"), evaluationId: 1 });
    expect(liveNode.textContent).toBe("Decision approved. Action is allowed.");

    runRender({
      result: allowResult("allowed"),
      evaluationId: 2,
      error: "Horizon unreachable",
    });
    expect(liveNode.textContent).toBe("Decision evaluation failed. Horizon unreachable");
    expect(mockState.writes).toHaveLength(2);
  });

  it("announces a recovered evaluation after a failure", () => {
    runRender({ result: null, evaluationId: 1, error: "Evaluation timed out" });
    expect(liveNode.textContent).toBe("Decision evaluation failed. Evaluation timed out");

    runRender({ result: allowResult("recovered"), evaluationId: 2, error: null });
    expect(liveNode.textContent).toBe("Decision approved. Action is allowed.");
  });
});
