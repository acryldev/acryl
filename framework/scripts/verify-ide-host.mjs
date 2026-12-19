#!/usr/bin/env node
// The composition gate for the host inversion (docs/plans/ide-host-inversion.md): the blank template is scaffolded through the built CLI with the
// frame packages as `file:` specs, installed, and its generated launcher runs in --check mode. It must report every row active, none pending,
// no DSH web row mounted, and a provider removed/restored and two reloads clean. The browser acceptance ((a)-(h), the PTY, the chat mock, the
// door) is the template gate; this one is the composition.
//
//   node --import ./scripts/workspace-source.mjs scripts/verify-ide-host.mjs [--keep]
import './lib/scratch-home.mjs'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { devtools, startChrome, stopChrome } from './lib/door-probe.mjs'
import { frameSpecsEnv } from './lib/ide-specs.mjs'
import { pinUnpublishedPackages } from './lib/local-packages.mjs'

/**
 * Loopback-only Anthropic-Messages stub for the first-turn approval and question checks: a dummy key is sent only to this
 * 127.0.0.1 server (the host's env), every request is recorded with its socket address, and the reply follows the user's
 * prompt marker so the ordinary nonblank-session step still gets a plain text turn.
 */
function startStubLlm() {
  const requests = []
  const key = `sk-verify-ide-host-${randomBytes(12).toString('hex')}`
  const server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => {
      body += chunk
    })
    request.on('end', () => {
      const remoteAddress = request.socket.remoteAddress ?? ''
      const loopback =
        remoteAddress === '127.0.0.1' ||
        remoteAddress === '::ffff:127.0.0.1' ||
        remoteAddress === '::1'
      requests.push({
        method: request.method,
        url: request.url,
        headers: request.headers,
        body,
        remoteAddress,
        loopback,
      })
      if (!loopback) {
        response.writeHead(403)
        response.end('loopback only')
        return
      }
      if (request.method !== 'POST' || !String(request.url).endsWith('/messages')) {
        response.writeHead(404)
        response.end()
        return
      }
      let payload = {}
      try {
        payload = JSON.parse(body)
      } catch {
        // The reply below still streams so a malformed body fails in the provider's own parser.
      }
      const messages = Array.isArray(payload.messages) ? payload.messages : []
      const hasToolResult = messages.some(
        (message) =>
          Array.isArray(message.content) &&
          message.content.some((block) => block !== null && block.type === 'tool_result'),
      )
      const userText = messages
        .filter((message) => message.role === 'user')
        .flatMap((message) => (Array.isArray(message.content) ? message.content : []))
        .filter((block) => block !== null && block.type === 'text')
        .map((block) => String(block.text))
        .join(' ')
      response.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      })
      const send = (event, data) => {
        response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      }
      send('message_start', {
        type: 'message_start',
        message: {
          id: `msg_stub_${String(requests.length)}`,
          type: 'message',
          role: 'assistant',
          model: typeof payload.model === 'string' ? payload.model : 'deepseek-flash',
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 16, output_tokens: 0 },
        },
      })
      const startBlock = (index, contentBlock) => {
        send('content_block_start', {
          type: 'content_block_start',
          index,
          content_block: contentBlock,
        })
      }
      const delta = (index, value) => {
        send('content_block_delta', { type: 'content_block_delta', index, delta: value })
      }
      const stopBlock = (index) => {
        send('content_block_stop', { type: 'content_block_stop', index })
      }
      const finish = (stopReason) => {
        send('message_delta', {
          type: 'message_delta',
          delta: { stop_reason: stopReason, stop_sequence: null },
          usage: { output_tokens: 12 },
        })
        send('message_stop', { type: 'message_stop' })
        response.end()
      }
      const textReply = (text) => {
        startBlock(0, { type: 'text', text: '' })
        delta(0, { type: 'text_delta', text })
        stopBlock(0)
        finish('end_turn')
      }
      const toolReply = (name, input) => {
        startBlock(0, {
          type: 'tool_use',
          id: `toolu_stub_${String(requests.length)}`,
          name,
          input: {},
        })
        delta(0, { type: 'input_json_delta', partial_json: JSON.stringify(input) })
        stopBlock(0)
        finish('tool_use')
      }
      if (hasToolResult) {
        textReply(
          userText.includes('C1 question test')
            ? 'Question answered complete.'
            : 'Approval flow complete.',
        )
        return
      }
      if (userText.includes('C1 approval test')) {
        toolReply('bash', {
          command: 'echo approved',
          sandbox_permissions: 'danger-full-access',
          justification: 'first-turn approval test',
        })
        return
      }
      if (userText.includes('C1 question test')) {
        toolReply('ask_user_question', {
          questions: [
            {
              id: 'q1',
              question: 'Which color?',
              header: 'Choice',
              options: [{ label: 'Blue' }, { label: 'Red' }],
            },
          ],
        })
        return
      }
      textReply('pong from the mock')
    })
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      let closing
      resolve({
        url: `http://127.0.0.1:${String(server.address().port)}`,
        key,
        requests,
        close: () => {
          closing ??= new Promise((done) => {
            server.closeAllConnections()
            server.close(() => {
              done()
            })
          })
          return closing
        },
      })
    })
  })
}

const root = resolve(import.meta.dirname, '..')
const scratch = mkdtempSync(join(tmpdir(), 'verify-ide-host-'))
const keep = process.argv.includes('--keep')
const log = (message) => console.log(`verify-ide-host: ${message}`)
const fail = (message) => {
  throw new Error(`verify-ide-host: ${message}`)
}
const cli = join(root, 'packages', 'cli', 'bin', 'acrylblends.js')
const app = join(scratch, 'app')
const home = join(scratch, 'home')
let stub

