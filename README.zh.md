<p align="center">
  <img src="acryl-logo.png" alt="ACRYL logo" width="128" height="128">
</p>

<h1 align="center">ACRYL：一切皆插件，构建智能体应用。</h1>

<p align="center">
  <strong>让你的用户自己做出他们需要的产品。</strong><br>
  每个 ACRYL 应用都有自己的智能体。用户说"加上 XYZ"，几秒钟后，这个改动就对他们和他们的团队生效了。
  你继续交付底座，他们保留自己的那一层。
</p>

<p align="center">
  <a href="https://acryl.dev/">官网</a> ·
  <a href="https://acryl.dev/start">快速开始</a> ·
  <a href="https://acrylblends.github.io">Blends 商店</a> ·
  <a href="https://cordisplugins.github.io">Cordis 插件</a> ·
  <a href="https://discord.gg/cY9KXMex69">Discord</a>
</p>

<p align="center">
  <a href="https://github.com/acryldev/acryl"><img src="https://img.shields.io/github/stars/acryldev/acryl?style=social" alt="Star ACRYL on GitHub"></a>
  <a href="https://www.npmjs.com/package/acryl"><img src="https://img.shields.io/npm/v/acryl?label=npx%20acryl&color=28A745" alt="acryl on npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2EA44F?style=flat" alt="MIT License"></a>
  <a href="https://discord.gg/cY9KXMex69"><img src="https://img.shields.io/badge/Discord-5865F2?style=flat&amp;logo=discord&amp;logoColor=white" alt="Join Discord"></a>
</p>

> 本文是英文 [`README.md`](README.md) 的中文版，内容保持一致；两种语言同等有效。

## 快速开始

用一行命令安装 ACRYL Control Center：应用本身无需管理员权限，也无需 Node（如缺少 git 或桌面依赖库，Linux 会询问一次 sudo）；下载内容会用 GitHub 的 sha256 校验；因为它不是通过浏览器下载的，Windows 和 macOS 打开时不会出现安全警告。

**macOS 和 Linux**
```sh
curl -fsSL https://acryl.dev/install.sh | bash
```

**Windows（PowerShell）**
```powershell
irm https://acryl.dev/install.ps1 | iex
```

