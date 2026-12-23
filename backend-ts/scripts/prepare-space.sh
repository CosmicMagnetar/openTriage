#!/bin/bash
# Stage an API release for the Hugging Face Space. It never commits or pushes.
# Usage, from the repository root: backend-ts/scripts/prepare-space.sh <new-folder>
set -euo pipefail
target=${1:?Give a new folder for the Space checkout}
[ ! -e "$target" ] || { echo "$target already exists"; exit 1; }
[ -f backend-ts/server.js ] || { echo "Run this from the repository root"; exit 1; }
[ -z "$(git status --porcelain -- backend-ts)" ] || { echo "Commit backend-ts changes first"; exit 1; }
sha=$(git rev-parse --short HEAD)
release=$(mktemp)
git archive --output="$release" HEAD:backend-ts

git clone --quiet https://huggingface.co/spaces/CosmicMagnetar/opentriage-api "$target"
cd "$target"
previous=$(git rev-parse --short HEAD)
# README.md holds the Space settings and .gitattributes its storage rules. Everything else comes from the repo.
git ls-files | grep -vxE 'README\.md|\.gitattributes' | tr '\n' '\0' | xargs -0 git rm --quiet --
tar -xf "$release" --exclude README.md
git add --all
git --no-pager diff --cached --shortstat
echo "Staged in $target: OpenTriage API $sha. The live release is $previous (keep it for rollback)."
echo "Review it, then commit and push from that folder to deploy."
