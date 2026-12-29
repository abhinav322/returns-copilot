// Self-contained synthetic examples. These are not recorded model executions.
// The return examples are a fixed 17 Sep 2026 snapshot of the seeded order dates;
// the shipment example uses the mock courier's 14 Oct 2026 snapshot.
export const SCENARIOS = [
  {
    id: 'review',
    title: 'Human review',
    description: 'A policy claim conflicts with an order fact.',
    order: 'ORD-1001',
    question: 'Can I return my linen shirt?',
    intent: 'RETURN',
    tone: 'warning',
  },
  {
    id: 'eligible',
    title: 'Eligible return',
    description: 'Unused item within the policy window.',
    order: 'ORD-1001',
    question: 'Can I return this item?',
    intent: 'RETURN',
    tone: 'success',
  },
  {
    id: 'expired',
    title: 'Return window exceeded',
    description: 'Business rules reject a late request.',
    order: 'ORD-1002',
    question: 'Can I return my denim jacket?',
    intent: 'RETURN',
    tone: 'neutral',
  },
  {
    id: 'tracking',
    title: 'Shipment tracking',
    description: 'Route to the mock courier service.',
    order: 'ORD-2001',
    question: 'Where is my shipment?',
    intent: 'WISMO',
    tone: 'info',
  },
  {
    id: 'unsupported',
    title: 'Unsupported request',
    description: 'Controlled fallback outside scope.',
    order: 'ORD-1001',
    question: 'Do you offer gift cards?',
    intent: 'UNKNOWN',
    tone: 'neutral',
  },
]

const ukReturnSource = {
  number: 1,
  source: 'data/policies/uk_returns.md',
  heading: 'Standard Return Window',
  region: 'UK',
  excerpt: 'Customers in the United Kingdom may return eligible items within 30 days of delivery. Returned products must be unused, unworn and in their original condition.',
}

const finalSaleSource = {
  number: 2,
  source: 'data/policies/uk_returns.md',
  heading: 'Final Sale Items',
  region: 'UK',
  excerpt: 'Products marked as final sale cannot normally be returned or exchanged.',
}

const returnDecision = (order, days, eligible, reason) => ({
  order_number: order,
  days_since_delivery: days,
  eligible,
  reason,
})

export function runDemoScenario(id) {
  const scenario = SCENARIOS.find((item) => item.id === id)
  if (!scenario) throw new Error('Select a supported demo scenario.')

  const base = {
    thread_id: 'demo-' + id,
    intent: scenario.intent,
    status: 'completed',
    answer: null,
    draft_answer: null,
    decision: null,
    validation_issues: [],
    human_approved: null,
    sources: [],
    shipment: null,
    courier_status: null,
    demo: true,
    snapshot: id === 'tracking' ? '14 Oct 2026' : '17 Sep 2026',
  }

  if (id === 'review' || id === 'eligible') {
    const decision = returnDecision('ORD-1001', 5, true, 'Return meets policy requirements')
    if (id === 'review') {
      return {
        ...base,
        status: 'pending_review',
        decision,
        draft_answer: 'Your order appears to be marked as final sale, so it may not be eligible for a return. [2]',
        validation_issues: ['Illustrative validation warning: the draft asserts final-sale status even though the seeded order is not marked final sale.'],
        sources: [{ ...ukReturnSource }, { ...finalSaleSource }],
        suggested_edit: 'Yes, this order meets the return requirements. It was delivered 5 days ago, the item is unused, and it is not marked final sale. The UK policy allows eligible returns within 30 days of delivery. [1]',
      }
    }
    return {
      ...base,
      decision,
      answer: 'Yes. This order meets the return requirements. It was delivered 5 days ago and the item is unused. The UK policy allows eligible returns within 30 days of delivery. [1]',
      sources: [{ ...ukReturnSource }],
    }
  }

  if (id === 'expired') {
    return {
      ...base,
      decision: returnDecision('ORD-1002', 49, false, 'Return window exceeded'),
      answer: 'This order is outside the standard UK return window. It was delivered 49 days ago, which exceeds the 30-day policy window. [1]',
      sources: [{ ...ukReturnSource }],
    }
  }

  if (id === 'tracking') {
    return {
      ...base,
      answer: 'Your shipment is in transit at Birmingham Distribution Centre. The mock courier estimates delivery on 16 October 2026.',
      courier_status: 'success',
      shipment: {
        order_number: 'ORD-2001',
        tracking_number: 'TRK-UK-2001',
        status: 'in_transit',
        current_location: 'Birmingham Distribution Centre',
        estimated_delivery: '2026-10-16',
        last_updated: '2026-10-14T09:30:00',
      },
    }
  }

  return {
    ...base,
    answer: 'I can help with return eligibility and shipment tracking. For other questions, please contact customer support.',
  }
}

// The browser demo changes only local UI state; it does not invoke LangGraph,
// persist a checkpoint, contact customers, or perform a live order lookup.
export function reviewDemo(result, approved, editedAnswer = null) {
  if (!result?.demo || result.status !== 'pending_review') {
    throw new Error('This scenario is not awaiting review.')
  }
  const revised = typeof editedAnswer === 'string' ? editedAnswer.trim() : null
  if (editedAnswer !== null && !revised) throw new Error('Enter an edited response before approving.')
  return {
    ...result,
    status: approved ? 'completed' : 'rejected',
    answer: approved ? (revised ?? result.draft_answer) : null,
    draft_answer: null,
    human_approved: approved,
  }
}

// Number of workflow steps shown for each route.
export function countSteps(result) {
  if (!result) return 0
  return { RETURN: 6, WISMO: 3 }[result.intent] ?? 2
}

// Hides fields the workflow has not reached yet, so the demo can be replayed
// one step at a time. Once every step is done the full result is returned.
export function revealResult(result, step) {
  if (!result || step >= countSteps(result)) return result
  const isReturn = result.intent === 'RETURN'
  const answered = isReturn && step > 3
  return {
    ...result,
    status: 'running',
    decision: step > 1 ? result.decision : null,
    sources: step > 2 ? result.sources : [],
    answer: answered ? result.answer : null,
    draft_answer: answered ? result.draft_answer : null,
    validation_issues: step > 4 ? result.validation_issues : [],
    shipment: step > 1 ? result.shipment : null,
    courier_status: step > 1 ? result.courier_status : null,
  }
}