**Homebrew（macOS 和 Linux）**
```sh
brew install acryl
acryl
```
[Homebrew 公式页面](https://formulae.brew.sh/formula/acryl)。`brew upgrade acryl` 用来更新。

Packages: https://www.npmjs.com/org/acryldev (npm)

**开发者：** `npx acryl@latest`

## ACRYL 是什么

用插件构建智能体应用。从空白开始，和智能体一起成长，把做出来的东西分享出去。ACRYL 是底层的开放平台和框架：
智能体只是你应用的一部分，我们自己的 IDE（ACRYL ADE）也只是构建在它之上的一个应用。

## 一条命令开始

需要 Node.js 22.19 或更新版本、npm 和 git。不用先安装任何东西：运行时 `npx` 会自动获取 ACRYL。

在 macOS 或 Linux 上装有 [Homebrew](https://brew.sh) 时，`brew install acryl` 会安装 `acryl` 命令（`brew upgrade acryl` 用来更新）；之后同样的命令可以不带 `npx` 使用：`acryl`、`acryl --gui`、`acryl --web`、`acryl new my-app`。公式页面：[formulae.brew.sh/formula/acryl](https://formulae.brew.sh/formula/acryl)。

| 命令 | 打开什么 |
| --- | --- |
| `npx acryl@latest` | 终端里的 ACRYL Control Center：你的应用、Blends 商店，以及创建、启动、分享、拉取、部署 |
| `npx acryl@latest --gui` | 桌面应用形式的 ACRYL Control Center |
| `npx acryl@latest --web` | 浏览器里的 ACRYL Control Center |
| `npx acryl@latest new my-app` | 一个内置智能体的空白应用 |
| `npx acryl@latest new my-app --from acrylblends.csv-explorer` | 用商店里的某个 Blend 创建的应用，可以随意修改 |

请始终带上 `@latest`：旧的 npm 缓存或较慢的镜像源，可能会启动旧版本的 ACRYL。

`npx acryl@latest --tui` 与 `npx acryl@latest` 相同。更想下载安装？macOS、Windows 和 Linux 版的 ACRYL Control Center 在
[Releases](https://github.com/acrylblends/63-acryl-control-center/releases/latest)。

## 你的用户如何构建：五步

1. **积木，而不是源码。** 每个应用都由 Cordis 插件组装而成：界面、数据和动作，都在稳定的服务之后。
2. **智能体用这些积木构建。** ACRYL 的聊天，以及 Claude Code、Codex 或 Pi，都通过应用的"门"来操作它。核心代码保持不动。
3. **按人沙箱化。** 每个应用在自己的实例里运行，在你的电脑上，或在你自己的 [WebBox](https://webboxes.ai) 里，只拥有你自己的权限。
4. **你的改动是一个带版本的层：一个 Blend。** 保存、回滚、分享到 GitHub、上架到商店。
5. **底座继续发布新版本。** `npx @acryldev/blends@latest update` 把新版本合并到你的层之下，你的改动依然保留。

别再卖功能了。卖一个让客户自己完成的平台。

## 五个名词：完整的模型

| 名词 | 含义 |
| --- | --- |
| **App（应用）** | 一个文件夹：`blend.yaml`、它的插件、它的数据。复制文件夹，就复制了应用。 |
| **Host（宿主）** | 每个应用一个进程。它加载插件，并在应用运行时替换它们。 |
| **Plugin（插件）** | 能力的唯一单元：一个页面、一个工具、一项服务。 |
| **Surface（界面）** | Web 或桌面。它绘制宿主提供的内容，自己不含任何逻辑。 |
| **Driver（驱动）** | 在应用内部工作的智能体。内置聊天只是其中之一。 |

## 分享与拉取

- **Blends（整个应用）：** 把你的应用分享到你自己的 GitHub 仓库，并作为 Community 上架到商店（`npm run share -- --visibility public --list`）。
  任何人都可以用它创建应用（`npx acryl@latest new their-app --from github:you/your-app#v0.1.0`），之后用
  `npx @acryldev/blends@latest update` 取得你的下一个版本，同时保留自己的改动。
- **Cordis 插件（单项能力）：** 把插件发布到你的 GitHub（`npm run acryl -- plugin publish <name>`），
  并通过地址把别人的插件拉进你的应用（`npm run acryl -- plugin pull github:owner/repo@version`）。
- **WebBoxes：** 把任何 Blend 部署到你自己在 [webboxes.ai](https://webboxes.ai) 的托管 box，连同它的智能体一起。

分步指南：[分享一个 Blend](framework/docs/framework/guides/share-blends.md)、[分享一个插件](framework/docs/framework/guides/share-plugins.md)。

## 本仓库包含什么

平台可复用的积木：框架（`framework/`：`@acryldev/blends`、`@acryldev/create-blends`、frame）、运行时
（`runtime/`）、插件（`plugins/`）和 `acryl` 命令（`distribution/acryl-npm-launcher`）。基于这些积木构建的产品放在各自的
Blend 仓库里：[ACRYL Control Center](https://github.com/acrylblends/63-acryl-control-center)、[ACRYL ADE](https://github.com/acrylblends/05-acryl-ade)、
[ACRYL SDE](https://github.com/acrylblends/05-acryl-sde)。框架文档：[`framework/docs`](framework/docs/README.md)。

ACRYL 构建在 [Cordis](https://github.com/cordiverse/cordis)（可组合插件的元框架）之上，聊天智能体使用固定版本的
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)。ACRYL 与 DeepSeek 没有隶属关系，也未获其授权或认可。

## 软件包

本仓库中的每个可复用包都以 `@acryldev` 作用域发布到 [npmjs.com](https://www.npmjs.com/)。每个包都链接到其 npm 页面（尚未发布的包则链接到源码目录）：

| 包 | 作用 |
| --- | --- |
| [`@acryldev/absent`](https://www.npmjs.com/package/@acryldev/absent) | 空占位包，用于替代 ACRYLBLENDS 应用不安装的包（DSH 引入的 LibreOffice 引擎）。 |
| [`@acryldev/agent`](https://www.npmjs.com/package/@acryldev/agent) | 离线智能体：确定性模型、工具、记忆，以及每次运行持有一份步骤预算的子 fiber。 |
| [`@acryldev/agent-control`](https://www.npmjs.com/package/@acryldev/agent-control) | Agent Control（规格 041）：面向 ACRYL 自身窗口的受控快照与操作接口，一个用于 Web 和桌面端的 Cordis 插件。 |
| [`@acryldev/agent-panel`](https://www.npmjs.com/package/@acryldev/agent-panel) | 应用内聊天面板：用户输入需求，应用自己的智能体（或 Claude Code、Codex、pi）通过 door 构建，并在安装插件后刷新页面。 |
| [`@acryldev/app-context`](https://www.npmjs.com/package/@acryldev/app-context) | 应用构建器的文档包：给 ACRYL IDE 智能体的路由索引、已验证的示例插件，以及在编写插件前指向它们的提示词段落。 |
| [`@acryldev/app-persistence`](https://www.npmjs.com/package/@acryldev/app-persistence) | 把 ACRYL 应用保存到自己的 git 仓库：密钥检查、私有/公开保护、提交与推送，以及通过用户自己的 gh 登录连接远程仓库。 |
| [`@acryldev/app-save`](https://www.npmjs.com/package/@acryldev/app-save) | 在应用内部把 ACRYL 应用保存到自己的 git 仓库（/app save、/app connect）：密钥检查和私有转公开保护，使用用户自己的 git 与 gh。 |
| [`@acryldev/app-settings`](https://www.npmjs.com/package/@acryldev/app-settings) | 应用主目录中单个 YAML 文件里的按命名空间校验的设置：默认值、基础层、存储层、监听与更新。 |
| [`@acryldev/app-shell`](https://www.npmjs.com/package/@acryldev/app-shell) | 通用的三栏桌面/Web 应用框架（品牌侧栏、主区域、可调整的详情栏、主题、平台标题栏间距），供任何 ACRYL Blend 的领域插件作为主界面。 |
| [`@acryldev/blends`](https://www.npmjs.com/package/@acryldev/blends) | Acryl Web 框架（import { Acryl } from "acrylblends"）以及用于搭建 Cordis 应用的 acrylblends 命令。 |
| [`@acryldev/blends-core`](https://www.npmjs.com/package/@acryldev/blends-core) | ACRYL Blends 格式（blends.acryl.dev/v1alpha1）：解析、校验、解析引用、编译、锁定和检查 Blueprint 与 Blend 清单。 |
| [`@acryldev/blends-frame`](https://www.npmjs.com/package/@acryldev/blends-frame) | ACRYL Blends frame：围绕正在构建的应用的工作台，含顶栏、左侧分支与版本、中间画布、右侧智能体，一个带 Host 与客户端部分的 Cordis 插件。 |
| [`@acryldev/brand`](https://www.npmjs.com/package/@acryldev/brand) | Web 与桌面客户端的可配置品牌：产品名、标记、强调色、字体和页面标题，由插件行的配置设置。 |
| [`@acryldev/brand-client`](https://www.npmjs.com/package/@acryldev/brand-client) | DSH Web 客户端侧栏与会话头部的 ACRYL 品牌槽位实现，是 @deepseek-ai/dsh-client-ui-brand-official 的可替换对应物。 |
| [`@acryldev/builder`](https://www.npmjs.com/package/@acryldev/builder) | 智能体构建自身应用的工具：写入、安装、读取、列出和移除扩展，返回真实结果。 |
| [`@acryldev/cloud-sessions`](https://www.npmjs.com/package/@acryldev/cloud-sessions) | 在云端继续：在 ACRYL 与 WebBoxes box 之间迁移 DSH 对话，入口在聊天头部和聊天列表行。 |
| [`@acryldev/coding-capabilities`](https://www.npmjs.com/package/@acryldev/coding-capabilities) | ACRYL 编码能力在各产品界面上的组合方式：Loader 行、界面必须可解析的包以及 shell 模式划分。 |
| [`@acryldev/command-reply`](https://www.npmjs.com/package/@acryldev/command-reply) | 在 Web 与桌面开始页显示宿主命令回复，适用于会话尚未绘制的场景（规格 049 T002）。 |
| [`@acryldev/control`](https://www.npmjs.com/package/@acryldev/control) | 面向 ACRYL 的宿主无关 Cordis 控制平面。 |
| [`@acryldev/cordis-plugin-market`](https://www.npmjs.com/package/@acryldev/cordis-plugin-market) | 社区插件发现与受管包操作，适用于 Cordis 产品（ACRYL 与原生 DeepSeek Harness）。 |
| [`@acryldev/create-blends`](https://www.npmjs.com/package/@acryldev/create-blends) | 创建一个 Acryl 应用：npm create @acryldev/blends@latest。 |
| [`@acryldev/db`](https://www.npmjs.com/package/@acryldev/db) | ACRYL db 端口：插件通过 inject: ['db'] 看到的关系数据库，无论由哪个提供者提供，支持编号 SQL 迁移和一致性测试套件。 |
| [`@acryldev/db-pglite`](https://www.npmjs.com/package/@acryldev/db-pglite) | ACRYL db 端口的嵌入式 Postgres 提供者，一个 Cordis 插件：PGlite（WebAssembly 中的 Postgres），数据目录在应用主目录，无需服务器。 |
| [`@acryldev/db-postgres`](https://www.npmjs.com/package/@acryldev/db-postgres) | ACRYL db 端口的 Postgres 提供者，一个 Cordis 插件：连接 Postgres 或 Supabase 服务器（DATABASE_URL），应用编号迁移并提供 db。 |
| [`@acryldev/db-sqlite`](https://www.npmjs.com/package/@acryldev/db-sqlite) | ACRYL db 端口的 SQLite 提供者，一个 Cordis 插件：打开一个 node:sqlite 文件，应用编号迁移并提供 db。 |
| [`@acryldev/desktop-shell`](https://www.npmjs.com/package/@acryldev/desktop-shell) | 把应用作为桌面应用运行：应用自有服务器上的 Electron 窗口，npm run desktop；应用代码不直接导入 electron。 |
| [`@acryldev/desktop-web`](https://www.npmjs.com/package/@acryldev/desktop-web) | 把普通 Acryl 应用（export default app）作为桌面应用运行：应用自有服务器上的 Electron 窗口，应用代码不直接导入 electron。 |
| [`@acryldev/diagnostics`](https://www.npmjs.com/package/@acryldev/diagnostics) | 日志文件、密钥脱敏、Cordis 文件导出器以及各 ACRYL 界面共用的支持归档。 |
| [`@acryldev/door`](https://www.npmjs.com/package/@acryldev/door) | ACRYL 框架应用的 door，一个 Cordis 插件：在应用目录工作的智能体查看并操作运行页面（快照、引用、点击、输入等）并实时安装插件，仅限本机回环。 |
| [`@acryldev/driver-acp`](https://www.npmjs.com/package/@acryldev/driver-acp) | 在智能体面板中使用任何支持 Agent Client Protocol（ACP）的智能体作为聊天：DeepSeek Harness（dsh --profile acp）是首个预设。 |
| [`@acryldev/driver-pty`](https://www.npmjs.com/package/@acryldev/driver-pty) | 在运行中的应用的智能体面板里提供真实终端运行编码智能体（claude、codex、pi 或任意程序），智能体在自己的交互模式中通过 door 构建。 |
| [`@acryldev/drivers`](https://www.npmjs.com/package/@acryldev/drivers) | 智能体面板与驱动插件所依据的驱动契约：聊天与终端驱动、事件和注册表，不依赖 Cordis。 |
| [`@acryldev/durable`](https://www.npmjs.com/package/@acryldev/durable) | 持久化智能体会话：基于 SQLite 的崩溃安全对话、任务与文档运行时，含面向 OpenAI 兼容端点的模型层。 |
| [`@acryldev/extensions`](https://www.npmjs.com/package/@acryldev/extensions) | 在应用运行时安装、更新、移除和重载插件；失败的更新会恢复上一版本，并记录每次变更。 |
| [`@acryldev/feedback`](https://www.npmjs.com/package/@acryldev/feedback) | 来自应用用户的反馈：每页都有 Feedback 按钮，用户可指出具体元素或选择不指定并发送反馈，frame 在构建者左侧面板显示。 |
| [`@acryldev/harness-runtime`](https://www.npmjs.com/package/@acryldev/harness-runtime) | 围绕 DeepSeek Harness 引擎的 ACRYL 运行时：解析并组合各界面配置、应用实例与目录、插件生命周期与诊断、固定 pnpm 以及会话桥接。 |
| [`@acryldev/home`](https://www.npmjs.com/package/@acryldev/home) | 应用主页作为插件放置小组件的地方：插件在 ctx.effect 中注册组件，页面渲染它，插件卸载时组件一起离开。 |
| [`@acryldev/inspect`](https://www.npmjs.com/package/@acryldev/inspect) | ACRYL 检查器，一个 Cordis 服务：查看每个运行中插件的要求、提供与注册内容，以及随它卸载的内容。 |
| [`@acryldev/instance`](https://www.npmjs.com/package/@acryldev/instance) | 应用保存数据的位置（主目录、端口、运行锁），由环境或项目目录一次性选定。 |
| [`@acryldev/kv`](https://www.npmjs.com/package/@acryldev/kv) | ACRYL kv 端口：适用于不需要 SQL 的小型应用的命名 JSON 文档，无论由哪个提供者提供，支持原子更新和一致性测试套件。 |
| [`@acryldev/kv-db`](https://www.npmjs.com/package/@acryldev/kv-db) | 基于 ACRYL db 端口的 kv 提供者，一个 Cordis 插件：在应用的 SQL 数据库中建立 kv 表，应用增长到 SQL 时数据继续保留。 |
| [`@acryldev/kv-json`](https://www.npmjs.com/package/@acryldev/kv-json) | ACRYL kv 端口的 JSON 文件提供者，一个 Cordis 插件：每次写入原子重写一个文件（临时文件后重命名）。 |
| [`@acryldev/launcher`](https://www.npmjs.com/package/@acryldev/launcher) | ACRYL 启动器的流程（创建应用、安装 Blend、拉取或分享插件、更新、检查本机、打开 ACRYL ADE）及各界面的会话（规格 050）。 |
| [`@acryldev/launcher-desktop`](https://www.npmjs.com/package/@acryldev/launcher-desktop) | 桌面应用的 ACRYL 页面（规格 050）：本机所有 ACRYL 应用、各自界面（Web、Desktop、CLI/TUI）以及新建应用、添加文件夹、启动与停止。 |
| [`@acryldev/loopback-http`](https://www.npmjs.com/package/@acryldev/loopback-http) | 所有私有 ACRYL Host 路由（工作区、Agent Control、插件管理、桌面端）背后的唯一严格同源回环检查与 JSON 辅助函数。 |
| [`@acryldev/manifest`](https://www.npmjs.com/package/@acryldev/manifest) | 应用即数据：blend.yaml 列出有序插件行及配置、参数和开关；负责校验、组合与锁定。 |
| [`@acryldev/mount-anchors`](https://www.npmjs.com/package/@acryldev/mount-anchors) | 可视化挂载锚点检查器（规格 039）：指向 ACRYL 运行界面并点击元素，解析出真实的 Cordis 槽位与源文件。 |
| [`@acryldev/node-server`](https://www.npmjs.com/package/@acryldev/node-server) | 框架的独立 HTTP 适配器，一个 Cordis 服务：在 ACRYL Host 未运行时通过 node:http 监听器提供完整 router。 |
| [`@acryldev/openai`](https://www.npmjs.com/package/@acryldev/openai) | 给智能体使用的真实模型：通过 fetch 调用任意 OpenAI 兼容聊天 API（OpenAI、DeepSeek、Ollama、LM Studio），支持工具调用，无 SDK。 |
| [`@acryldev/page`](https://www.npmjs.com/package/@acryldev/page) | 框架托管应用的页面：ACRYL frame 的最小文档、逐请求应用的索引注入，以及由 web-server 提供的客户端资源。 |
| [`@acryldev/plugin-admin`](https://www.npmjs.com/package/@acryldev/plugin-admin) | ACRYL 插件管理，一个适用于各界的 Cordis 插件：设置 > 插件生命周期的 Lifecycle 与 Architecture 选项卡（客户端）及私有同源路由（Host）。 |
| [`@acryldev/plugin-context`](https://www.npmjs.com/package/@acryldev/plugin-context) | 扩展上下文包：路由文档、已验证示例和编写技能，让 ACRYL 智能体能够编写自己的插件（规格 037）。 |
| [`@acryldev/plugin-hub`](https://www.npmjs.com/package/@acryldev/plugin-hub) | 在应用中保存、分享和拉取插件：pluginHub 服务（本地存储、按 sha512 和服务校验拉取、经 DSH 插件管理器安装）及 /plugin 聊天命令。 |
| [`@acryldev/plugin-hub-core`](https://www.npmjs.com/package/@acryldev/plugin-hub-core) | 保存、分享和拉取 Cordis 插件：点分插件名、源参数、带 sha512 的确定性打包、本地插件存储和拉取管线，不依赖 Cordis、DSH 或界面。 |
| [`@acryldev/plugin-share`](https://www.npmjs.com/package/@acryldev/plugin-share) | 在人与人之间分享插件：把已发布的插件拉进运行中的应用（按摘要校验），或以经确认的计划发布插件。 |
| [`@acryldev/router`](https://www.npmjs.com/package/@acryldev/router) | ACRYL 路由，一个 Cordis 服务：基于 Web 标准 Request 与 Response 的插件路由和中间件，并提供进程内 fetch 供各界面调用。 |
| [`@acryldev/router-http`](https://www.npmjs.com/package/@acryldev/router-http) | ACRYL router 的 Web 适配器：将路径前缀挂载到 DSH webServer，并通过 router 以 Web 标准 Request 与 Response 提供服务。 |
| [`@acryldev/sandbox`](https://www.npmjs.com/package/@acryldev/sandbox) | 在 Node 权限模型下的子进程中运行不受信任的代码（智能体编写的工具）：只能读取自身目录，不能创建子进程、无环境变量，并受时间与内存限制。 |
| [`@acryldev/save`](https://www.npmjs.com/package/@acryldev/save) | 把应用保存到自己的 git 仓库并分享：在 GitHub 上创建并推送独立仓库，只在人员确认计划后执行，并拒绝含密钥的文件和私有应用推送至公开远程。 |
| [`@acryldev/session-move`](https://www.npmjs.com/package/@acryldev/session-move) | 把 ACRYL 智能体会话迁移到 WebBoxes box 并迁回（acryl cloud）：将 DSH 会话日志转换为持久化会话文件，并把 box 的新条目带回 DSH 日志事件。 |
| [`@acryldev/settings`](https://www.npmjs.com/package/@acryldev/settings) | ACRYL 自有界面偏好：小型设置服务（注册、读取、更新、替换、监听），存于 ACRYL 主目录中的一个 YAML 文件，独立于 DeepSeek Harness 设置设计。 |
| [`@acryldev/shortcuts`](https://www.npmjs.com/package/@acryldev/shortcuts) | 基于 DSH 自身快捷键服务的 ACRYL 键盘命令，以及列出并重新绑定所有快捷键的 设置 > 快捷键。 |
| [`@acryldev/showcase`](https://www.npmjs.com/package/@acryldev/showcase) | 集体应用的展示页：/showcase 页面为应用内每个插件显示卡片（名称、作者、版本、来源、状态及链接），并在插件拉取或移除时实时更新。 |
| [`@acryldev/sign-in`](https://www.npmjs.com/package/@acryldev/sign-in) | ACRYL 登录：在 Web 与桌面端的 设置 > 模型 中通过账号登录模型提供者（Claude、ChatGPT/OpenAI Codex 及目录中的其他流程；DeepSeek 通过其账号对话框），终端通过本机回环回调登录。 |
| [`@acryldev/state`](https://www.npmjs.com/package/@acryldev/state) | ACRYL state 服务，一个 Cordis 服务：由插件拥有的可观察单元与派生值，可在进程内读取，经 router 以服务器发送事件流式传输，并通过一个 hook 绑定 React。 |
| [`@acryldev/support`](https://www.npmjs.com/package/@acryldev/support) | ACRYL 支持工具，一个 Cordis 插件：Web 界面写入日志文件，设置 > 支持 下载诊断归档（系统信息加脱敏日志）。 |
| [`@acryldev/system-prompt`](https://www.npmjs.com/package/@acryldev/system-prompt) | ACRYL 在 harness 系统提示词段落之上的自有塑造：ACRYL 身份、pi.dev 风格标签段落、无空段落以及上游贡献漂移记录。 |
| [`@acryldev/tasks`](https://www.npmjs.com/package/@acryldev/tasks) | 持久化任务记录：id、所有者、输入、状态、结果、追踪；追加写入应用主目录中的日志，重启后可读取。 |
| [`@acryldev/ui`](https://www.npmjs.com/package/@acryldev/ui) | ACRYL 的 Web 与桌面客户端 UI 库：基于应用自有原语的主题化组件（Stack、Card、Field、SwitchField、SettingsRow、SelectField、Segmented、Tabs、Dialog、EmptyState）、语义颜色角色和槽位辅助函数。 |
| [`@acryldev/ui-tui`](https://www.npmjs.com/package/@acryldev/ui-tui) | ACRYL 的终端（CLI）UI 库：与 @acryldev/ui 同名同契约的 pi-tui 组件，使用共享语义角色主题。 |
| [`@acryldev/versions`](https://www.npmjs.com/package/@acryldev/versions) | ACRYL 版本，一个含 Host 与客户端部分的 Cordis 插件：版本即提交，save 创建版本，restore 以新提交恢复，share 是显式推送，均位于私有同源路由之后。 |
| [`@acryldev/web`](https://www.npmjs.com/package/@acryldev/web) | acrylWeb 服务：承载页面的位置（目前为 DSH 的 webServer），让 ACRYL 插件无需注入 harness 服务即可检查回环地址。 |
| [`@acryldev/web-server`](https://www.npmjs.com/package/@acryldev/web-server) | 框架托管应用的 webServer 端口：DSH 驱动行注册的 node 请求与升级接口，由 @acryldev/node-server 的原始路由支撑。 |
| [`@acryldev/webboxes-kit`](https://github.com/acryldev/acryl/tree/main/plugins/webboxes-kit) | 面向 Blends 的 WebBoxes.ai 平台工具包：boxes.call、events.publish、events.on 和 agents.ask，含平台提供者（webboxes.ai box）和本地提供者。 |
| [`@acryldev/workspace`](https://www.npmjs.com/package/@acryldev/workspace) | ACRYL 第一方工作区外壳（规格 040）：支持 worktree 的侧栏、基于平铺的主画布（聊天、终端、文件、浏览器、差异、看板、文档）以及感知 git 的详情面板。 |

无作用域的 [`acryl`](https://www.npmjs.com/package/acryl) 命令也发布在 npmjs.com 上。

## 从源码运行

要求：Node.js `^22.19.0` 或 `>=24.0.0`，Corepack（它会选择固定的 PNPM 12.14.0）。Node 25 及更高版本不再自带
Corepack（Arch Linux、Omarchy 和 mise 会安装最新的 Node）：请先运行一次 `npm install -g corepack`。

```sh
corepack pnpm run upstream:sync
corepack pnpm install --frozen-lockfile
corepack pnpm run build
corepack pnpm run verify
```

常用命令：

- `corepack pnpm run verify` - 快速的无界面循环（类型检查 + 测试）
- `corepack pnpm run check` - 完整的无界面检查，交接前使用

仓库布局：`framework/`（Blends 框架及其包）、`runtime/`（稳定的核心）、`plugins/`（可替换的能力包）、`distribution/`（`acryl` 命令）、`deepseek-harness/`（固定版本的上游子模块，从不在功能分支上修改）。`scripts/verify-layout.mjs` 负责强制检查。

## 项目链接

- 官网：[acryl.dev](https://acryl.dev/) · 文档：[acryl.dev/docs](https://acryl.dev/docs)
- ACRYL Blends：[acrylblends.github.io](https://acrylblends.github.io) · Cordis 插件：[cordisplugins.github.io](https://cordisplugins.github.io)
- Discord：[discord.gg/cY9KXMex69](https://discord.gg/cY9KXMex69)
- Cordis：[github.com/cordiverse/cordis](https://github.com/cordiverse/cordis) · DeepSeek Harness：[github.com/deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)

## 参与贡献

ACRYL 欢迎对这些方向感兴趣的贡献者：智能体互操作、持久化上下文、Cordis 插件、开发者工具、终端、编辑器、动态 UI、安全，以及可自我扩展的软件。

贡献之前，请阅读 [`AGENTS.md`](AGENTS.md)、[ACRYL 入门说明](docs/onboarding/orientation_spec_acryl.md)和 [Cordis 规范](docs/cordis/cordis_spec.md)。欢迎加入 [Discord](https://discord.gg/cY9KXMex69) 一起讨论。

## 贡献者

感谢每一位参与构建 ACRYL 的人，每一份报告、想法和 PR 都算数：

<p>
  <a href="https://github.com/musichen" title="musichen"><img src="https://github.com/musichen.png?size=120" width="60" height="60" alt="musichen" style="border-radius:50%" /></a>
  <a href="https://github.com/levonk" title="levonk"><img src="https://github.com/levonk.png?size=120" width="60" height="60" alt="levonk" style="border-radius:50%" /></a>
  <a href="https://github.com/kuishou68" title="kuishou68"><img src="https://github.com/kuishou68.png?size=120" width="60" height="60" alt="kuishou68" style="border-radius:50%" /></a>
  <a href="https://github.com/smrifat1411" title="smrifat1411"><img src="https://github.com/smrifat1411.png?size=120" width="60" height="60" alt="smrifat1411" style="border-radius:50%" /></a>
</p>

[GitHub 上的所有贡献者](https://github.com/acryldev/acryl/graphs/contributors)。

具体谁做了什么，按姓名记录在：[CONTRIBUTORS.md](CONTRIBUTORS.md)（[中文](CONTRIBUTORS.zh.md)）。你的名字也属于这里，见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可证

ACRYL 使用 [MIT 许可证](LICENSE)。

## 致谢

ACRYL 建立在 [Cordis](https://github.com/cordiverse/cordis) 社区的工作之上，并延续了来自 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的架构灵感。感谢这两个项目，也感谢更广阔的开源编程智能体生态。
