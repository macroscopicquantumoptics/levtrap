#!/usr/bin/env bash
# The commit CI times this one against (#165): a pull request's base, or the commit a push came after,
# else the parent. Checks it out in $RUNNER_TEMP/base and, with "wheel", builds its wheel into
# base-dist/. Writes sha=<commit> to $GITHUB_OUTPUT, or sha= when there is none to compare with (the
# timing step is then skipped). Run from the repository root, with its history fetched.
set -euo pipefail
base="${1:-}"
kind="${2:-source}"
out="${GITHUB_OUTPUT:-/dev/stdout}"
if [ -z "$base" ] || [ "$base" = 0000000000000000000000000000000000000000 ] || ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  base=$(git rev-parse --verify --quiet HEAD~1 || true)
fi
if [ -z "$base" ] || [ "$base" = "$(git rev-parse HEAD)" ]; then
  echo "::notice::no base commit to time against"
  echo "sha=" >> "$out"
  exit 0
fi
dir="${RUNNER_TEMP:-/tmp}/base"
rm -rf "$dir"
git worktree prune
git worktree add --detach "$dir" "$base" > /dev/null
if [ "$kind" = wheel ]; then
  if ! (cd "$dir" && python -m build --wheel --outdir "$PWD/base-dist" > /dev/null 2>&1); then
    echo "::notice::the base commit $base does not build; not compared"
    echo "sha=" >> "$out"
    exit 0
  fi
  mkdir -p base-dist && mv "$dir"/base-dist/*.whl base-dist/
fi
echo "base: $base"
echo "sha=$base" >> "$out"
