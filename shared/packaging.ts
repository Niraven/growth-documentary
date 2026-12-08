/**
 * Structured packaging & positioning signals extracted from HTML captures.
 *
 * Every extracted fact carries an exact verbatim DOM excerpt, tag, and source
 * URL. Missing or unreadable pricing surfaces are marked `'unknown'` (a gap),
 * never `'absent'` (a deletion).
 */

export type PackagingFlagState = 'present' | 'absent' | 'unknown'

export type BillingUnitKind =
  | 'per-seat'
  | 'flat-monthly'
  | 'annual'
  | 'usage'
  | 'credits'
  | 'one-time'
  | 'custom'

export type CtaVerbKind =
  | 'start-free'
  | 'try-free'
  | 'buy-now'
  | 'contact-sales'
  | 'book-demo'
  | 'sign-up'
  | 'get-started'
  | 'other'

/** Every extracted packaging fact MUST carry an exact verbatim DOM excerpt and source URL. */
export type PackagingReceipt = {
  /** Normalized canonical value (e.g. 'Enterprise', 'per-seat', 'contact-sales'). */
  value: string
  /** Exact verbatim visible text extracted from the DOM node (max 140 chars). */
  excerpt: string
  /** HTML tag that produced the excerpt (e.g. 'h2', 'h3', 'a', 'button', 'p', 'li', 'th'). */
  tag: string
  /** Wayback capture URL (or live finalUrl for LiveCheck). */
  url: string
}

export type PackagingFlag = {
  /**
   * 'present' = explicit DOM marker found (receipt is non-null).
   * 'absent'  = pricing surface readable (prices or tiers found) and marker not observed.
   * 'unknown' = no readable pricing surface; never treat as absent/removed.
   */
  state: PackagingFlagState
  receipt: PackagingReceipt | null
}

export type PackagingSignals = {
  /** Named plan/tier headings found on the page (deduped, capped at 8). */
  tiers: PackagingReceipt[]
  /** Explicit free plan ($0 / Free forever / Free tier), distinct from free trials. */
  freeTier: PackagingFlag
  /** Explicit free trial signal (14-day free trial / Try for free). */
  freeTrial: PackagingFlag
  /** Explicit enterprise sales gating (Contact sales / Book a demo / Custom pricing). */
  enterpriseGate: PackagingFlag
  /** Detected billing unit kinds (deduped by `value`, capped at 6). */
  billingUnits: Array<PackagingReceipt & { value: BillingUnitKind }>
  /** Primary hero/pricing call-to-action element, or null if none detected. */
  primaryCta: (PackagingReceipt & { value: CtaVerbKind }) | null
}

export type PackagingDimension =
  | 'tiers'
  | 'freeTier'
  | 'freeTrial'
  | 'enterpriseGate'
  | 'billingUnits'
  | 'primaryCta'

export type PackagingDiffItem = {
  dimension: PackagingDimension
  /** Plain-language factual summary (e.g. 'Enterprise "Contact sales" gate appeared'). */
  summary: string
  before: string
  after: string
  beforeReceipt: PackagingReceipt | null
  afterReceipt: PackagingReceipt | null
}

export type PackagingDiff = {
  changed: boolean
  items: PackagingDiffItem[]
}

const FLAG_STATES: ReadonlySet<string> = new Set<PackagingFlagState>([
  'present',
  'absent',
  'unknown',
])

const BILLING_UNITS: ReadonlySet<string> = new Set<BillingUnitKind>([
  'per-seat',
  'flat-monthly',
  'annual',
  'usage',
  'credits',
  'one-time',
  'custom',
])

const CTA_VERBS: ReadonlySet<string> = new Set<CtaVerbKind>([
  'start-free',
  'try-free',
  'buy-now',
  'contact-sales',
  'book-demo',
  'sign-up',
  'get-started',
  'other',
])

const DIMENSIONS: ReadonlySet<string> = new Set<PackagingDimension>([
  'tiers',
  'freeTier',
  'freeTrial',
  'enterpriseGate',
  'billingUnits',
  'primaryCta',
])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isString = (value: unknown): value is string => typeof value === 'string'

export function isPackagingReceipt(value: unknown): value is PackagingReceipt {
  return (
    isRecord(value) &&
    isString(value.value) &&
    isString(value.excerpt) &&
    isString(value.tag) &&
    isString(value.url)
  )
}

