/**
 * ACRYL's Welcome window: DeepSeek's page, extended.
 *
 * Forked from deepseek-harness/apps/desktop/src/client/WelcomePage.tsx (sha256 in ./UPSTREAM.json; the build fails when the pinned file changes, so the
 * fork is reviewed against the new one). DeepSeek's pages are kept as they are: the API key form and the DeepSeek account sign-in. What ACRYL adds is the
 * choice in front of them: Claude, ChatGPT (Codex), DeepSeek or another provider; for each, an account (OAuth) or an API key; or "Set up later".
 * Claude, Codex and the other providers sign in through the Host's authorization flows (plugins/acryl-sign-in) over the preload's `acrylCall`.
 */
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Toast } from '@deepseek-ai/dsh-client-ui-primitives/src/Toast.tsx'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives/src/StateDot.tsx'
import type { AccountView } from '@deepseek-ai/dsh-deepseek-account/types'
import {
  COVERED_BY_DEEPSEEK, FEATURED, parseAttempt, parseProviders, suffixOf,
  type AcrylWelcomeApi, type Attempt, type FlowProvider,
} from './api.ts'
import { copy } from './copy.ts'

type Page = 'entry' | 'more' | 'methods' | 'key' | 'account' | 'flow'
/** Who is being connected: DeepSeek (its own account and key pages) or a provider of the Host's authorization flows. */
type Provider = { readonly kind: 'deepseek' } | ({ readonly kind: 'flow' } & FlowProvider)

const POLL_MS = 700

function Choice({ title, subtitle, badge, onClick }: { title: string; subtitle?: string; badge?: string; onClick: () => void }) {
  return <button type="button" className="choice" onClick={onClick}>
    <span className="choice-text"><span className="choice-title">{title}</span>{subtitle !== undefined && <span className="choice-subtitle">{subtitle}</span>}</span>
    {badge !== undefined && <span className="choice-badge">{badge}</span>}
    <span className="choice-chevron" aria-hidden="true">›</span>
  </button>
}

/**
 * Render the standalone welcome flow using shell-owned operations and localized copy.
 * Clearing the account attempt returns the sign-in status page to the initial choices.
 * @param props.api - isolated preload API; no account credentials reach the renderer.
 * @returns welcome pages with fixed bottom actions.
 */
