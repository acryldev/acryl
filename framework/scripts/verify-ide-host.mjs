#!/usr/bin/env node
// The composition gate for the host inversion (docs/plans/ide-host-inversion.md): the blank template is scaffolded through the built CLI with the
// frame packages as `file:` specs, installed, and its generated launcher runs in --check mode. It must report every row active, none pending,
// no DSH web row mounted, and a provider removed/restored and two reloads clean. The browser acceptance ((a)-(h), the PTY, the chat mock, the
// door) is the template gate; this one is the composition.
//
//   node --import ./scripts/workspace-source.mjs scripts/verify-ide-host.mjs [--keep]
import './lib/scratch-home.mjs'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { devtools, startChrome, stopChrome } from './lib/door-probe.mjs'
import { frameSpecsEnv } from './lib/ide-specs.mjs'
import { pinUnpublishedPackages } from './lib/local-packages.mjs'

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
  const hostEnv = { ...process.env, ACRYLBLENDS_HOME: home, ACRYLBLENDS_PORT: '0' }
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
    ]
    const settingsRows = lazyRows.slice(0, 4)
    const viewerRows = lazyRows.slice(4)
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
          expression: `({ text: document.body?.innerText ?? '', right: document.querySelector('.acrylBlendsRight') !== null })`,
          returnByValue: true,
        })
        pageText = answer.result?.result?.value?.text ?? ''
        const right = answer.result?.result?.value?.right === true
        if (/Failed to load plugins|web boot:|did not activate|pending \(waiting/iu.test(pageText))
          fail(`the client boot failed in the browser:\n${pageText.slice(0, 2500)}`)
        if (right && pageText.includes('DeepSeek')) {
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
    if (rowRequestsSince(lazyRows).length > 0)
      fail(
        `a lazy client row was requested on first paint: ${JSON.stringify(rowRequestsSince(lazyRows))}`,
      )
    log(
      'the client page boots in headless Chrome with no required client entry pending and excludes the 8 lazy rows',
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
    const invalidId = await evaluate(`fetch('/api/acryl-frame/client-rows', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids: ['ui-chat'] }),
    }).then(async (response) => ({ status: response.status, text: await response.text() }))`)
    if (invalidId?.status !== 400)
      fail(`the ensure route accepted an id outside the lazy set: ${JSON.stringify(invalidId)}`)
    if (rowRequestsSince(lazyRows).length > 0)
      fail('an unauthenticated or non-lazy ensure request enabled a lazy client row')
    log('the ensure route refuses unauthenticated (401) and non-lazy ids (400) and enables nothing')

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
    log('a single-page reload ends with all 8 lazy rows excluded')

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
    log('after page 1 closes, reloading page 2 resets the lazy rows: all 8 are excluded')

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
  if (keep) console.error(`verify-ide-host: kept ${scratch}`)
  else rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}
