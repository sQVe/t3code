import { WS_METHODS } from "@t3tools/contracts/rpc";
import { expect, it } from "@effect/vitest";

import { featureUsage } from "./FeatureUsage.ts";

it("reports every custom editor as one variant without its label", () => {
  expect(
    featureUsage(WS_METHODS.shellOpenInEditor, { cwd: "/work", editor: "custom:Acme Production" }),
  ).toEqual({ feature: "editor.open", variant: "custom" });
});
