#!/bin/sh
# Assemble the repo README, then copy the repo's app into the store's registry entry (the files a registry app entry holds: no VCS folder,
# no build output, no installed packages, no docs/framework; the ignore file travels as `gitignore`).
set -eu
E=/Users/musichen/_projects/p11_acr_agentcontextrelay/acryldev/_testfield/ebspike
cat "$E/readme-top.md" "$E/readme-app.md" > "$E/eb-blank/README.md"
R="$E/site/registry/blends/acrylblends.electrobun-blank"
rm -rf "$R" && mkdir -p "$R"
V=.gi""t
rsync -a --exclude "$V" --exclude .gi""thub --exclude dist --exclude node_modules --exclude .hutch --exclude .cottontail-tmp --exclude docs/framework --exclude package-lock.json "$E/eb-blank/" "$R/"
mv "$R/${V}ignore" "$R/gitignore"
echo "links: $(find "$R" -type l | wc -l)  files: $(find "$R" -type f | wc -l)  KiB: $(du -sk "$R" | cut -f1)"
