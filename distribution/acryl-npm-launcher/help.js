// `acryl --help`: every command, in the order a person meets them. Also printed by a bare `acryl` that has no terminal (an agent or a script).

export const HELP = `ACRYL: everything is a plugin. Build agentic apps.

ACRYL Control Center
  acryl                       in this terminal (same as acryl --tui)
  acryl --tui                 in this terminal: your apps, the Blends store, sharing, GitHub, the model key
  acryl --gui [--no-update]   in its own window (the installed app, else the Blend in ~/.acryl/control-center, brought to its newest release first)
  acryl --web [--no-update]   in your browser (the same Blend; the browser opens at its address)
  acryl --gui --update        update ACRYL Control Center: bring its copy in ~/.acryl/control-center to the newest release, then open it

Apps
  acryl apps                  list the apps on this computer
  acryl apps add <folder>     put an app folder in the list
  acryl apps remove <id>      take an app out of the list (the folder stays)
  acryl apps reinstall [<id>] install an app's packages again (every app without an id), from the one shared install
  acryl clean                 remove the shared installs no app uses (says what and how much, asks first)
  acryl new <name> [starter]  make an app from a starter (blank, nodejs, notes, chat, todo, agent)
  acryl make <name> --from <id>
                              make an app from a Blend in the store (acryl store lists them)
  acryl store [words]         list the Blends in the store: id, name, category, Official or Community
  acryl update                in an app folder: the newest frame and library plugins (acrylblends upgrade)
  acryl plugin <verb> ...     in an app folder: publish or pull a plugin (acryl plugin publish <name>)
  acryl blends <command> ...  the acrylblends command (add, upgrade, open, preflight, ...)

Agents and keys
  acryl cloud <command> ...   move an agent session to a WebBoxes box and back: list, send, message, watch, resume, back
                              (acryl cloud --help; needs a WebBoxes access token: WEBBOXES_TOKEN or ~/.secure-storage/webboxes/token)
  acryl attach --box <id> ...   run your own coding agent here and show a box's team it is attached (acryl attach --help)
  acryl ade [--web|--gui|--tui]
                              ACRYL ADE, the agent development environment (browser, window, or the terminal agent)
  acryl model [set deepseek | set orcarouter | clear]
                              the model key every app started from ACRYL gets (asked for, never shown)

  acryl --version             this package's version
  acryl --help                this help

Everything ACRYL keeps is in ~/.acryl. acryl new and acryl make put the app in the folder you are in; ACRYL Control Center suggests ~/ACRYL.
https://acryl.dev
`

/** What `acryl desktop` says: the earlier ACRYL desktop moved to its own repository and is superseded; its installer is still offered. */
export const DESKTOP_MOVED = `The earlier ACRYL desktop is superseded. Use:
  ACRYL Control Center   acryl --gui, or https://github.com/acrylblends/63-acryl-control-center/releases/latest
  ACRYL ADE              acryl ade, or https://github.com/acrylblends/05-acryl-ade/releases/latest

Its source moved to https://github.com/acryldev/acryl-desktop; its installers stay at https://github.com/acryldev/acryl/releases.
To download and open that installer anyway: acryl desktop --installer [--no-open]`