export function isPackagingFlag(value: unknown): value is PackagingFlag {
  if (!isRecord(value) || !isString(value.state) || !FLAG_STATES.has(value.state)) return false
  if (value.state === 'present') return isPackagingReceipt(value.receipt)
  return value.receipt === null || isPackagingReceipt(value.receipt)
}

export function isPackagingSignals(value: unknown): value is PackagingSignals {
  if (!isRecord(value)) return false
  return (
    Array.isArray(value.tiers) &&
    value.tiers.every(isPackagingReceipt) &&
    isPackagingFlag(value.freeTier) &&
    isPackagingFlag(value.freeTrial) &&
    isPackagingFlag(value.enterpriseGate) &&
    Array.isArray(value.billingUnits) &&
    value.billingUnits.every((unit) => isPackagingReceipt(unit) && BILLING_UNITS.has(unit.value)) &&
    (value.primaryCta === null ||
      (isPackagingReceipt(value.primaryCta) && CTA_VERBS.has(value.primaryCta.value)))
  )
}

export function isPackagingDiffItem(value: unknown): value is PackagingDiffItem {
  return (
    isRecord(value) &&
    isString(value.dimension) &&
    DIMENSIONS.has(value.dimension) &&
    isString(value.summary) &&
    isString(value.before) &&
    isString(value.after) &&
    (value.beforeReceipt === null || isPackagingReceipt(value.beforeReceipt)) &&
    (value.afterReceipt === null || isPackagingReceipt(value.afterReceipt))
  )
}

const uniqueSorted = (values: string[]): string[] =>
  Array.from(new Set(values)).sort((a, b) => a.localeCompare(b))

const shortQuote = (receipt: PackagingReceipt | null): string | null => {
  if (!receipt) return null
  const trimmed = receipt.excerpt.trim()
  if (!trimmed || trimmed.length > 44) return null
  return trimmed
}

const diffFlag = (
  dimension: 'freeTier' | 'freeTrial' | 'enterpriseGate',
  before: PackagingFlag,
  after: PackagingFlag,
): PackagingDiffItem | null => {
  if (before.state === 'unknown' || after.state === 'unknown') return null
  if (before.state === after.state) return null

  const appeared = before.state === 'absent' && after.state === 'present'
  const beforeLabel = before.state === 'present' ? 'Present' : 'Not observed'
  const afterLabel = after.state === 'present' ? 'Present' : 'Not observed'

  if (dimension === 'freeTier') {
    return {
      dimension,
      summary: appeared ? 'Free tier appeared' : 'Free tier no longer observed',
      before: beforeLabel,
      after: afterLabel,
      beforeReceipt: before.receipt,
      afterReceipt: after.receipt,
    }
  }
  if (dimension === 'freeTrial') {
    return {
      dimension,
      summary: appeared ? 'Free trial appeared' : 'Free trial no longer observed',
      before: beforeLabel,
      after: afterLabel,
      beforeReceipt: before.receipt,
      afterReceipt: after.receipt,
    }
  }
  const quote = shortQuote(appeared ? after.receipt : before.receipt)
  return {
    dimension,
    summary: appeared
      ? quote
        ? `Enterprise "${quote}" gate appeared`
        : 'Enterprise sales gate appeared'
      : quote
        ? `Enterprise "${quote}" gate no longer observed`
        : 'Enterprise sales gate no longer observed',
    before: beforeLabel,
    after: afterLabel,
    beforeReceipt: before.receipt,
    afterReceipt: after.receipt,
  }
}

/**
 * Pure, conservative diff between two PackagingSignals snapshots.
 * Rules:
 * - Never emits a change when either side is 'unknown' (gap, not a change).
 * - Tiers & billingUnits only diff when BOTH sides have >= 1 entry (empty side = gap).
 * - primaryCta only diffs when BOTH sides are non-null and `value` OR `excerpt` differs
 *   (case-insensitive trimmed comparison on excerpt).
 * - freeTier / freeTrial / enterpriseGate only diff on 'present' <-> 'absent' flips.
 */
