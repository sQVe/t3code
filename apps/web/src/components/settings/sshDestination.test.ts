import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { withSshDestination } from "./sshDestination";

const environmentId = EnvironmentId.make("environment-1");
const other = { "environment-2": "sol" };

describe("withSshDestination", () => {
  it("saves a trimmed destination and keeps the other environments", () => {
    expect(withSshDestination(other, environmentId, "  sqve@bullerbyn ")).toEqual({
      _tag: "Saved",
      destinations: { "environment-2": "sol", "environment-1": "sqve@bullerbyn" },
    });
  });

  it("removes the environment's destination when the input is blank", () => {
    expect(
      withSshDestination({ ...other, "environment-1": "sqve@bullerbyn" }, environmentId, "   "),
    ).toEqual({ _tag: "Saved", destinations: other });
  });

  it("refuses a destination ssh could read as an option and changes nothing", () => {
    const destinations = { ...other };
    expect(withSshDestination(destinations, environmentId, "-oProxyCommand=touch")).toEqual({
      _tag: "Invalid",
    });
    expect(destinations).toEqual(other);
  });
});
