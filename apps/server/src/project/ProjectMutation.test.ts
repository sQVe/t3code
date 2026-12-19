import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "@effect/vitest";

import { ProjectConflictError } from "./ProjectService.ts";
import { projectMutationFailureMessage } from "./ProjectMutation.ts";

describe("projectMutationFailureMessage", () => {
  it("names the folder another project already owns", () => {
    const conflict = new ProjectConflictError({
      projectId: ProjectId.make("project-1"),
      workspaceRoot: "/work/platform/main",
      conflictingProjectId: ProjectId.make("project-2"),
    });

    expect(projectMutationFailureMessage(conflict)).toBe(
      "This folder is already a project: /work/platform/main",
    );
  });
});