const run = (command, args, cwd = app, extraEnv = {}) => {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...extraEnv },
  })
  if (result.status !== 0)
    fail(
      `${command} ${args.join(' ')} failed (exit ${String(result.status)}):\n${result.stdout}${result.stderr}`,
    )
  return result.stdout
}

try {
  const env = {
    ACRYLBLENDS_FRAME_PACKAGES: frameSpecsEnv(root, {
      dshVersion: '0.3.0-rc.4',
    }),
  }
  run(
    process.execPath,
    [cli, 'init', app, '--name', 'host-app', '--template', 'blank', '--yes', '--no-next'],
    root,
    env,
  )
  // A release-prep commit raises versions npm does not have yet: those come from this checkout's packed tarballs.
  pinUnpublishedPackages(app, resolve(root, '..'), scratch, log)
  run('npm', ['install', '--no-audit', '--no-fund'])
  log('scaffolded and installed the blank app')
  const check = run(
    process.execPath,
    ['--import', './plugins/node-server/src/register.ts', 'scripts/ide-host.mjs', '--check'],
    app,
    { ACRYLBLENDS_HOME: home, ACRYLBLENDS_PORT: '0' },
  )
  for (const line of check.split('\n').filter((entry) => entry.startsWith('acrylblends host:')))
    log(line.slice('acrylblends host: '.length))
  if (!/every row active \(\d+ rows\), no DSH web row mounted/u.test(check))
    fail(`the composition did not report every row active with no DSH web row:\n${check}`)
  if (!/PENDING on provider removal, active on restore, two reloads clean/u.test(check))
    fail(`the lifecycle check did not pass:\n${check}`)
  run('npm', ['test'])
  run('npm', ['run', 'check'])
  log("the app's own tests and typecheck pass")

  // Client boot: a server row can be ACTIVE while the browser half's required client entries stay PENDING (DSH 0.3 plugin rows waiting
  // for a service no mounted row provides), which --check cannot see. Boot the same host and page in headless Chrome and fail on the
  // pending-entries banner, so a missing client provider row cannot reach a release.
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
  stub = await startStubLlm()
  const hostEnv = {
    ...process.env,
    ACRYLBLENDS_HOME: home,
    ACRYLBLENDS_PORT: '0',
    DEEPSEEK_BASE_URL: stub.url,
    DEEPSEEK_API_KEY: stub.key,
  }
  const host = spawn(
    process.execPath,
    ['--import', './plugins/node-server/src/register.ts', 'scripts/ide-host.mjs'],
    { cwd: app, env: hostEnv, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  let hostOutput = ''
  host.stdout.on('data', (chunk) => {
    hostOutput += chunk
  })
  host.stderr.on('data', (chunk) => {
    hostOutput += chunk
  })
  const chromeProfile = mkdtempSync(join(tmpdir(), 'verify-ide-host-chrome-'))
  let chrome
  let session
  let session2
  try {
    const url = await (async () => {
      const deadline = Date.now() + 60_000
      while (Date.now() < deadline) {
        const found = /acrylblends host: (http:\/\/\S+)/u.exec(hostOutput)
        if (found !== null) return found[1]
        if (host.exitCode !== null)
          fail(
            `the client boot host exited (${String(host.exitCode)}):\n${hostOutput.slice(-2500)}`,
          )
        await sleep(100)
      }
      fail(`the client boot host printed no address:\n${hostOutput.slice(-2500)}`)
    })()
    chrome = await startChrome(chromeProfile)
    session = await devtools(chrome.port)
    await session.send('Page.enable')
    await session.send('Network.enable')
    const lazyRows = [
      ['ui-settings-general', '@deepseek-ai/dsh-client-ui-settings-general'],
      ['ui-settings-models', '@deepseek-ai/dsh-client-ui-settings-models'],
      ['ui-settings-session-log', '@deepseek-ai/dsh-client-ui-settings-session-log'],
      ['ui-shortcuts', '@deepseek-ai/dsh-client-ui-shortcuts'],
      ['ui-trajectory', '@deepseek-ai/dsh-client-ui-trajectory'],
      ['ui-sidebar-documentpreview', '@deepseek-ai/dsh-client-ui-sidebar-documentpreview'],
      ['ui-open-in-app', '@deepseek-ai/dsh-client-ui-open-in-app'],
      ['ui-plan', '@deepseek-ai/dsh-client-ui-plan'],
      ['ui-tool', '@deepseek-ai/dsh-client-ui-tool'],
      ['ui-attachment', '@deepseek-ai/dsh-client-ui-attachment'],
      ['ui-goal', '@deepseek-ai/dsh-client-ui-goal'],
      ['ui-message-feedback', '@deepseek-ai/dsh-client-ui-message-feedback'],
      ['ui-deliverables', '@deepseek-ai/dsh-client-ui-deliverables'],
    ]
    const liveRows = [
      ['ui-approval', '@deepseek-ai/dsh-client-ui-approval'],
      ['ui-user-questions', '@deepseek-ai/dsh-client-ui-user-questions'],
    ]
    const settingsRows = lazyRows.slice(0, 4)
    const viewerRows = lazyRows.slice(4, 8)
    const chatExtraRows = lazyRows.slice(8)
    const evaluateOn = async (targetSession, expression) => {
      const answer = await targetSession.send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      })
      if (answer.result?.exceptionDetails !== undefined)
        fail(
          `the page evaluation failed: ${answer.result.exceptionDetails.exception?.description ?? answer.result.exceptionDetails.text}`,
        )
      return answer.result?.result?.value
    }
    const evaluate = (expression) => evaluateOn(session, expression)
    const requestUrls = () =>
      session
        .events()
        .filter((message) => message.method === 'Network.requestWillBeSent')
        .map((message) => String(message.params?.request?.url ?? ''))
    const rowRequestsSince = (rows, start = 0) => {
      const urls = session
        .events()
        .slice(start)
        .filter((message) => message.method === 'Network.requestWillBeSent')
        .map((message) => String(message.params?.request?.url ?? ''))
      return rows.flatMap(([id, pkg]) => {
        const count = urls.filter((url) => url.includes(`??${pkg}/client.js`)).length
        return count === 0 ? [] : [{ id, pkg, count }]
      })
    }
    const assertRowsOnce = (rows, phase, start = 0) => {
      const seen = rowRequestsSince(rows, start)
      for (const [id, pkg] of rows) {
        const count = seen.find((item) => item.id === id)?.count ?? 0
        if (count !== 1)
          fail(
            `${phase}: ${id} (${pkg}) was requested ${String(count)} times, expected once; plugin requests:\n${requestUrls()
              .filter((url) => url.includes('/plugins/??'))
              .slice(-15)
              .join('\n')}`,
          )
      }
    }
    const waitForOn = async (targetEvaluate, probe, ms, message, every = 200) => {
      const end = Date.now() + ms
      while (Date.now() < end) {
        const answer = await probe()
        if (answer) return answer
        await sleep(every)
      }
      const text = await targetEvaluate('document.body?.innerText ?? ""').catch(() => '')
      fail(`${message}\n${String(text).slice(0, 2500)}`)
    }
    const waitFor = (probe, ms, message, every = 200) =>
      waitForOn(evaluate, probe, ms, message, every)
    const bootOn = async (targetSession) => {
      let booted = false
      let pageText = ''
      const deadline = Date.now() + 30_000
      while (Date.now() < deadline) {
        await sleep(250)
        const answer = await targetSession.send('Runtime.evaluate', {
          expression: `({ text: document.body?.innerText ?? '', right: document.querySelector('.acrylBlendsRight') !== null, settings: document.querySelector('.acrylBlendsSettings') !== null })`,
          returnByValue: true,
        })
        pageText = answer.result?.result?.value?.text ?? ''
        const right = answer.result?.result?.value?.right === true
        const settings = answer.result?.result?.value?.settings === true
        if (/Failed to load plugins|web boot:|did not activate|pending \(waiting/iu.test(pageText))
          fail(`the client boot failed in the browser:\n${pageText.slice(0, 2500)}`)
        if (right && settings) {
          booted = true
          break
        }
      }
      if (!booted)
        fail(`the client page did not render the frame in 30 s:\n${pageText.slice(0, 2500)}`)
    }
    const bootPage = () => bootOn(session)
    const clickGear = async () =>
      await evaluate(`(() => {
        const gear = document.querySelector('.acrylBlendsSettings button[aria-label="Settings"]')
        gear?.click()
        return gear !== null
      })()`)
    const waitForSettingsDialog = async () =>
      await waitFor(
        async () =>
          (await evaluate(
            `[...document.querySelectorAll('[role=dialog]')].some((dialog) => dialog.querySelector('nav') !== null)`,
          )) === true,
        20_000,
        'Settings did not open after lazy-loading group A',
      )
    const pressEscape = async () => {
      for (const type of ['keyDown', 'keyUp'])
        await session.send('Input.dispatchKeyEvent', {
          type,
          key: 'Escape',
          code: 'Escape',
          windowsVirtualKeyCode: 27,
          nativeVirtualKeyCode: 27,
        })
    }
    const openShortcutReference = async () => {
      const clicked = await waitFor(
        async () =>
          (await evaluate(`(() => {
            const button = [...document.querySelectorAll('[role=dialog] button')]
              .find((candidate) => ['Edit shortcuts', '编辑快捷键'].includes((candidate.getAttribute('aria-label') ?? '').trim()))
            button?.click()
            return button !== undefined
          })()`)) === true,
        10_000,
        'Settings has no Shortcuts row from lazy group A',
      )
      if (!clicked) fail('Settings has no Shortcuts row after group A loaded')
      return await waitFor(
        async () => {
          const text = await evaluate('document.body?.innerText ?? ""')
          return /Find a file/u.test(text) && /Keyboard shortcuts|快捷键/u.test(text)
            ? text
            : undefined
        },
        10_000,
        'the Shortcuts reference modal did not render',
      )
    }
    const closeSettings = async () => {
      await pressEscape()
      await sleep(300)
      await pressEscape()
      await sleep(500)
      await waitFor(
        async () =>
          (await evaluate(
            `![...document.querySelectorAll('[role=dialog]')].some((dialog) => dialog.querySelector('nav') !== null)`,
          )) === true,
        5_000,
        'Settings did not close after Escape',
      )
    }

    await session.send('Page.navigate', { url })
    await bootPage()
    const initialBoot = await evaluate(
      'window.__DSH_BOOT__?.entries?.map((entry) => entry.id) ?? []',
    )
    for (const [id, pkg] of lazyRows)
      if (initialBoot.includes(pkg))
        fail(`lazy client row ${id} (${pkg}) was in the first boot graph`)
    for (const [id, pkg] of liveRows)
      if (!initialBoot.includes(pkg))
        fail(`live-event client row ${id} (${pkg}) was not in the first boot graph`)
    if (rowRequestsSince(lazyRows).length > 0)
      fail(
        `a lazy client row was requested on first paint: ${JSON.stringify(rowRequestsSince(lazyRows))}`,
      )
    log(
      'the client page boots in headless Chrome with no required client entry pending, boots the 2 live-event rows, and excludes the 13 lazy rows',
    )

    const origin = new URL(url).origin
    const unauthenticated = await fetch(`${origin}/api/acryl-frame/client-rows`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids: [lazyRows[0][0]] }),
    })
    if (unauthenticated.status !== 401)
      fail(
        `the ensure route answered ${String(unauthenticated.status)} without the frame cookie, expected 401`,
      )
    for (const id of ['ui-chat', ...liveRows.map(([rowId]) => rowId)]) {
      const invalidId = await evaluate(`fetch('/api/acryl-frame/client-rows', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids: [${JSON.stringify(id)}] }),
      }).then(async (response) => ({ status: response.status, text: await response.text() }))`)
      if (invalidId?.status !== 400)
        fail(`the ensure route accepted the non-lazy id ${id}: ${JSON.stringify(invalidId)}`)
    }
    if (rowRequestsSince(lazyRows).length > 0)
      fail('an unauthenticated or non-lazy ensure request enabled a lazy client row')
    log(
      'the ensure route refuses unauthenticated (401) and non-lazy or live-row ids (400) and enables nothing',
    )

    if ((await clickGear()) !== true) fail('the top bar has no Settings gear on first paint')
    await waitForSettingsDialog()
    await waitFor(
      async () => rowRequestsSince(settingsRows).length === settingsRows.length,
      10_000,
      'Settings did not load all group A rows',
    )
    assertRowsOnce(settingsRows, 'Settings first use')
    if (rowRequestsSince(viewerRows).length > 0)
      fail(`viewer rows loaded on Settings use: ${JSON.stringify(rowRequestsSince(viewerRows))}`)
    const beforeViewers = await openShortcutReference()
    if (/Open locally|在本地打开/u.test(beforeViewers))
      fail('Open in app shortcut rendered before group B loaded')
    await closeSettings()
    log('Settings loads group A once and renders Models and the Shortcuts reference')

    await evaluate(`document.querySelector('.acrylBlendsPlus')?.click()`)
    await sleep(350)
    const chatItemClicked = await evaluate(`(() => {
      const item = [...document.querySelectorAll('[role=menuitem],button,[role=button]')]
        .find((candidate) => {
          const text = (candidate.innerText ?? '').trim()
          return text.startsWith('Chat') && text.includes('a new chat')
        })
      item?.click()
      return item !== undefined
    })()`)
    if (chatItemClicked !== true) fail('the + menu has no Chat item to trigger viewer rows')
    await waitFor(
      async () => rowRequestsSince(viewerRows).length === viewerRows.length,
      15_000,
      'first chat use did not load group B rows',
    )
    assertRowsOnce(viewerRows, 'first chat use')
    assertRowsOnce(settingsRows, 'after first chat use')
    const pageAfterViewers = await evaluate('document.body?.innerText ?? ""')
    if (
      /Failed to load plugins|web boot:|did not activate|pending \(waiting/iu.test(pageAfterViewers)
    )
      fail(`group B left a client entry pending:\n${pageAfterViewers.slice(0, 2500)}`)
    await clickGear()
    await waitForSettingsDialog()
    const afterViewers = await openShortcutReference()
    if (!/Open locally|在本地打开/u.test(afterViewers))
      fail('Open in app shortcut did not render after group B loaded')
    assertRowsOnce(settingsRows, 'after reopening Settings')
    await closeSettings()
    log('first chat use loads group B once and Open in app renders in the Shortcuts reference')

    await evaluate('window.__lazyTestMarker = true')
    await session.send('Page.reload')
    await waitFor(
      async () => (await evaluate('window.__lazyTestMarker === undefined')) === true,
      20_000,
      'the page reload did not replace the page',
    )
    await bootPage()
    await waitFor(
      async () =>
        (await evaluate(`document.querySelector('.acrylBlendsSettingsFallback') !== null`)) ===
        true,
      15_000,
      'the reloaded page did not end with Settings back on the lazy fallback gear',
    )
    if ((await clickGear()) !== true) fail('the top bar has no Settings gear after reload')
    await waitForSettingsDialog()
    const afterReloadShortcuts = await openShortcutReference()
    if (/Open locally|在本地打开/u.test(afterReloadShortcuts))
      fail('group B stayed active after a single-page reload')
    await closeSettings()
    log('a single-page reload ends with all 13 lazy rows excluded')

    // Two pages share one host: a fresh second page must not reset rows the first page is using.
    if ((await clickGear()) !== true)
      fail('the top bar has no Settings gear before the second page')
    await waitForSettingsDialog()
    const pageTargets = async () =>
      await (await fetch(`http://127.0.0.1:${String(chrome.port)}/json`)).json()
    const page1Target = await waitFor(
      async () =>
        (await pageTargets()).find(
          (target) => target.type === 'page' && String(target.url).startsWith(origin),
        ),
      10_000,
      'the first page target was not found',
    )
    const created = await fetch(
      `http://127.0.0.1:${String(chrome.port)}/json/new?${encodeURIComponent(`${origin}/`)}`,
      { method: 'PUT' },
    )
    if (!created.ok) fail(`the second page target was not created: HTTP ${String(created.status)}`)
    const page2Info = await created.json()
    const page2Id = page2Info.id
    if (typeof page2Id !== 'string')
      fail(`the second page target has no id: ${JSON.stringify(page2Info)}`)
    const page2Target = await waitFor(
      async () => (await pageTargets()).find((target) => target.id === page2Id),
      10_000,
      'the second page target did not appear',
    )
    session2 = await devtools(chrome.port, page2Target)
    await session2.send('Page.enable')
    await session2.send('Network.enable')
    const evaluate2 = (expression) => evaluateOn(session2, expression)
    const waitFor2 = (probe, ms, message, every = 200) =>
      waitForOn(evaluate2, probe, ms, message, every)
    await bootOn(session2)
    const page2Boot = await evaluate2(
      'window.__DSH_BOOT__?.entries?.map((entry) => entry.id) ?? []',
    )
    for (const [id, pkg] of settingsRows)
      if (!page2Boot.includes(pkg))
        fail(`group A row ${id} (${pkg}) was not active after the second page loaded`)
    const page1SettingsAlive = await evaluate(`(() => {
      const dialog = [...document.querySelectorAll('[role=dialog]')]
        .find((candidate) => candidate.querySelector('nav') !== null)
      return dialog !== undefined && /Models|模型/u.test(dialog.innerText)
    })()`)
    if (page1SettingsAlive !== true)
      fail('the second page closed page 1 Settings or unloaded group A')
    log('with two pages, a fresh second page keeps page 1 Settings rendered and group A active')

    const closed = await fetch(
      `http://127.0.0.1:${String(chrome.port)}/json/close/${encodeURIComponent(page1Target.id)}`,
    )
    if (!closed.ok) fail(`page 1 could not be closed: HTTP ${String(closed.status)}`)
    await waitFor2(
      async () =>
        (await pageTargets()).some((target) => target.id === page1Target.id) ? undefined : true,
      10_000,
      'page 1 did not close',
    )
    await evaluate2('window.__lazyTestMarker = true')
    await session2.send('Page.reload')
    await waitFor2(
      async () => (await evaluate2('window.__lazyTestMarker === undefined')) === true,
      20_000,
      'the second page reload did not replace the page',
    )
    await bootOn(session2)
    await waitFor2(
      async () =>
        (await evaluate2(`document.querySelector('.acrylBlendsSettingsFallback') !== null`)) ===
        true,
      15_000,
      'the reloaded second page did not end with Settings back on the lazy fallback gear',
    )
    const page2GearClicked = await evaluate2(`(() => {
      const gear = document.querySelector('.acrylBlendsSettings button[aria-label="Settings"]')
      gear?.click()
      return gear !== null
    })()`)
    if (page2GearClicked !== true) fail('the second page has no Settings gear after reload')
    await waitFor2(
      async () =>
        (await evaluate2(
          `[...document.querySelectorAll('[role=dialog]')].some((dialog) => dialog.querySelector('nav') !== null)`,
        )) === true,
      20_000,
      'Settings did not open on the second page after reload',
    )
    await waitFor2(
      async () =>
        (await evaluate2(`(() => {
          const button = [...document.querySelectorAll('[role=dialog] button')]
            .find((candidate) => ['Edit shortcuts', '编辑快捷键'].includes((candidate.getAttribute('aria-label') ?? '').trim()))
          button?.click()
          return button !== undefined
        })()`)) === true,
      10_000,
      'the second page Settings has no Shortcuts row after reload',
    )
    const page2Shortcuts = await waitFor2(
      async () => {
        const text = await evaluate2('document.body?.innerText ?? ""')
        return /Find a file/u.test(text) && /Keyboard shortcuts|快捷键/u.test(text)
          ? text
          : undefined
      },
      10_000,
      'the second page Shortcuts reference did not render after reload',
    )
    if (/Open locally|在本地打开/u.test(page2Shortcuts))
      fail('group B stayed active after page 1 closed and page 2 reloaded')
    log('after page 1 closes, reloading page 2 resets the lazy rows: all 13 are excluded')

    // Group C1: a fresh page boots the two live-event rows (approval, user questions) and keeps the five display rows lazy
    // until host session state (running / nonblank) or a projection asks for them. The stub LLM below is loopback-only and
    // its dummy key exists only in the host process env.
    const closedPage2 = await fetch(
      `http://127.0.0.1:${String(chrome.port)}/json/close/${encodeURIComponent(page2Id)}`,
    )
    if (!closedPage2.ok)
      fail(`page 2 could not be closed for the C1 fresh page: HTTP ${String(closedPage2.status)}`)
    await waitFor2(
      async () =>
        (await pageTargets()).some((target) => target.id === page2Id) ? undefined : true,
      10_000,
      'page 2 did not close for the C1 fresh page',
    )
    session2?.close()
    session2 = undefined
    const freshPageCreated = await fetch(
      `http://127.0.0.1:${String(chrome.port)}/json/new?about:blank`,
      { method: 'PUT' },
    )
    if (!freshPageCreated.ok)
      fail(`the fresh C1 page target was not created: HTTP ${String(freshPageCreated.status)}`)
    const freshPageInfo = await freshPageCreated.json()
    const freshPageId = freshPageInfo.id
    if (typeof freshPageId !== 'string')
      fail(`the fresh C1 page target has no id: ${JSON.stringify(freshPageInfo)}`)
    const freshPageTarget = await waitFor(
      async () => (await pageTargets()).find((target) => target.id === freshPageId),
      10_000,
      'the fresh C1 page target did not appear',
    )
    session2 = await devtools(chrome.port, freshPageTarget)
    await session2.send('Page.enable')
    await session2.send('Network.enable')
    const freshStart = session2.events().length
    await session2.send('Page.navigate', { url: `${origin}/` })
    await bootOn(session2)
    const freshBoot = await evaluate2(
      'window.__DSH_BOOT__?.entries?.map((entry) => entry.id) ?? []',
    )
    for (const [id, pkg] of lazyRows)
      if (freshBoot.includes(pkg)) fail(`the fresh C1 page booted lazy row ${id} (${pkg})`)
    for (const [id, pkg] of liveRows)
      if (!freshBoot.includes(pkg))
        fail(`the fresh C1 page did not boot the live-event row ${id} (${pkg})`)
    const freshUrls = () =>
      session2
        .events()
        .slice(freshStart)
        .filter((message) => message.method === 'Network.requestWillBeSent')
        .map((message) => String(message.params?.request?.url ?? ''))
    for (const [id, pkg] of lazyRows)
      if (freshUrls().some((url) => url.includes(`??${pkg}/client.js`)))
        fail(`the fresh C1 page requested lazy row ${id} (${pkg}) on first paint`)
    if (freshUrls().some((url) => url.endsWith('/api/acryl-frame/client-rows')))
      fail('the fresh C1 page sent an ensure request before the first turn ran')
    log('a fresh page boots the 2 live-event rows and no C1 display row on first paint')
    const typeAndSend = async (text) => {
      await waitFor2(
        async () =>
          (await evaluate2(
            `document.querySelector('[contenteditable=true][aria-label^="Describe"]') !== null`,
          )) === true,
        20_000,
        'the fresh C1 page has no chat composer',
      )
      let typed = false
      for (let attempt = 0; attempt < 3 && !typed; attempt += 1) {
        await evaluate2(
          `document.querySelector('[contenteditable=true][aria-label^="Describe"]')?.focus()`,
        )
        await session2.send('Input.insertText', { text })
        await sleep(250)
        typed = await waitFor2(
          async () =>
            (await evaluate2(
              `(document.querySelector('[contenteditable=true][aria-label^="Describe"]')?.textContent ?? '').includes(${JSON.stringify(text)})`,
            )) === true,
          5_000,
          'the composer did not take the prompt text',
        )
      }
      if (typed !== true) fail('the composer did not take the prompt text')
      await waitFor2(
        async () =>
          (await evaluate2(`(() => {
            const button = document.querySelector('button[aria-label="Send message"]')
            return button !== null && !button.disabled
          })()`)) === true,
        15_000,
        'the chat composer has no enabled Send message button',
      )
      await evaluate2(
        `(() => { document.querySelector('button[aria-label="Send message"]')?.click(); return true })()`,
      )
    }
    const firstTurnStart = session2.events().length
    await typeAndSend('C1 approval test')
    const c1Ensure = await waitFor2(
      async () => {
        const rows = session2
          .events()
          .slice(firstTurnStart)
          .filter(
            (message) =>
              message.method === 'Network.requestWillBeSent' &&
              String(message.params?.request?.url ?? '').endsWith('/api/acryl-frame/client-rows'),
          )
        return rows.find((message) => {
          const body = String(message.params?.request?.postData ?? '')
          return chatExtraRows.every(([id]) => body.includes(id))
        })
      },
      15_000,
      'the first running turn did not ensure all five C1 display rows from host session state',
    )
    if (c1Ensure === undefined) fail('C1 display rows were not ensured on the first turn')
    await waitFor2(
      async () => {
        const urls = session2
          .events()
          .slice(firstTurnStart)
          .filter((message) => message.method === 'Network.requestWillBeSent')
          .map((message) => String(message.params?.request?.url ?? ''))
        return chatExtraRows.every(([, pkg]) =>
          urls.some((url) => url.includes(`??${pkg}/client.js`)),
        )
          ? true
          : undefined
      },
      20_000,
      'the C1 display rows did not load after the first turn started',
    )
    const approvalCard = await waitFor2(
      async () => {
        const text = await evaluate2('document.body?.innerText ?? ""')
        return /Waiting for approval|等待审批/u.test(text) && /Allow once|允许一次/u.test(text)
          ? text
          : undefined
      },
      20_000,
      'the approval raised on the first turn of the fresh page was not shown',
    )
    if (!/Waiting for approval|等待审批/u.test(approvalCard))
      fail('the approval card text is missing')
    if ((await evaluate2(`document.querySelector('[data-approval-key]') !== null`)) !== true)
      fail('the approval card has no data-approval-key')
    const approvalModelRequest = stub.requests.find(
      (request) =>
        request.headers['x-api-key'] === stub.key &&
        request.body.includes('C1 approval test') &&
        !request.body.includes('tool_result'),
    )
    if (approvalModelRequest === undefined)
      fail('the stub LLM never received the first approval turn on loopback')
    if (!approvalModelRequest.loopback)
      fail('the approval first turn reached the stub from outside loopback')
    await evaluate2('window.__approvalReloadMarker = true')
    await session2.send('Page.reload')
    await waitFor2(
      async () => (await evaluate2('window.__approvalReloadMarker === undefined')) === true,
      20_000,
      'the approval reload did not replace the fresh page',
    )
    await bootOn(session2)
    const reloadedApproval = await waitFor2(
      async () => {
        const text = await evaluate2('document.body?.innerText ?? ""')
        return /Waiting for approval|等待审批/u.test(text) &&
          /Allow once|允许一次/u.test(text) &&
          (await evaluate2(`document.querySelector('[data-approval-key]') !== null`)) === true
          ? text
          : undefined
      },
      20_000,
      'the pending approval card did not reappear after reloading the page',
    )
    if (!/Waiting for approval|等待审批/u.test(reloadedApproval))
      fail('the reloaded approval card text is missing')
    const allowed = await evaluate2(`(() => {
      const card = document.querySelector('[data-approval-key]')
      const button = card === null
        ? undefined
        : [...card.querySelectorAll('button')].find((candidate) =>
            ['Allow once', '允许一次'].includes((candidate.textContent ?? '').trim()),
          )
      button?.click()
      return button !== undefined
    })()`)
    if (allowed !== true) fail('the reloaded approval card has no Allow once button')
    await waitFor2(
      async () => {
        const text = await evaluate2('document.body?.innerText ?? ""')
        return !/Waiting for approval|等待审批/u.test(text) &&
          (await evaluate2(`document.querySelector('[data-approval-key]') === null`)) === true &&
          /Approval flow complete\./u.test(text)
          ? true
          : undefined
      },
      30_000,
      'Allow once on the reloaded approval did not complete the first turn',
    )
    log(
      'an approval raised on the first turn of a fresh page is shown, survives a reload while pending, and Allow once completes the turn',
    )

    // The other live row: ask_user_question on the first turn of a fresh blank chat.
    const beforeNewChat = await evaluate2(
      `fetch('/api/acryl-blends-frame/branches/chats', { credentials: 'same-origin' }).then((response) => response.json())`,
    )
    await evaluate2(`document.querySelector('.acrylBlendsPlus')?.click()`)
    await sleep(350)
    await waitFor2(
      async () =>
        (await evaluate2(`(() => {
          const item = [...document.querySelectorAll('[role=menuitem],button,[role=button]')]
            .find((candidate) => {
              const text = (candidate.innerText ?? '').trim()
              return text.startsWith('Chat') && text.includes('a new chat')
            })
          item?.click()
          return item !== undefined
        })()`)) === true,
      10_000,
      'the + menu has no Chat item to start a blank question chat',
    )
    const newChatId = await waitFor2(
      async () => {
        const chats = await evaluate2(
          `fetch('/api/acryl-blends-frame/branches/chats', { credentials: 'same-origin' }).then((response) => response.json())`,
        )
        const open = Array.isArray(chats?.open) ? chats.open : []
        const before = Array.isArray(beforeNewChat?.open) ? beforeNewChat.open : []
        return open.find((id) => !before.includes(id))
      },
      15_000,
      'the + Chat did not open a new blank session for the question first turn',
    )
    if (typeof newChatId !== 'string') fail('the question chat has no session id')
    await waitFor2(
      async () =>
        (await evaluate2(
          `document.querySelector('[contenteditable=true][aria-label^="Describe"]') !== null`,
        )) === true,
      15_000,
      'the new blank question chat has no composer',
    )
    await typeAndSend('C1 question test')
    const questionCard = await waitFor2(
      async () => {
        const text = await evaluate2('document.body?.innerText ?? ""')
        return /Which color\?/u.test(text) &&
          (await evaluate2(`document.querySelector('[data-question-key]') !== null`)) === true
          ? text
          : undefined
      },
      20_000,
      'the question raised on the first turn of the fresh chat was not shown',
    )
    if (!questionCard.includes('Which color?')) fail('the question card text is missing')
    const blueChosen = await evaluate2(`(() => {
      const card = document.querySelector('[data-question-key]')
      const option = card === null
        ? undefined
        : [...card.querySelectorAll('[role=radio]')].find((candidate) =>
            ['Blue', '蓝色'].includes(
              (candidate.getAttribute('aria-label') ?? candidate.textContent ?? '').trim(),
            ),
          )
      option?.click()
      return option !== undefined
    })()`)
    if (blueChosen !== true) fail('the question card has no Blue option')
    await waitFor2(
      async () =>
        (await evaluate2(`(() => {
          const card = document.querySelector('[data-question-key]')
          const button = card === null
            ? undefined
            : [...card.querySelectorAll('button')].find((candidate) =>
                ['Submit', '提交'].includes((candidate.textContent ?? '').trim()),
              )
          return button !== undefined && !button.disabled
        })()`)) === true,
      10_000,
      'the question Submit button did not enable after choosing Blue',
    )
    await evaluate2(`(() => {
      const card = document.querySelector('[data-question-key]')
      const button = card === null
        ? undefined
        : [...card.querySelectorAll('button')].find((candidate) =>
            ['Submit', '提交'].includes((candidate.textContent ?? '').trim()),
          )
      button?.click()
      return button !== undefined
    })()`)
    await waitFor2(
      async () => {
        const text = await evaluate2('document.body?.innerText ?? ""')
        return (await evaluate2(`document.querySelector('[data-question-key]') === null`)) ===
          true && /Question answered complete\./u.test(text)
          ? true
          : undefined
      },
      30_000,
      'answering the first-turn question did not complete the turn',
    )
    const questionModelRequest = stub.requests.find(
      (request) =>
        request.headers['x-api-key'] === stub.key &&
        request.body.includes('C1 question test') &&
        !request.body.includes('tool_result'),
    )
    if (questionModelRequest === undefined)
      fail('the stub LLM never received the first question turn on loopback')
    if (!questionModelRequest.loopback)
      fail('the question first turn reached the stub from outside loopback')
    log('a question raised on the first turn of a fresh chat is shown and answered')

    // A restored nonblank session must bring group B back after the last old socket closes resets the lazy rows.
    const prompted = await evaluate2(`(async () => {
      const rpc = async (method, args) => {
        const response = await fetch('/api/' + method, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ type: 'client-request', rpcId: crypto.randomUUID(), method, payload: { args } }),
        })
        return response.json()
      }
      const chats = await (await fetch('/api/acryl-blends-frame/branches/chats', { credentials: 'same-origin' })).json()
      const open = Array.isArray(chats.open) ? chats.open : []
      const sessionId = open[0]
      if (typeof sessionId !== 'string') return { error: 'no open chat', chats }
      const prompt = await rpc('session/prompt', {
        request: {
          requestId: crypto.randomUUID(),
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: 'restored nonblank session test' }],
        },
      })
      return { sessionId, prompt }
    })()`)
    if (typeof prompted?.sessionId !== 'string')
      fail(`could not find an open session to make nonblank: ${JSON.stringify(prompted)}`)
    if (prompted.prompt?.result?.ok !== true)
      fail(`session/prompt did not accept the prompt: ${JSON.stringify(prompted)}`)
    await waitFor2(
      async () => {
        const real = await evaluate2(
          `fetch('/api/acryl-blends-frame/real-chats', { credentials: 'same-origin' }).then((response) => response.json())`,
        )
        return Array.isArray(real?.chats) &&
          real.chats.some((chat) => chat.id === prompted.sessionId)
          ? true
          : undefined
      },
      15_000,
      'the prompted session never became real (nonblank)',
    )
    await evaluate2('window.__lazyTestMarker = true')
    const nonblankReloadStart = session2.events().length
    await session2.send('Page.reload')
    await waitFor2(
      async () => (await evaluate2('window.__lazyTestMarker === undefined')) === true,
      20_000,
      'the nonblank-session reload did not replace the page',
    )
    await bootOn(session2)
    await waitFor2(
      async () =>
        (await evaluate2(`document.querySelector('.acrylBlendsSettingsFallback') !== null`)) ===
        true,
      15_000,
      'the reloaded nonblank page did not end with Settings back on the lazy fallback gear',
    )
    const viewerEnsure = await waitFor2(
      async () => {
        const rows = session2
          .events()
          .slice(nonblankReloadStart)
          .filter(
            (message) =>
              message.method === 'Network.requestWillBeSent' &&
              String(message.params?.request?.url ?? '').endsWith('/api/acryl-frame/client-rows'),
          )
        return rows.find((message) => {
          const body = String(message.params?.request?.postData ?? '')
          return viewerRows.some(([id]) => body.includes(id))
        })
      },
      15_000,
      'the restored nonblank page did not ensure group B after the old socket closed',
    )
    if (viewerEnsure === undefined) fail('group B was not ensured on the restored nonblank page')
    const nonblankGearClicked = await evaluate2(`(() => {
      const gear = document.querySelector('.acrylBlendsSettings button[aria-label="Settings"]')
      gear?.click()
      return gear !== null
    })()`)
    if (nonblankGearClicked !== true) fail('the restored nonblank page has no Settings gear')
    await waitFor2(
      async () =>
        (await evaluate2(
          `[...document.querySelectorAll('[role=dialog]')].some((dialog) => dialog.querySelector('nav') !== null)`,
        )) === true,
      20_000,
      'Settings did not open on the restored nonblank page',
    )
    await waitFor2(
      async () =>
        (await evaluate2(`(() => {
          const button = [...document.querySelectorAll('[role=dialog] button')]
            .find((candidate) => ['Edit shortcuts', '编辑快捷键'].includes((candidate.getAttribute('aria-label') ?? '').trim()))
          button?.click()
          return button !== undefined
        })()`)) === true,
      10_000,
      'the restored nonblank page Settings has no Shortcuts row',
    )
    const nonblankShortcuts = await waitFor2(
      async () => {
        const text = await evaluate2('document.body?.innerText ?? ""')
        return /Find a file/u.test(text) && /Keyboard shortcuts|快捷键/u.test(text)
          ? text
          : undefined
      },
      10_000,
      'the Shortcuts reference did not render on the restored nonblank page',
    )
    if (!/Open locally|在本地打开/u.test(nonblankShortcuts))
      fail('group B is not active on the page restored with a nonblank session')
    log(
      'a page restored with a nonblank session ends with group B active after the old socket closes',
    )
    if (!stub.requests.every((request) => request.loopback))
      fail('the stub LLM received a request from outside loopback')
    if (
      !stub.requests.every((request) => String(request.headers.host ?? '').startsWith('127.0.0.1:'))
    )
      fail('a stub LLM request did not address the loopback stub host')
    const keyRequests = stub.requests.filter((request) => request.headers['x-api-key'] === stub.key)
    if (keyRequests.length === 0) fail('the stub LLM never received the dummy key over loopback')
    if (!keyRequests.every((request) => request.loopback))
      fail('the dummy key was sent outside loopback')
    if (hostOutput.includes(stub.key)) fail('the dummy key appeared in host output')
    if (
      (await evaluate2(
        `document.documentElement.outerHTML.includes(${JSON.stringify(stub.key)}) || (document.body?.innerText ?? '').includes(${JSON.stringify(stub.key)})`,
      )) === true
    )
      fail('the dummy key appeared in the page')
    log('the dummy key reached only the loopback stub and never appeared in page or host output')
  } finally {
    session2?.close()
    session?.close()
    if (chrome !== undefined) await stopChrome(chrome.child)
    if (host.exitCode === null) {
      host.kill('SIGTERM')
      await Promise.race([
        new Promise((done) => host.once('exit', done)),
        sleep(5_000).then(() => {
          host.kill('SIGKILL')
        }),
      ])
    }
    rmSync(chromeProfile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
  log('OK')
} finally {
  await stub?.close()
  if (keep) console.error(`verify-ide-host: kept ${scratch}`)
  else rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}
