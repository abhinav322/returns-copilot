import { useEffect, useRef, useState } from 'react'
import { SCENARIOS, countSteps, revealResult, runDemoScenario, reviewDemo } from './demo.js'
import './App.css'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
const DEMO_BUILD = import.meta.env.MODE === 'demo'
const REPO = 'https://github.com/abhinav322/returns-copilot'
const initialDemo = DEMO_BUILD || new URLSearchParams(window.location.search).get('mode') === 'demo'
const INITIAL_SCENARIO = SCENARIOS[0]
const STEP_MS = 800
const ALL_STEPS = 99

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function firstStep() {
  return prefersReducedMotion() ? ALL_STEPS : 0
}

function formatLabel(value) {
  return String(value ?? '—').replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function displayValue(value) {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function errorMessage(error) {
  return error instanceof Error ? error.message : 'Something went wrong.'
}

async function readResponse(response) {
  let body
  try { body = await response.json() } catch { body = null }
  if (!response.ok) {
    const detail = body?.detail
    const message = typeof detail === 'string' ? detail : Array.isArray(detail) ? detail.map((item) => item.msg).join('; ') : 'The support request failed.'
    throw new Error(message)
  }
  if (!body) throw new Error('The backend returned an empty response.')
  return body
}

function Status({ status }) {
  const label = {
    pending_review: 'Review required',
    completed: 'Completed',
    rejected: 'Rejected',
    running: 'Running',
  }[status] || 'Ready'
  return <span className={'status-pill ' + (status || 'ready')}><span className="status-point" />{label}</span>
}

function FactList({ entries }) {
  return <dl className="fact-list">{Object.entries(entries || {}).map(([key, value]) => (
    <div className="fact" key={key}><dt>{formatLabel(key)}</dt><dd>{displayValue(value)}</dd></div>
  ))}</dl>
}

function Trace({ result, loading, step }) {
  const steps = !result ? [] : result.intent === 'RETURN' ? [
    ['Intent routing', 'RETURN', 'done'],
    ['Order & business rules', result.decision ? result.decision.reason : 'No decision returned', result.decision ? 'done' : 'neutral'],
    ['Policy retrieval', result.sources?.length ? result.sources.length + ' source(s) returned' : 'No policy sources returned', 'done'],
    ['Draft response', result.answer || result.draft_answer || result.status === 'rejected' ? 'Response processed' : 'No response returned', 'done'],
    ['Fact validation', result.validation_issues?.length ? result.validation_issues.length + ' warning(s)' : 'No returned warnings', result.validation_issues?.length ? 'warning' : 'done'],
    ['Human review', result.status === 'pending_review' ? 'Waiting for reviewer' : result.human_approved === false ? 'Rejected by reviewer' : result.human_approved === true ? 'Approved by reviewer' : 'Not required on returned path', result.status === 'pending_review' ? 'warning' : result.human_approved === false ? 'warning' : result.human_approved === true ? 'done' : 'neutral'],
  ] : result.intent === 'WISMO' ? [
    ['Intent routing', 'WISMO · Shipment tracking', 'done'],
    ['Courier service', result.shipment ? 'Shipment details returned' : result.courier_status || 'No shipment returned', result.shipment ? 'done' : 'warning'],
    ['Customer update', result.answer ? 'Response returned' : 'No response returned', 'done'],
  ] : [
    ['Intent routing', 'UNKNOWN · Outside supported scope', 'done'],
    ['Controlled fallback', 'Unsupported request handled', 'done'],
  ]
  return <div className="trace-panel">
    <div className="section-head compact"><h3>Workflow trace</h3><span className="muted small">{result?.demo ? 'Illustrative path' : 'Response-derived'}</span></div>
    {loading ? <div className="trace-wait"><span className="spinner" />Awaiting workflow response</div> :
      !result ? <p className="muted small">Run a request to inspect the returned workflow path.</p> :
        <ol className="trace-list">{steps.map(([label, finalDetail, finalState], index) => {
          const state = index < step ? finalState : index === step ? 'active' : 'pending'
          const detail = index < step ? finalDetail : index === step ? 'Working…' : 'Waiting'
          return <li className={'trace-step ' + state} key={label}>
            <span className="trace-node" aria-hidden="true">{state === 'done' ? '✓' : state === 'warning' ? '!' : index + 1}</span>
            <div><strong>{label}</strong><span>{detail}</span></div>
          </li>
        })}</ol>}
    {result && !result.demo && <p className="trace-note">Path inferred from API response fields, not streamed node timings.</p>}
  </div>
}

function Inspector({ result: fullResult, loading, requestId, reviewRequestId, step }) {
  const result = revealResult(fullResult, step)
  return <aside className="panel inspector" aria-label="Workflow and evidence inspector">
    <div className="panel-title"><div><h2>Decision inspector</h2><p>Rules, evidence and execution status</p></div></div>
    <Trace result={fullResult} loading={loading} step={step} />
    {result?.decision && <section className="inspector-section">
      <div className="section-head compact"><h3>Order decision</h3><span className={'mini-tag ' + (result.decision.eligible ? 'positive' : 'negative')}>{result.decision.eligible ? 'Eligible' : 'Not eligible'}</span></div>
      {typeof result.decision.days_since_delivery === 'number' && <div className="window-indicator">
        <div className="window-heading"><strong>{result.decision.days_since_delivery} days</strong><span>30-day rule</span></div>
        <div className="window-track"><span style={{ width: Math.max(0, Math.min(100, result.decision.days_since_delivery / 30 * 100)) + '%' }} className={result.decision.days_since_delivery > 30 ? 'over' : ''} /></div>
      </div>}
      <FactList entries={result.decision} />
    </section>}
    {result?.shipment && <section className="inspector-section"><div className="section-head compact"><h3>Shipment details</h3><span className="mini-tag positive">{formatLabel(result.shipment.status)}</span></div><FactList entries={result.shipment} /></section>}
    {result?.courier_status && <section className="inspector-section"><h3>Courier service</h3><FactList entries={{ status: result.courier_status, ...(result.courier_error ? { error: result.courier_error } : {}) }} /></section>}
    {result?.intent === 'RETURN' && (result.status !== 'running' || result.sources.length > 0) && <section className="inspector-section">
      <div className="section-head compact"><h3>Policy evidence</h3><span className="count">{result.sources?.length || 0}</span></div>
      {!result.sources?.length && result.status !== 'running' && <p className="muted small">No policy source was returned.</p>}
      {result.sources?.map((source, index) => <article className="source-card" key={source.source + source.heading + index}>
        <div className="source-top"><span className="source-index">{source.number || index + 1}</span><strong>{source.heading}</strong></div>
        <p className="source-path">{source.source}{source.region ? ' · ' + source.region : ''}</p>
        {source.excerpt && <p className="source-excerpt">{source.excerpt}</p>}
        {typeof source.score === 'number' && <div className="retrieval-score"><span>Retrieval score</span><strong>{source.score.toFixed(4)}</strong></div>}
      </article>)}
      {result.sources?.length > 0 && <p className="trace-note">{result.demo ? 'Included sample policy excerpts; no live retrieval.' : 'Retrieval scores measure relevance, not answer certainty.'}</p>}
    </section>}
    {result && <details className="inspector-section trace-identifiers">
      <summary>{result.demo ? 'Demo identifiers' : 'Request identifiers'}</summary>
      <FactList entries={{ thread_id: result.thread_id, ...(requestId ? { initial_request_id: requestId } : {}), ...(reviewRequestId ? { review_request_id: reviewRequestId } : {}) }} />
    </details>}
  </aside>
}

function Evaluation() {
  const metrics = [
    { value: '21/21', label: 'Intent cases', detail: 'Curated RETURN, WISMO and unsupported cases', width: 100 },
    { value: '90.91%', label: 'Semantic retrieval top-1', detail: 'Included policy retrieval evaluation set', width: 90.91 },
    { value: '100%', label: 'Semantic retrieval hit@3', detail: 'Relevant passage in the top three results', width: 100 },
    { value: '7/7', label: 'RAG answer cases', detail: 'Heuristic checks on curated cases', width: 100 },
  ]
  return <section className="evaluation-view" aria-label="Evaluation evidence">
    <div className="evaluation-intro"><h1>Evaluation evidence</h1><p>Documented results from the repository's included test and evaluation sets. These are not live production metrics or general accuracy claims.</p></div>
    <div className="metric-grid">{metrics.map((metric) => <article className="panel metric-card" key={metric.label}>
      <span className="metric-label">{metric.label}</span><strong>{metric.value}</strong>
      <div className="metric-track"><span style={{ width: metric.width + '%' }} /></div>
      <p>{metric.detail}</p>
    </article>)}</div>
    <div className="eval-detail-grid">
      <article className="panel eval-detail"><h2>Answer evaluation</h2><div className="eval-split"><div><strong>4/4</strong><span>Grounded cases</span></div><div><strong>3/3</strong><span>Abstention cases</span></div></div><p>The evaluator is heuristic, not a complete semantic entailment evaluation.</p></article>
      <article className="panel eval-detail"><h2>Safety & reliability</h2><ul><li>Deterministic order decisions before answer generation</li><li>Rule-based validation and human review</li><li>Persistent workflow checkpoints and courier fallback</li><li>Automated backend regression tests and CI</li></ul></article>
    </div>
    <a className="text-link" href={REPO + '/tree/main/eval'} target="_blank" rel="noreferrer">Inspect evaluation scripts and datasets ↗</a>
  </section>
}

export default function App() {
  const [mode, setMode] = useState(initialDemo ? 'demo' : 'live')
  const [view, setView] = useState('workspace')
  const [scenarioId, setScenarioId] = useState(INITIAL_SCENARIO.id)
  const [orderNumber, setOrderNumber] = useState(initialDemo ? INITIAL_SCENARIO.order : '')
  const [question, setQuestion] = useState(initialDemo ? INITIAL_SCENARIO.question : '')
  const [backendStatus, setBackendStatus] = useState('checking')
  const [healthAttempt, setHealthAttempt] = useState(0)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(() => initialDemo ? runDemoScenario(INITIAL_SCENARIO.id) : null)
  const [error, setError] = useState('')
  const [requestId, setRequestId] = useState('')
  const [reviewDraft, setReviewDraft] = useState(() => initialDemo ? runDemoScenario(INITIAL_SCENARIO.id).draft_answer : '')
  const [reviewLoading, setReviewLoading] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [reviewRequestId, setReviewRequestId] = useState('')
  const [submittedQuestion, setSubmittedQuestion] = useState(initialDemo ? INITIAL_SCENARIO.question : '')
  const [submittedOrder, setSubmittedOrder] = useState(initialDemo ? INITIAL_SCENARIO.order : '')
  const [step, setStep] = useState(() => initialDemo ? firstStep() : ALL_STEPS)
  const responseRef = useRef(null)
  const isDemo = mode === 'demo'
  const totalSteps = countSteps(result)
  const playing = isDemo && Boolean(result) && step < totalSteps
  const shown = revealResult(result, step)
  const busy = loading || reviewLoading

  useEffect(() => {
    if (mode !== 'live') return
    const controller = new AbortController()
    async function checkBackend() {
      try {
        const response = await fetch(API_BASE_URL + '/health', { signal: controller.signal })
        if (!response.ok) throw new Error('Backend health check failed')
        if (!controller.signal.aborted) setBackendStatus('online')
      } catch (err) {
        if (!controller.signal.aborted && err.name !== 'AbortError') setBackendStatus('offline')
      }
    }
    checkBackend()
    return () => controller.abort()
  }, [mode, healthAttempt])

  // Advance the browser demo one workflow step at a time.
  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => setStep((current) => current + 1), STEP_MS)
    return () => window.clearTimeout(timer)
  }, [playing, step])

  function clearRequest() {
    setResult(null)
    setError('')
    setRequestId('')
    setReviewDraft('')
    setReviewError('')
    setReviewRequestId('')
    setSubmittedQuestion('')
    setSubmittedOrder('')
    setStep(ALL_STEPS)
  }

  function playScenario(scenario) {
    const next = runDemoScenario(scenario.id)
    clearRequest()
    setSubmittedOrder(scenario.order)
    setSubmittedQuestion(scenario.question)
    setResult(next)
    setReviewDraft(next.draft_answer || '')
    setStep(firstStep())
    // On narrow screens the conversation sits below the scenario list.
    if (window.matchMedia('(max-width: 770px)').matches) {
      responseRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
    }
  }

  function selectScenario(scenario) {
    if (busy) return
    setScenarioId(scenario.id)
    setOrderNumber(scenario.order)
    setQuestion(scenario.question)
    if (isDemo) playScenario(scenario)
  }

  function changeMode(next) {
    if (busy || next === mode || (DEMO_BUILD && next === 'live')) return
    setMode(next)
    clearRequest()
    setScenarioId(INITIAL_SCENARIO.id)
    if (next === 'demo') {
      setOrderNumber(INITIAL_SCENARIO.order)
      setQuestion(INITIAL_SCENARIO.question)
      playScenario(INITIAL_SCENARIO)
    } else {
      setOrderNumber('')
      setQuestion('')
      setBackendStatus('checking')
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy || !orderNumber.trim() || question.trim().length < 3) return
    if (isDemo) {
      playScenario(SCENARIOS.find((item) => item.id === scenarioId))
      return
    }
    setLoading(true)
    clearRequest()
    setSubmittedOrder(orderNumber.trim())
    setSubmittedQuestion(question.trim())
    try {
      const response = await fetch(API_BASE_URL + '/assistant/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_number: orderNumber.trim(), question: question.trim() }),
      })
      setRequestId(response.headers.get('X-Request-ID') || '')
      const next = await readResponse(response)
      setResult(next)
      if (next.status === 'pending_review') setReviewDraft(next.draft_answer || '')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleReview(approved, useEditedAnswer) {
    if (busy || result?.status !== 'pending_review') return
    if (!result.thread_id) {
      setReviewError('The workflow thread ID is missing.')
      return
    }
    setReviewLoading(true)
    setReviewError('')
    setReviewRequestId('')
    try {
      let next
      if (isDemo) {
        next = reviewDemo(result, approved, useEditedAnswer ? reviewDraft.trim() : null)
      } else {
        const response = await fetch(API_BASE_URL + '/assistant/support/review', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ thread_id: result.thread_id, approved, edited_answer: useEditedAnswer ? reviewDraft.trim() : null }),
        })
        setReviewRequestId(response.headers.get('X-Request-ID') || '')
        next = await readResponse(response)
      }
      setResult(next)
      if (next.status !== 'pending_review') setReviewDraft('')
    } catch (err) {
      setReviewError(errorMessage(err))
    } finally {
      setReviewLoading(false)
    }
  }

  const responseText = shown?.status === 'rejected' ? shown.answer : shown?.answer || shown?.draft_answer
  const isDraft = shown?.status === 'pending_review' || (shown?.status === 'running' && Boolean(shown.draft_answer))
  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href={REPO} aria-label="Returns Copilot repository">
          <div className="brand-mark" aria-hidden="true"><span /><span /><span /></div>
          <div><strong>Returns<span> Copilot</span></strong><small>Customer support workspace</small></div>
        </a>
        <nav aria-label="Application navigation" className="top-nav">
          <button type="button" className={view === 'workspace' ? 'active' : ''} onClick={() => setView('workspace')} aria-current={view === 'workspace' ? 'page' : undefined}>Workspace</button>
          <button type="button" className={view === 'evaluation' ? 'active' : ''} onClick={() => setView('evaluation')} aria-current={view === 'evaluation' ? 'page' : undefined}>Evaluation</button>
        </nav>
        <div className="header-actions">
          {!DEMO_BUILD && <div className="mode-toggle" aria-label="Execution mode">
            <button type="button" disabled={busy} aria-pressed={isDemo} className={isDemo ? 'active' : ''} onClick={() => changeMode('demo')}>Demo</button>
            <button type="button" disabled={busy} aria-pressed={!isDemo} className={!isDemo ? 'active' : ''} onClick={() => changeMode('live')}>Local API</button>
          </div>}
          <span className={'connection ' + (isDemo ? 'online' : backendStatus)}><i />{isDemo ? 'Synthetic demo' : { checking: 'Checking API', online: 'API online', offline: 'API offline' }[backendStatus]}</span>
          {!isDemo && backendStatus === 'offline' && <button className="text-button" type="button" onClick={() => { setBackendStatus('checking'); setHealthAttempt((n) => n + 1) }}>Retry</button>}
        </div>
      </header>

      <main>
        {view === 'evaluation' ? <Evaluation /> : <>
          <div className="work-heading"><div><h1>Support console</h1><p>Rules decide. Evidence supports. A reviewer stays in control.</p></div><a href={REPO + '#readme'} className="text-link" target="_blank" rel="noreferrer">Project documentation ↗</a></div>
          {isDemo && <div className="demo-banner" role="note"><strong>Browser-only demonstration</strong><span>Fixed synthetic scenarios and sample policy evidence. No live model, database, courier or checkpoint calls.</span></div>}
          <div className="workspace">
            <aside className="panel requests" aria-label="Request and scenarios">
              <div className="panel-title"><div><h2>New request</h2><p>{isDemo ? 'Pick a scenario to play it' : 'Enter a customer question'}</p></div></div>
              <div className="scenario-list">
                {SCENARIOS.map((scenario) => <button type="button" key={scenario.id} disabled={busy} aria-pressed={scenario.id === scenarioId} className={'scenario-button ' + (scenarioId === scenario.id ? 'selected' : '')} onClick={() => selectScenario(scenario)}>
                  <span className={'scenario-marker ' + scenario.tone} aria-hidden="true" />
                  <span className="scenario-text"><strong>{scenario.title}</strong><small>{scenario.description}</small></span>
                  <span className="scenario-chevron" aria-hidden="true">›</span>
                </button>)}
              </div>
              <form className="support-form" onSubmit={handleSubmit}>
                <div className="form-group"><label htmlFor="order-number">Order number</label><input id="order-number" value={orderNumber} readOnly={isDemo} disabled={busy} placeholder="e.g. ORD-1001" onChange={(e) => setOrderNumber(e.target.value)} /></div>
                <div className="form-group"><label htmlFor="question">Customer question</label><textarea id="question" rows={4} value={question} readOnly={isDemo} disabled={busy} placeholder="Can I return this item?" onChange={(e) => setQuestion(e.target.value)} /></div>
                <button type="submit" className="primary-button run-button" disabled={busy || !orderNumber.trim() || question.trim().length < 3}>{loading ? 'Running…' : isDemo ? 'Replay scenario' : 'Run support workflow'}<span aria-hidden="true">→</span></button>
                {isDemo && <small className="form-hint">Examples use fixed snapshots of the synthetic seed data.</small>}
              </form>
            </aside>

            <section className="panel response" aria-label="Assistant response" ref={responseRef}>
              <div className="panel-title"><div><h2>Conversation</h2><p>{result ? 'Order ' + submittedOrder : 'Customer request and response'}</p></div><Status status={shown?.status} /></div>
              <div className="response-content" aria-live="polite" aria-busy={loading || reviewLoading || playing}>
                {loading && <div className="empty-state"><span className="spinner large" /><h3>Running workflow</h3><p>Awaiting the support API. Local model generation may take a few seconds.</p></div>}
                {!loading && error && <div className="error-note" role="alert"><strong>Request failed</strong><p>{error}</p>{requestId && <small>Request ID: {requestId}</small>}{!isDemo && <button className="text-button" type="button" onClick={() => changeMode('demo')}>Open browser demo instead</button>}</div>}
                {!loading && !error && !result && <div className="empty-state"><div className="empty-mark" aria-hidden="true">↗</div><h3>Ready to help</h3><p>Choose a scenario or enter a question to inspect the response, policy evidence and return decision.</p></div>}
                {shown && !loading && <>
                  <div className="conversation-meta"><span className="intent-pill">{shown.intent === 'WISMO' ? 'Shipment tracking' : shown.intent === 'RETURN' ? 'Return request' : 'Unsupported request'}</span>{shown.demo && <span className="small muted">Snapshot: {shown.snapshot}</span>}</div>
                  <article className="message customer-message"><span className="message-label">Customer</span><p>{submittedQuestion}</p></article>
                  {shown.decision && <div className={'decision-summary ' + (shown.decision.eligible ? 'is-eligible' : 'not-eligible')}>
                    <span className="decision-icon" aria-hidden="true">{shown.decision.eligible ? '✓' : '×'}</span><div><span>Deterministic decision</span><strong>{shown.decision.eligible ? 'Eligible for return' : 'Not eligible for return'}</strong><p>{shown.decision.reason}</p></div>
                    {typeof shown.decision.days_since_delivery === 'number' && <div className="decision-days"><strong>{shown.decision.days_since_delivery}</strong><span>days since delivery</span></div>}
                  </div>}
                  {responseText && <article className={'message answer-message ' + (isDraft ? 'draft' : '')}><div className="message-top"><span className="message-label">{isDraft ? 'Draft response' : 'Assistant response'}</span>{isDraft && <span className="mini-tag caution">Not sent</span>}{shown.human_approved === true && <span className="mini-tag positive">Human approved</span>}</div><p>{responseText}</p></article>}
                  {shown.status === 'rejected' && <div className="notice warning"><strong>Draft rejected</strong><p>The reviewer rejected the response. {isDemo ? 'No message was sent; this is a local simulation.' : 'The workflow returned a rejected status.'}</p></div>}
                  {!!shown.validation_issues?.length && <section className="notice warning"><strong>{isDraft ? 'Validation warning' : 'Original validation warning(s)'}</strong><ul>{shown.validation_issues.map((issue, index) => <li key={issue + index}>{issue}</li>)}</ul></section>}
                  {shown.status === 'pending_review' && <section className="review-panel">
                    <div className="section-head"><h3>Human review</h3><span className="mini-tag caution">Awaiting decision</span></div>
                    <p>{isDemo ? 'Try editing, approving or rejecting this simulated draft. No customer message will be sent.' : 'LangGraph has paused the workflow. Approve, edit or reject the original draft before resuming.'}</p>
                    <label htmlFor="review-draft">Editable response</label>
                    <textarea id="review-draft" rows={4} value={reviewDraft} disabled={reviewLoading} onChange={(e) => setReviewDraft(e.target.value)} />
                    {shown.demo && shown.suggested_edit && <button className="text-button" onClick={() => setReviewDraft(shown.suggested_edit)} type="button" disabled={reviewLoading}>Load grounded example edit ↗</button>}
                    {reviewError && <div className="error-note" role="alert">{reviewError}</div>}
                    <div className="review-actions">
                      <button className="danger-button" type="button" disabled={reviewLoading} onClick={() => handleReview(false, false)}>Reject</button>
                      <button className="secondary-button" type="button" disabled={reviewLoading} onClick={() => handleReview(true, false)}>Approve draft</button>
                      <button className="primary-button" type="button" disabled={reviewLoading || !reviewDraft.trim()} onClick={() => handleReview(true, true)}>{reviewLoading ? 'Reviewing…' : 'Edit & approve'}</button>
                    </div>
                  </section>}
                  {playing && <div className="playing-row"><span className="typing" aria-hidden="true"><i /><i /><i /></span><span>Step {step + 1} of {totalSteps}</span><button type="button" className="text-button" onClick={() => setStep(ALL_STEPS)}>Skip to result</button></div>}
                </>}
              </div>
              <footer className="response-footer"><span className="footer-dot" />{isDemo ? 'Illustrative local replay · no external requests' : 'FastAPI response · LangGraph workflow'}</footer>
            </section>
            <Inspector result={result} loading={loading} requestId={requestId} reviewRequestId={reviewRequestId} step={step} />
          </div>
        </>}
      </main>
      <footer className="app-footer"><span>Returns Copilot · Portfolio demonstration</span><a href={REPO} target="_blank" rel="noreferrer">Source code ↗</a></footer>
    </div>
  )
}
