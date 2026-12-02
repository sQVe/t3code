# T3 Code fork

This branch holds the tooling for a patched build of [T3 Code](https://github.com/pingdotgg/t3code). It is the fork's default branch, so the scheduled workflow lives here and upstream's own workflows never run.

## Branches

- `main`: mirrors upstream `main`.
- `ctrl-w`: the patch, on top of upstream's latest stable tag. Ctrl+W goes to the shell in a focused terminal and deletes the previous word in the composer on Linux and Windows. Closing moves to Ctrl+Shift+W there.
- `ctrl-w-<tag>`: the patch as it was before CI rebased it onto a newer tag.
- `fork`: this branch.

## What CI does

[`build.yml`](.github/workflows/build.yml) runs daily and on demand. When upstream publishes a stable release this fork hasn't built yet, it:

1. rebases `ctrl-w` onto the new tag, and fails if the patch conflicts;
2. pushes the rebased branch, if `FORK_PUSH_TOKEN` is set;
3. builds the x86_64 AppImage and publishes it as release `<tag>-fork`;
4. updates `pkgver`, `pkgrel` and the checksum in the PKGBUILD on this branch.

`FORK_PUSH_TOKEN` is a fine-grained token for this repository with **Contents** and **Workflows** write access. `GITHUB_TOKEN` can't push the rebased branch, because each upstream release changes files in `.github/workflows`.

When the rebase conflicts, rebase `ctrl-w` by hand, push it, and run the workflow from the Actions tab.

## Installing

```sh
packaging/install.sh
```

It pulls this branch and runs `makepkg -si` on [`t3code-fork-bin`](packaging/t3code-fork-bin/PKGBUILD). The package replaces `t3code-bin` and keeps the same `t3code` command and desktop entry. Settings in `~/.t3` are untouched. The app's own updater is turned off, so updates come only from this package.
