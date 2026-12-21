# Examples

Real, runnable examples live in the [`examples/` folder of the ACRYL repository](https://github.com/acryldev/acryl/tree/main/examples). Each has its own `package.json`, and most have tests.

| Example | What it is |
| --- | --- |
| [todo](https://github.com/acryldev/acryl/tree/main/examples/todo) | The reference app of the framework: a todo list in one plugin (about 90 lines in `src/index.ts` plus a 30-line page). It uses only `router` and `state`. |
| [framework-starter](https://github.com/acryldev/acryl/tree/main/examples/framework-starter) | Copy this folder to start a plugin of your own: one route, one state cell and a test. |
| [acryl-organizer](https://github.com/acryldev/acryl/tree/main/examples/acryl-organizer) | A to-do list, a calendar and meeting booking grown from the blank Blueprint: the reference for what a Blend adds. |
| [blends](https://github.com/acryldev/acryl/tree/main/examples/blends) | The Blend definitions behind it: `acryl.blank.yaml` (the blank canvas) and `acryl.organizer.yaml` (the organizer grown from it). |

To see the finished apps people have published, browse the [Blends registry](https://acrylblends.github.io/blends). For the plugins you can copy into an app, see [The plugin library](../../plugins.md).
