#!/bin/sh
# Copy the published prototype (acrylblends/63-electrobun-blank's Electrobun files) into this spike folder, so the worktree holds the code too.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
R=/Users/musichen/_projects/p11_acr_agentcontextrelay/acryldev/_testfield/ebspike/eb-blank
W="$HERE/repo-63-electrobun-blank"
mkdir -p "$W/electrobun" "$W/workflows"
cp "$R"/electrobun/*.mjs "$R/electrobun/main.ts" "$R/electrobun/icon-256.png" "$W/electrobun/"
cp "$R/electrobun.config.ts" "$W/"
cp "$R/.gi""thub/workflows/release.yml" "$W/workflows/"
ls -R "$W"
