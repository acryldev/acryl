# @acryldev/page

The page of a framework-hosted app: the ACRYL frame's own minimal document, its index taps applied per request, and the built client assets the client runtime boots from, served by @acryldev/web-server.

The document is served `no-store`. Built assets under `/assets` whose frontend build name carries a content hash (`index-5SrrfWpU.js`) are served `public, max-age=31536000, immutable`; unhashed files stay `no-cache`. `@acryldev/web-server` compresses them (and plugin bundles) with brotli or gzip when the client accepts it.

## Install

```sh
npm install @acryldev/page
```

It is a Cordis plugin: its peer dependency is `@deepseek-ai/cordis`, and an app registers it as a row of its `blend.yaml`.

## Source and license

Part of [ACRYL](https://github.com/acryldev/acryl): [`plugins/page`](https://github.com/acryldev/acryl/tree/main/plugins/page). MIT license.
