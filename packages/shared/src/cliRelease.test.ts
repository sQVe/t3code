import { describe, expect, it } from "vite-plus/test";

import {
  CLI_RELEASE_CHECKSUMS_FILE,
  cliArchiveFileName,
  cliArchiveTarCommand,
  cliReleaseAssetUrl,
  newestCliReleaseVersion,
  parseChecksums,
} from "./cliRelease.ts";

describe("cliRelease", () => {
  it("downloads runtime assets from the fork tag without changing their filenames", () => {
    const version = "0.1.13";
    const archive = cliArchiveFileName(version, "linux-x64");
    const files = [CLI_RELEASE_CHECKSUMS_FILE, archive];
    expect(files.map((file) => cliReleaseAssetUrl(version, file))).toEqual([
      "https://github.com/sQVe/t3code/releases/download/v0.1.13-fork/SHA256SUMS",
      "https://github.com/sQVe/t3code/releases/download/v0.1.13-fork/t3-0.1.13-linux-x64.tar.gz",
    ]);
    expect(
      cliReleaseAssetUrl(version, archive, " https://mirror.example/releases/?token=test "),
    ).toBe("https://mirror.example/releases/v0.1.13/t3-0.1.13-linux-x64.tar.gz?token=test");
  });

  it("parses sha256sum output including binary-mode markers", () => {
    const checksums = parseChecksums(
      [
        `${"a".repeat(64)}  t3-1.2.3-linux-x64.tar.gz`,
        `${"B".repeat(64)} *t3-1.2.3-win32-x64.zip`,
        "not a checksum line",
        "",
      ].join("\n"),
    );
    expect(checksums.get("t3-1.2.3-linux-x64.tar.gz")).toBe("a".repeat(64));
    expect(checksums.get("t3-1.2.3-win32-x64.zip")).toBe("b".repeat(64));
    expect(checksums.size).toBe(2);
  });

  it("extracts with the System32 bsdtar on Windows and plain tar elsewhere", () => {
    expect(cliArchiveTarCommand("linux", {})).toBe("tar");
    expect(cliArchiveTarCommand("win32", { SystemRoot: "D:\\Win" })).toBe(
      "D:\\Win\\System32\\tar.exe",
    );
    expect(cliArchiveTarCommand("win32", {})).toBe("C:\\Windows\\System32\\tar.exe");
  });

  it("returns the version of the newest published fork tag on the requested channel", () => {
    const releases = [
      { tag_name: "v1.2.5" },
      { tag_name: "v1.2.4-fork", draft: true },
      { tag_name: "v1.2.4-preview.20260912.9-fork", draft: true },
      { tag_name: "v1.2.4-preview.20260912.8-fork" },
      { tag_name: "v1.2.4-nightly.20260912.7-fork" },
      { tag_name: "desktop-preview" },
      { tag_name: "v1.2.3-fork" },
      { tag_name: "v1.2.3-nightly.20260911.2-fork" },
    ];
    expect(newestCliReleaseVersion(releases, "stable")).toBe("1.2.3");
    expect(newestCliReleaseVersion(releases, "preview")).toBe("1.2.4-preview.20260912.8");
    expect(newestCliReleaseVersion(releases, "preview", { includeDrafts: true })).toBe(
      "1.2.4-preview.20260912.9",
    );
    expect(newestCliReleaseVersion(releases, "nightly")).toBe("1.2.4-nightly.20260912.7");
    expect(newestCliReleaseVersion([{ tag_name: "v1.2.3-fork" }], "preview")).toBeUndefined();
  });
});