export function diffPackaging(
  before: PackagingSignals | undefined,
  after: PackagingSignals | undefined,
): PackagingDiff {
  if (!before || !after) return { changed: false, items: [] }

  const items: PackagingDiffItem[] = []

  if (before.tiers.length > 0 && after.tiers.length > 0) {
    const beforeSet = uniqueSorted(before.tiers.map((tier) => tier.value))
    const afterSet = uniqueSorted(after.tiers.map((tier) => tier.value))
    if (beforeSet.join('\u0000') !== afterSet.join('\u0000')) {
      const removed = beforeSet.filter((name) => !afterSet.includes(name))
      const added = afterSet.filter((name) => !beforeSet.includes(name))
      const parts: string[] = []
      if (added.length > 0) parts.push(`added ${added.join(', ')}`)
      if (removed.length > 0) parts.push(`removed ${removed.join(', ')}`)
      const beforeReceipt =
        before.tiers.find((tier) => removed.includes(tier.value)) ?? before.tiers[0] ?? null
      const afterReceipt =
        after.tiers.find((tier) => added.includes(tier.value)) ?? after.tiers[0] ?? null
      items.push({
        dimension: 'tiers',
        summary: `Tiers changed (${parts.join('; ')})`,
        before: before.tiers.map((tier) => tier.value).join(', '),
        after: after.tiers.map((tier) => tier.value).join(', '),
        beforeReceipt,
        afterReceipt,
      })
    }
  }

  const freeTierDiff = diffFlag('freeTier', before.freeTier, after.freeTier)
  if (freeTierDiff) items.push(freeTierDiff)

  const freeTrialDiff = diffFlag('freeTrial', before.freeTrial, after.freeTrial)
  if (freeTrialDiff) items.push(freeTrialDiff)

  const enterpriseDiff = diffFlag('enterpriseGate', before.enterpriseGate, after.enterpriseGate)
  if (enterpriseDiff) items.push(enterpriseDiff)

  if (before.billingUnits.length > 0 && after.billingUnits.length > 0) {
    const beforeUnits = uniqueSorted(before.billingUnits.map((unit) => unit.value))
    const afterUnits = uniqueSorted(after.billingUnits.map((unit) => unit.value))
    if (beforeUnits.join('\u0000') !== afterUnits.join('\u0000')) {
      const removed = beforeUnits.filter((unit) => !afterUnits.includes(unit))
      const added = afterUnits.filter((unit) => !beforeUnits.includes(unit))
      const beforeReceipt =
        before.billingUnits.find((unit) => removed.includes(unit.value)) ??
        before.billingUnits[0] ??
        null
      const afterReceipt =
        after.billingUnits.find((unit) => added.includes(unit.value)) ??
        after.billingUnits[0] ??
        null
      items.push({
        dimension: 'billingUnits',
        summary: `Billing units changed: ${beforeUnits.join(', ')} → ${afterUnits.join(', ')}`,
        before: beforeUnits.join(', '),
        after: afterUnits.join(', '),
        beforeReceipt,
        afterReceipt,
      })
    }
  }

  if (before.primaryCta && after.primaryCta) {
    const beforeNorm = before.primaryCta.excerpt.trim().toLowerCase()
    const afterNorm = after.primaryCta.excerpt.trim().toLowerCase()
    if (before.primaryCta.value !== after.primaryCta.value || beforeNorm !== afterNorm) {
      items.push({
        dimension: 'primaryCta',
        summary: `Primary CTA changed from "${before.primaryCta.excerpt}" to "${after.primaryCta.excerpt}"`,
        before: before.primaryCta.excerpt,
        after: after.primaryCta.excerpt,
        beforeReceipt: before.primaryCta,
        afterReceipt: after.primaryCta,
      })
    }
  }

  return { changed: items.length > 0, items }
}

/** Compact single-line human summary for Change.before / Change.after and Markdown/CSV exports. */
export function formatPackagingSummary(signals: PackagingSignals): string {
  const parts: string[] = []
  if (signals.tiers.length > 0) {
    parts.push(`Tiers: ${signals.tiers.map((tier) => tier.value).join(', ')}`)
  }
  if (signals.freeTier.state === 'present') parts.push('Free tier')
  if (signals.freeTrial.state === 'present') parts.push('Free trial')
  if (signals.enterpriseGate.state === 'present') parts.push('Enterprise gate')
  if (signals.billingUnits.length > 0) {
    parts.push(`Billing: ${signals.billingUnits.map((unit) => unit.value).join(', ')}`)
  }
  if (signals.primaryCta) {
    parts.push(`CTA: "${signals.primaryCta.excerpt}"`)
  }
  return parts.length > 0 ? parts.join(' · ') : 'No packaging markers observed'
}
