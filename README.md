# T3 Code fork

This branch holds the tooling for a patched build of [T3 Code](https://github.com/pingdotgg/t3code). It is the fork's default branch, so the scheduled workflow lives here and upstream's own workflows never run.

## Branches

- `main`: not used by CI. Syncing it from upstream runs upstream's `push: main` workflows (CI, relay deploy) in this repo, so leave it alone.
- `patches`: all fork changes, on top of upstream's latest stable tag:
  - Ctrl+W goes to the shell in a focused terminal and deletes the previous word in the composer on Linux and Windows. Closing moves to Ctrl+Shift+W there.
  - Projects in a bare repository (a folder holding `.bare` and its checkouts) put new worktrees next to their checkouts.
  - Deleting a thread keeps a worktree that has local changes.
- `patches-<tag>`: the patches as they were before CI rebased them onto a newer tag.
- `fork`: this branch.

## What CI does

[`build.yml`](.github/workflows/build.yml) runs daily and on demand. When upstream publishes a stable release this fork hasn't built yet, it:

1. rebases `patches` onto the new tag. A conflict only in `docs/` keeps upstream's text; any other conflict fails the run;
2. pushes the rebased branch, if `FORK_PUSH_TOKEN` is set;
3. publishes the x86_64 AppImage and the self-contained Linux x64 CLI archive (`t3-<version>-linux-x64.tar.gz`) as release `<tag>-fork`, with a `.sha256` file for each and a `SHA256SUMS` file for the CLI archive;
4. updates `pkgver`, `pkgrel` and the checksum in the PKGBUILD on this branch.

`FORK_PUSH_TOKEN` is a fine-grained token for this repository with **Contents** and **Workflows** write access. `GITHUB_TOKEN` can't push the rebased branch, because each upstream release changes files in `.github/workflows`.

When the rebase conflicts, rebase `patches` by hand, push it, and run the workflow from the Actions tab.

## Installing

Add this fork's PKGBUILDs to `~/.config/paru/paru.conf` as a PKGBUILD repository:

```ini
[sqve-t3code]
Url = https://github.com/sQVe/t3code.git
Path = packaging
GenerateSrcinfo
```

Then install it once:

```sh
paru -Sy --pkgbuilds
paru -S sqve-t3code/t3code-fork-bin
```

After that, `paru -Syu` upgrades it whenever CI publishes a new build. `GenerateSrcinfo` is needed because CI doesn't run `makepkg`, so the repository has no `.SRCINFO`.

The package replaces `t3code-bin` and keeps the same `t3code` command and desktop entry. Settings in `~/.t3` are untouched. The app's own updater is turned off, so updates come only from this package.
