#!/usr/bin/env bash
# Installs or upgrades t3code-fork-bin from the latest release CI published.
set -euo pipefail

cd "$(dirname "$0")"
git pull --ff-only --quiet
cd t3code-fork-bin
makepkg -si --cleanbuild --needed "$@"