export function Welcome({ api }: { api: AcrylWelcomeApi }) {
  const { messages: m } = api
  const [expiryNotice, setExpiryNotice] = useState(false)
  const [page, setPage] = useState<Page>('entry')
  const pageRef = useRef<Page>('entry')
  const [attempt, setAttempt] = useState<AccountView['attempt']>(null)
  const attemptRef = useRef<AccountView['attempt']>(null)
  const [starting, setStarting] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState<{ status: 'idle' | 'busy' | 'copied' | 'failed' }>({ status: 'idle' })
  const copyState = copyFeedback.status
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const mounted = useRef(true)
  const revision = useRef(0)
  const input = useRef<HTMLInputElement>(null)

  // ACRYL: which provider is being connected, the providers the Host offers, and the running sign-in of a harness flow.
  const [provider, setProvider] = useState<Provider>({ kind: 'deepseek' })
  const [providers, setProviders] = useState<readonly FlowProvider[] | undefined>(undefined)
  const [flowStarting, setFlowStarting] = useState(false)
  const [flow, setFlow] = useState<Attempt | null>(null)
  const [flowError, setFlowError] = useState('')
  const [flowDraft, setFlowDraft] = useState('')
  const [flowCopy, setFlowCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  const flowGeneration = useRef(0)
  const flowInput = useRef<HTMLInputElement>(null)
  const entering = useRef(false)
  /** The page the provider was chosen on, so "Back" returns there. */
  const origin = useRef<'entry' | 'more'>('entry')

  function navigate(next: Page) {
    pageRef.current = next
    setPage(next)
  }
  function showAccount(state: AccountView) {
    // Account events belong to DeepSeek's sign-in: they are ignored on every page ACRYL added and on the key page.
    if ((pageRef.current !== 'entry' && pageRef.current !== 'account') || (state.attempt === null && pageRef.current === 'entry')) return
    attemptRef.current = state.attempt
    setAttempt(state.attempt)
    setStarting(false)
    setCopyFeedback({ status: 'idle' })
    navigate(state.attempt === null || state.attempt.phase === 'cancelled' ? 'entry' : 'account')
  }

  useEffect(() => {
    mounted.current = true
    document.documentElement.lang = api.id
    document.title = m.welcomeTitle
    const takeNotice = (): void => {
      void api.takeNotice().then((notice) => {
        if (mounted.current && notice === 'session-expired') setExpiryNotice(true)
      }).catch((_closedChannel: unknown) => {
        // A closed Welcome IPC channel must not interrupt the sign-in page.
      })
    }
    takeNotice()
    const stop = api.onAccountState((state) => {
      revision.current++
      takeNotice()
      showAccount(state)
    })
    void api.acrylCall('providers').then((result) => {
      if (mounted.current && result.ok) setProviders(parseProviders(result.value))
    }).catch((_unavailable: unknown) => {
      // Without the providers the window still offers DeepSeek and "Set up later".
    })
    return () => { mounted.current = false; stop() }
  }, [api, m.welcomeTitle])

  useEffect(() => {
    if (page === 'key') input.current?.focus()
    else document.querySelector<HTMLElement>(`[data-page="${page}"] .choice`)?.focus()
  }, [page, providers])

  useEffect(() => {
    if (copyState !== 'copied' && copyState !== 'failed') return
    const timer = setTimeout(() => { setCopyFeedback({ status: 'idle' }) }, 2000)
    return () => { clearTimeout(timer) }
  }, [copyFeedback])

  useEffect(() => {
    if (flowCopy === 'idle') return
    const timer = setTimeout(() => { setFlowCopy('idle') }, 2000)
    return () => { clearTimeout(timer) }
  }, [flowCopy])

  // The Host holds the sign-in conversation; this window follows it while it runs.
  useEffect(() => {
    if (page !== 'flow' || flow?.phase !== 'running') return
    const id = flow.id
    const timer = setInterval(() => {
      void api.acrylCall('attempt').then((result) => {
        if (!mounted.current || !result.ok) return
        const next = parseAttempt(result.value)
        if (next?.id === id) setFlow(next)
      }).catch((_unavailable: unknown) => {
        // The next poll retries.
      })
    }, POLL_MS)
    return () => { clearInterval(timer) }
  }, [page, flow?.id, flow?.phase, api])

  // A new question starts with an empty field in front of it.
  useEffect(() => {
    setFlowDraft('')
    flowInput.current?.focus()
  }, [flow?.prompt?.id])

  // Signed in: open the workspace. A Host that keeps the credential makes the next launch skip this window.
  useEffect(() => {
    if (page !== 'flow' || flow?.phase !== 'authorized' || entering.current) return
    entering.current = true
    void api.skip().catch((_failed: unknown) => {
      entering.current = false
      if (mounted.current) setFlowError(copy.flowEnterFailed)
    })
  }, [page, flow?.phase, api])

  // Cancelled from here or from the Host: back to the choice of ways to sign in.
  useEffect(() => {
    if (page === 'flow' && flow?.phase === 'cancelled') navigate('methods')
  }, [page, flow?.phase])

  async function saveKey(event: FormEvent) {
    event.preventDefault()
    if (busyRef.current) return
    const value = draft.trim()
    if (!/^[\x21-\x7e]+$/.test(value) || /^[A-Z][A-Z0-9_]*=[^=]/.test(value)
      || ((value.startsWith('"') || value.startsWith("'") || value.charCodeAt(0) === 96) && value.at(-1) === value[0])) {
      setError(value === '' ? m.welcomeKeyBlank : m.welcomeKeyInvalid)
      input.current?.focus()
      return
    }
    busyRef.current = true
    setBusy(true)
    setError('')
    try {
      const result = await api.saveApiKey(value)
      if (!mounted.current) return
      if (result.ok) setDraft('')
      else setError(m.welcomeKeyFailed)
    } catch {
      if (mounted.current) setError(m.welcomeKeyFailed)
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(false)
    }
  }
  async function skip() {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      await api.skip()
      if (mounted.current) setDraft('')
    } catch {
      if (mounted.current) setError(m.welcomeContinueFailed)
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(false)
    }
  }
  async function start() {
    navigate('account')
    setStarting(true)
    setAttempt(null)
    attemptRef.current = null
    const current = ++revision.current
    try {
      const state = await api.startSignIn()
      if (mounted.current && revision.current === current) showAccount(state)
    } catch {
      if (mounted.current && revision.current === current) setStarting(false)
    }
  }
  async function cancel() {
    if (cancelling || attemptRef.current === null) return
    setCancelling(true)
    const current = ++revision.current
    try {
      const state = await api.cancelSignIn(attemptRef.current.id)
      if (mounted.current && revision.current === current) showAccount(state)
    } catch {
      // The current attempt remains visible so cancellation can be retried.
    } finally {
      if (mounted.current) setCancelling(false)
    }
  }
  async function copyLink() {
    const current = attemptRef.current
    if (current?.phase !== 'waiting-browser' || (copyState === 'busy' || copyState === 'copied')) return
    setCopyFeedback({ status: 'busy' })
    try {
      await api.copySignInLink(current.id)
      if (mounted.current && attemptRef.current === current) setCopyFeedback({ status: 'copied' })
    } catch {
      if (mounted.current && attemptRef.current === current) setCopyFeedback({ status: 'failed' })
    }
  }

  // ACRYL: the choice of provider and way to sign in.
  function choose(next: Provider, from: 'entry' | 'more') {
    origin.current = from
    setProvider(next)
    // A provider with one way to sign in has nothing to choose.
    if (next.kind === 'flow' && next.methods.length === 1 && next.methods[0] !== undefined) void beginFlow(next, next.methods[0].id)
    else navigate('methods')
  }
  async function beginFlow(chosen: Provider & { kind: 'flow' }, method: string) {
    navigate('flow')
    entering.current = false
    setFlowStarting(true)
    setFlow(null)
    setFlowError('')
    const generation = ++flowGeneration.current
    try {
      const result = await api.acrylCall('begin', { key: chosen.key, method })
      if (!mounted.current || flowGeneration.current !== generation) return
      if (!result.ok) setFlowError(result.error)
      else setFlow(parseAttempt(result.value))
    } catch {
      if (mounted.current && flowGeneration.current === generation) setFlowError(copy.flowUnavailable)
    } finally {
      if (mounted.current && flowGeneration.current === generation) setFlowStarting(false)
    }
  }
  async function answer(value: string) {
    if (flow?.prompt === undefined || busyRef.current) return
    busyRef.current = true
    try {
      const result = await api.acrylCall('answer', { attemptId: flow.id, promptId: flow.prompt.id, value })
      if (!mounted.current) return
      if (result.ok) setFlow(parseAttempt(result.value))
      else setFlowError(result.error)
    } catch {
      if (mounted.current) setFlowError(copy.flowUnavailable)
    } finally {
      busyRef.current = false
    }
  }
  async function leaveFlow() {
    flowGeneration.current++
    const running = flow
    setFlow(null)
    setFlowStarting(false)
    setFlowError('')
    navigate(provider.kind === 'flow' && provider.methods.length > 1 ? 'methods' : origin.current)
    if (running?.phase === 'running') await api.acrylCall('cancel', { attemptId: running.id }).catch((_unavailable: unknown) => undefined)
  }
  function retryFlow() {
    if (provider.kind !== 'flow') return
    void beginFlow(provider, flow?.method ?? provider.methods[0]?.id ?? '')
  }
  async function copyFlowLink() {
    try {
      const result = await api.acrylCall('copyLink')
      if (mounted.current) setFlowCopy(result.ok ? 'copied' : 'failed')
    } catch {
      if (mounted.current) setFlowCopy('failed')
    }
  }

  const phase = starting ? 'initializing' : attempt?.phase ?? 'failed'
  const waiting = phase === 'waiting-browser'
  const failed = phase === 'expired' || phase === 'failed'
  const title = phase === 'initializing' ? m.welcomeAuthStarting
    : waiting ? m.welcomeAuthWaiting : phase === 'expired' ? m.welcomeAuthExpired
      : phase === 'failed' ? m.welcomeAuthFailed : m.welcomeAuthExchanging
  const heading = page === 'entry' ? 'welcome-heading' : page === 'key' ? 'key-title' : page === 'account' ? 'auth-status'
    : page === 'flow' ? 'flow-title' : 'choice-title'

  const featured = FEATURED.flatMap(item => {
    const found = providers?.find(candidate => suffixOf(candidate.key) === item.suffix)
    return found === undefined ? [] : [{ ...item, provider: found }]
  })
  const featuredKeys = new Set(featured.map(item => item.provider.key))
  const others = (providers ?? []).filter(candidate => !featuredKeys.has(candidate.key) && !COVERED_BY_DEEPSEEK.has(candidate.key))
  const providerName = provider.kind === 'deepseek' ? copy.deepseekTitle
    : FEATURED.find(item => item.suffix === suffixOf(provider.key))?.title ?? provider.label

  // What the running sign-in of a harness flow shows: the browser step (with a pasted-code fallback, when the flow offers one), a question, the end.
  const prompt = flow?.phase === 'running' ? flow.prompt : undefined
  const notice = [...flow?.notices ?? []].reverse().find(item => item.url !== undefined || item.message !== '') ?? undefined
  const browser = flow?.phase === 'running' && notice?.url !== undefined && (prompt === undefined || prompt.kind === 'text')
  const flowFailed = flow?.phase === 'failed' || (!flowStarting && flow === null && flowError !== '')
  const flowTitle = flowStarting ? copy.flowStarting : flowFailed ? copy.flowFailedTitle
    : flow?.phase === 'authorized' ? copy.flowDone
      : browser ? copy.flowBrowserTitle : prompt !== undefined ? prompt.message.replace(/:\s*$/u, '') : copy.flowWorking
  const flowDescription = flowFailed ? flow?.error ?? flowError
    : browser ? (prompt?.message ?? copy.flowBrowserDescription)
      : prompt === undefined && flow?.phase === 'running' ? notice?.message ?? '' : ''

  return <>
    {expiryNotice && <Toast text={m.welcomeSessionExpired} onDone={() => { setExpiryNotice(false) }} />}
    <div className="titlebar" aria-hidden="true" />
    <main className="welcome" aria-labelledby={heading}>
      <img className="brand" src="assets/welcome-brand.svg" alt={m.welcomeBrand} width="472" height="40" />
      <section className="panel" data-page="entry" hidden={page !== 'entry'}>
        <div id="tagline" className="tagline">
          <h1 id="welcome-heading"><span>{m.welcomeTaglineBefore}</span><em>{m.welcomeTaglineBrand}</em><span>{m.welcomeTaglineAfter}</span></h1>
          <p id="welcome-description">{m.welcomeDescription}</p>
        </div>
        <p className="choice-caption">{copy.chooseDescription}</p>
        <div className="choices">
          {featured.map(item => <Choice key={item.provider.key} title={item.title} subtitle={item.subtitle}
            {...item.provider.configured ? { badge: copy.signedInBadge } : {}} onClick={() => { choose({ kind: 'flow', ...item.provider }, 'entry') }} />)}
          <Choice title={copy.deepseekTitle} subtitle={copy.deepseekSubtitle} onClick={() => { choose({ kind: 'deepseek' }, 'entry') }} />
          {others.length > 0 && <button type="button" className="text-link" onClick={() => { navigate('more') }}>{copy.moreProviders}</button>}
        </div>
      </section>
      <section className="panel" data-page="more" hidden={page !== 'more'}>
        <header className="key-heading"><h1 id="choice-title">{copy.moreTitle}</h1><p>{copy.moreDescription}</p></header>
        <div className="choices scroll">
          {others.map(item => <Choice key={item.key} title={item.label} {...item.configured ? { badge: copy.signedInBadge } : {}}
            onClick={() => { choose({ kind: 'flow', ...item }, 'more') }} />)}
        </div>
      </section>
      <section className="panel" data-page="methods" hidden={page !== 'methods'}>
        <header className="key-heading"><h1 id="choice-title">{copy.methodsTitle(providerName)}</h1><p>{copy.methodsDescription}</p></header>
        <div className="choices">
          {provider.kind === 'deepseek'
            ? <>
              <Choice title={copy.deepseekAccount} onClick={() => { void start() }} />
              <Choice title={copy.deepseekKey} onClick={() => { navigate('key') }} />
            </>
            : provider.methods.map(item => <Choice key={item.id} title={item.label} onClick={() => { void beginFlow(provider, item.id) }} />)}
        </div>
      </section>
      <form id="key-form" className="key-form" hidden={page !== 'key'} noValidate onSubmit={(event) => { void saveKey(event) }} aria-busy={busy}>
        <header className="key-heading"><h1 id="key-title">{copy.deepseekKeyTitle}</h1><p id="key-description">{copy.deepseekKeyDescription}</p></header>
        <div className="key-field">
          <label className="visually-hidden" htmlFor="key-input">{m.welcomeKeyPlaceholder}</label>
          <input ref={input} id="key-input" type="password" autoComplete="new-password" autoCapitalize="off" spellCheck={false} required
            aria-describedby="key-description key-error" aria-invalid={error !== ''} placeholder={m.welcomeKeyPlaceholder}
            value={draft} disabled={busy} onChange={(event) => { setDraft(event.target.value); setError('') }} />
          <p id="key-error" className="key-error" role="alert" hidden={error === ''}>{error}</p>
        </div>
      </form>
      <section id="auth-page" className={`key-heading ${waiting ? 'auth-waiting' : phase === 'expired' ? 'auth-expired' : ''}`}
        hidden={page !== 'account'} aria-live="polite">
        <h1 id="auth-status">{title}</h1>
        <p id="auth-description" hidden={!waiting && phase !== 'expired'}>{waiting ? m.welcomeAuthWaitingDescription : m.welcomeAuthExpiredDescription}</p>
        <button id="auth-copy" className="copy-link" type="button" hidden={!waiting} disabled={!waiting || (copyState === 'busy' || copyState === 'copied')} onClick={() => { void copyLink() }}>
          {copyState === 'copied' ? m.welcomeAuthCopied : copyState === 'failed' ? m.welcomeAuthCopyFailed : m.welcomeAuthCopyLink}
        </button>
      </section>
      <section className={`key-heading flow ${browser ? 'auth-waiting' : ''}`}
        data-page="flow" hidden={page !== 'flow'} aria-live="polite">
        <h1 id="flow-title">{flowTitle}</h1>
        {flowDescription !== '' && <p className="flow-description">{flowDescription}</p>}
        {browser && notice?.code !== undefined && <p className="flow-code"><span>{copy.flowCode}</span><strong>{notice.code}</strong></p>}
        {browser && <button type="button" className="copy-link" disabled={flowCopy === 'copied'} onClick={() => { void copyFlowLink() }}>
          {flowCopy === 'copied' ? copy.flowCopied : flowCopy === 'failed' ? copy.flowCopyFailed : copy.flowCopyLink}
        </button>}
        {prompt !== undefined && prompt.kind !== 'select' && <form className="key-field flow-field" noValidate onSubmit={(event) => { event.preventDefault(); if (flowDraft.trim() !== '') void answer(flowDraft.trim()) }}>
          <label className="visually-hidden" htmlFor="flow-input">{prompt.message}</label>
          <input ref={flowInput} id="flow-input" type={prompt.kind === 'secret' ? 'password' : 'text'} autoComplete="off" autoCapitalize="off" spellCheck={false}
            placeholder={prompt.placeholder ?? (prompt.kind === 'secret' ? copy.flowSecretPlaceholder : copy.flowTextPlaceholder)}
            value={flowDraft} onChange={(event) => { setFlowDraft(event.target.value) }} />
          <button className="visually-hidden" type="submit" tabIndex={-1}>{copy.flowContinue}</button>
        </form>}
        {prompt?.kind === 'select' && <div className="choices flow-options">
          {(prompt.options ?? []).map(option => <Choice key={option.id} title={option.label} {...option.description === undefined ? {} : { subtitle: option.description }}
            onClick={() => { void answer(option.id) }} />)}
        </div>}
        {flowError !== '' && !flowFailed && <p className="key-error flow-error" role="alert">{flowError}</p>}
      </section>
      <div id="auth-actions" className="actions" hidden={page !== 'account'}>
        <button id="auth-loading" className="primary" type="button" hidden={failed} disabled aria-label={m.welcomeAuthExchanging}>
          <StateDot state="ongoing" size={16} className="welcome-loading" />
        </button>
        <button id="auth-retry" className="primary" type="button" hidden={!failed} onClick={() => { void start() }}>{m.welcomeAuthRetry}</button>
        <button id="auth-api-key" className="secondary" type="button" hidden={!failed} onClick={() => { setProvider({ kind: 'deepseek' }); navigate('key') }}>{m.welcomeApiKey}</button>
        <button id="auth-cancel" className="secondary" type="button" hidden={failed}
          disabled={cancelling || phase === 'committing' || phase === 'succeeded' || (phase === 'initializing' && !attempt?.id)}
          onClick={() => { void cancel() }}>{m.welcomeAuthCancel}</button>
      </div>
      <div id="flow-actions" className="actions" hidden={page !== 'flow'}>
        <button className="primary" type="button" hidden={prompt === undefined || prompt.kind === 'select'} disabled={flowDraft.trim() === ''}
          onClick={() => { if (flowDraft.trim() !== '') void answer(flowDraft.trim()) }}>{copy.flowContinue}</button>
        <button className="primary" type="button" hidden={!flowFailed} onClick={retryFlow}>{copy.flowRetry}</button>
        <button className="secondary" type="button" disabled={flow?.phase === 'authorized'} onClick={() => { void leaveFlow() }}>{flowFailed ? copy.back : copy.flowCancel}</button>
      </div>
      <div id="entry-actions" className="actions" hidden={page !== 'entry' && page !== 'more' && page !== 'methods'}>
        <button id="skip-entry" className="secondary" type="button" disabled={busy} onClick={() => { void skip() }}>{copy.setUpLater}</button>
        <button className="back" type="button" hidden={page === 'entry'} disabled={busy} onClick={() => { navigate(page === 'methods' ? origin.current : 'entry') }}>{copy.back}</button>
      </div>
      <div id="key-actions" className="actions" hidden={page !== 'key'}>
        <button id="save-key" className="primary" type="submit" form="key-form" disabled={busy || draft.trim() === ''}>{m.welcomeKeySave}</button>
        <button id="skip-key" className="secondary" type="button" disabled={busy} onClick={() => { void skip() }}>{m.welcomeKeyLater}</button>
        <button id="back-to-login" className="back" type="button" disabled={busy} onClick={() => {
          if (busyRef.current) return
          setDraft(''); setError(''); navigate('methods')
        }}>{copy.back}</button>
      </div>
    </main>
  </>
}
