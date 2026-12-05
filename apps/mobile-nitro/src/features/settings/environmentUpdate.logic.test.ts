import { describe, expect, it } from "@effect/vitest";

import { newerRelease, releasesFromFeed } from "./environmentUpdate.logic.ts";

describe("releasesFromFeed", () => {
  it("reads release tags from GitHub's Atom feed in order", () => {
    const feed = [
      "<entry><id>tag:github.com,2008:Repository/123/v0.0.30-nightly.20261126.1</id></entry>",
      "<entry><id>tag:github.com,2008:Repository/123/v0.0.29</id></entry>",
    ].join("");
    expect(releasesFromFeed(feed)).toEqual([
      { tag_name: "v0.0.30-nightly.20261126.1" },
      { tag_name: "v0.0.29" },
    ]);
  });
});

describe("newerRelease", () => {
  it.each([
    [
      "offers a newer release on the same channel",
      "0.0.28",
      [{ tag_name: "v0.0.29-fork" }],
      "0.0.29",
    ],
    ["is null when already on the newest release", "0.0.29", [{ tag_name: "v0.0.29-fork" }], null],
    [
      "skips other channels",
      "0.0.28",
      [{ tag_name: "v0.0.30-nightly.20261126.1-fork" }],
      undefined,
    ],
    ["skips drafts", "0.0.28", [{ tag_name: "v0.0.29-fork", draft: true }], undefined],
  ])("%s", (_name, current, releases, expected) => {
    expect(newerRelease(current, releases)).toBe(expected);
  });
});
