import { expect, it } from "vitest";
import { generatePlan } from "@/lib/planner";
import { input } from "./helpers";

it("builds the whole plan quickly enough for a budget tablet", () => {
  generatePlan(input()); // warm up
  const t0 = performance.now();
  for (let i = 0; i < 5; i++) generatePlan(input());
  const each = (performance.now() - t0) / 5;
  console.log(`generatePlan: ${each.toFixed(1)} ms`);
  expect(each).toBeLessThan(250);
});
