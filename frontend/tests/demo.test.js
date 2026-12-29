import test from 'node:test'
import assert from 'node:assert/strict'
import { SCENARIOS, countSteps, revealResult, runDemoScenario, reviewDemo } from '../src/demo.js'

test('all five synthetic scenarios return the declared route', () => {
  assert.equal(SCENARIOS.length, 5)
  for (const scenario of SCENARIOS) {
    const result = runDemoScenario(scenario.id)
    assert.equal(result.intent, scenario.intent)
    assert.ok(result.demo)
    assert.ok(result.snapshot)
  }
})

test('eligible and late orders use the fixed seeded-date policy outcomes', () => {
  assert.deepEqual(
    [runDemoScenario('eligible').decision.eligible, runDemoScenario('eligible').decision.days_since_delivery],
    [true, 5],
  )
  assert.deepEqual(
    [runDemoScenario('expired').decision.eligible, runDemoScenario('expired').decision.days_since_delivery],
    [false, 49],
  )
})

test('review retains order decision and evidence and supports edit, approve or reject', () => {
  const draft = runDemoScenario('review')
  assert.equal(draft.status, 'pending_review')
  assert.ok(draft.validation_issues.length)
  const edited = reviewDemo(draft, true, draft.suggested_edit)
  assert.equal(edited.status, 'completed')
  assert.equal(edited.answer, draft.suggested_edit)
  assert.equal(edited.human_approved, true)
  assert.deepEqual(edited.decision, draft.decision)
  assert.deepEqual(edited.sources, draft.sources)
  assert.equal(reviewDemo(draft, true).answer, draft.draft_answer)
  assert.equal(reviewDemo(draft, false).answer, null)
  assert.equal(reviewDemo(draft, false).status, 'rejected')
  assert.throws(() => reviewDemo(edited, false))
  assert.throws(() => reviewDemo(draft, true, ' '))
})

test('shipment and unsupported paths do not pretend to retrieve policy', () => {
  const shipment = runDemoScenario('tracking')
  assert.equal(shipment.shipment.tracking_number, 'TRK-UK-2001')
  assert.equal(shipment.sources.length, 0)
  assert.equal(runDemoScenario('unsupported').decision, null)
  assert.throws(() => runDemoScenario('unknown'))
})

test('the replay reveals each stage in workflow order', () => {
  const full = runDemoScenario('review')
  assert.equal(revealResult(full, 0).decision, null)
  assert.equal(revealResult(full, 0).status, 'running')
  assert.deepEqual(revealResult(full, 2).decision, full.decision)
  assert.equal(revealResult(full, 3).draft_answer, null)
  assert.equal(revealResult(full, 4).draft_answer, full.draft_answer)
  assert.deepEqual(revealResult(full, 4).validation_issues, [])
  assert.deepEqual(revealResult(full, 5).validation_issues, full.validation_issues)
})

test('every replay ends on the unchanged scenario result', () => {
  for (const { id } of SCENARIOS) {
    const full = runDemoScenario(id)
    assert.equal(revealResult(full, countSteps(full)), full)
  }
})
