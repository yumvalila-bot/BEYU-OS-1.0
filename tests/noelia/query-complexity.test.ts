import { describe, expect, it } from "vitest";
import {
  classifyQueryComplexity,
  scoreQueryComplexity,
} from "@/lib/noelia/inference-routing";

describe("classifyQueryComplexity — OpenJarvis-adapted heuristic grading", () => {
  it("grades trivial commands SIMPLE", () => {
    expect(classifyQueryComplexity("hello")).toBe("SIMPLE");
    expect(classifyQueryComplexity("brief me")).toBe("SIMPLE");
    expect(classifyQueryComplexity("cash position")).toBe("SIMPLE");
  });

  it("grades multi-part questions MODERATE", () => {
    expect(classifyQueryComplexity("what is our liquidity and what changed?")).toBe(
      "MODERATE",
    );
    expect(classifyQueryComplexity("summarise the risks then recommend next steps")).toBe(
      "MODERATE",
    );
  });

  it("grades comparison/analysis pressure COMPLEX", () => {
    expect(
      classifyQueryComplexity(
        "compare our treasury options versus the bond ladder, rank them by risk, and recommend which we should optimise first — also forecast cash needs for the next two quarters",
      ),
    ).toBe("COMPLEX");
    expect(
      classifyQueryComplexity(
        "analyse the root cause, design a remediation plan, and prioritise the trade-offs across three regions",
      ),
    ).toBe("COMPLEX");
  });

  it("is deterministic with an auditable signal trail", () => {
    const a = scoreQueryComplexity("compare the top three vendors versus cost and rank them");
    const b = scoreQueryComplexity("compare the top three vendors versus cost and rank them");
    expect(a).toEqual(b);
    expect(a.signals.length).toBeGreaterThan(0);
    expect(a.score).toBeGreaterThanOrEqual(5);
  });

  it("grades an empty query SIMPLE with an explicit empty signal", () => {
    expect(scoreQueryComplexity("")).toEqual({
      score: 0,
      complexity: "SIMPLE",
      signals: ["empty"],
    });
  });
});
