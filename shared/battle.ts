/**
 * Side-by-side Category Battle / Competitor Compare contract and pure derivation.
 *
 * Interleaves 2–3 public timelines onto one chronological record without
 * fabricating causality or hiding sampling gaps.
 */

import type { CoverageAssessment } from './coverage.js'
import { isGrowthTimeline, type GrowthEvent, type GrowthTimeline } from './growth.js'
import { isPackagingSignals, type PackagingSignals } from './packaging.js'
import { isTimeline, type Timeline } from './timeline.js'

export type BattleSlot = 'a' | 'b' | 'c'

export type CompareTargetResult =
  | {
      status: 'ok'
      slot: BattleSlot
      input: string
      target: string
      timeline: Timeline
      growth: GrowthTimeline
      coverage: CoverageAssessment
      latestPackaging: PackagingSignals | null
      latestMonthlyRange: string | null
      latestHeadline: string | null
    }
  | {
      status: 'error'
      slot: BattleSlot
      input: string
      target: string
      error: string
      httpStatus: number
    }

export type BattleEvent = GrowthEvent & {
  slot: BattleSlot
  competitor: string
}

export type BattleMarker = {
  /** `YYYY-MM` */
  month: string
  label: string
  bySlot: Record<BattleSlot, number>
  total: number
  /** True when >= 2 competitors had observed events in the same calendar month. */
  concurrent: boolean
}

export type FirstMoverRow = {
  dimension: 'price-change' | 'packaging-shift' | 'enterprise-gate' | 'free-tier' | 'release'
  label: string
  /** Competitor with the earliest observed event in the sampled record. */
  firstSlot: BattleSlot
  firstCompetitor: string
  firstDate: string
  firstLabel: string
  firstSummary: string
  firstUrl: string
  /** Chronological observations across all competitors that had a readable signal. */
  observations: Array<{
    slot: BattleSlot
    competitor: string
    date: string
    label: string
    summary: string
    url: string
  }>
}

export type CategoryBattle = {
  period: { from: string; to: string; months: number } | null
  events: BattleEvent[]
  markers: BattleMarker[]
  firstMovers: FirstMoverRow[]
  caveats: string[]
}

export type CompareResponse = {
  targets: CompareTargetResult[]
  battle: CategoryBattle
  checkedAt: string
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const SLOTS: ReadonlySet<string> = new Set<BattleSlot>(['a', 'b', 'c'])
const FIRST_MOVER_DIMS: ReadonlySet<string> = new Set<FirstMoverRow['dimension']>([
  'price-change',
  'packaging-shift',
  'enterprise-gate',
  'free-tier',
  'release',
])

const monthLabel = (ym: string): string => {
  const [year, month] = ym.split('-').map(Number)
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) return ym
  return `${MONTHS[month - 1]} ${year}`
}

const dateOfTs = (ts: string): string =>
  `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`

const monthIndex = (ym: string): number => {
  const [year, month] = ym.split('-').map(Number)
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return -1
  return year * 12 + (month - 1)
}

const ymFromIndex = (index: number): string =>
  `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`

const monthsBetweenTs = (from: string, to: string): number => {
  const start = monthIndex(`${from.slice(0, 4)}-${from.slice(4, 6)}`)
  const end = monthIndex(`${to.slice(0, 4)}-${to.slice(4, 6)}`)
  if (start < 0 || end < start) return 1
  return end - start + 1
}

type OkTarget = Extract<CompareTargetResult, { status: 'ok' }>
type Obs = FirstMoverRow['observations'][number]

const earliestByDate = (items: Obs[]): Obs | null => {
  if (items.length === 0) return null
  return [...items].sort((a, b) => a.date.localeCompare(b.date) || a.slot.localeCompare(b.slot))[0]!
}

const makeFirstMoverRow = (
  dimension: FirstMoverRow['dimension'],
  label: string,
  perCompetitor: Array<Obs | null>,
): FirstMoverRow | null => {
  const observations = perCompetitor
    .filter((obs): obs is Obs => obs !== null)
    .sort((a, b) => a.date.localeCompare(b.date) || a.slot.localeCompare(b.slot))
  if (observations.length < 2) return null
  const first = observations[0]!
  return {
    dimension,
    label,
    firstSlot: first.slot,
    firstCompetitor: first.competitor,
    firstDate: first.date,
    firstLabel: first.label,
    firstSummary: first.summary,
    firstUrl: first.url,
    observations,
  }
}

const firstEventObs = (
  target: OkTarget,
  predicate: (event: GrowthEvent) => boolean,
): Obs | null => {
  const matched = target.growth.events
    .filter(predicate)
    .map<Obs>((event) => ({
      slot: target.slot,
      competitor: target.target,
      date: event.date,
      label: event.label,
      summary: event.detail || event.title,
      url: event.sourceUrl,
    }))
  return earliestByDate(matched)
}

const firstPackagingFlagObs = (
  target: OkTarget,
  flag: 'enterpriseGate' | 'freeTier',
): Obs | null => {
  const candidates: Obs[] = []
  const sortedCaptures = [...target.timeline.captures].sort((a, b) => a.ts.localeCompare(b.ts))
  for (const capture of sortedCaptures) {
    const signal = capture.packaging?.[flag]
    if (signal?.state === 'present') {
      candidates.push({
        slot: target.slot,
        competitor: target.target,
        date: dateOfTs(capture.ts),
        label: capture.label,
        summary: signal.receipt?.excerpt
          ? `"${signal.receipt.excerpt}"`
          : flag === 'enterpriseGate'
            ? 'Enterprise sales gate observed'
            : 'Free tier observed',
        url: signal.receipt?.url || capture.url,
      })
      break
    }
  }
  for (const event of target.growth.events) {
    const item = event.packagingDiff?.find(
      (diff) => diff.dimension === flag && diff.after === 'Present',
    )
    if (item) {
      candidates.push({
        slot: target.slot,
        competitor: target.target,
        date: event.date,
        label: event.label,
        summary: item.summary,
        url: item.afterReceipt?.url || event.sourceUrl,
      })
    }
  }
  return earliestByDate(candidates)
}

export function buildCategoryBattle(targets: CompareTargetResult[]): CategoryBattle {
  const okTargets = targets.filter((target): target is OkTarget => target.status === 'ok')
  const failedTargets = targets.filter((target) => target.status === 'error')

  const events: BattleEvent[] = []
  for (const target of okTargets) {
    for (const event of target.growth.events) {
      events.push({
        ...event,
        slot: target.slot,
        competitor: target.target,
      })
    }
  }
  events.sort(
    (a, b) =>
      b.date.localeCompare(a.date) || b.id.localeCompare(a.id) || a.slot.localeCompare(b.slot),
  )

  let period: CategoryBattle['period'] = null
  if (okTargets.length > 0) {
    const froms = okTargets.map((t) => t.timeline.coverage.from).filter(Boolean).sort()
    const tos = okTargets.map((t) => t.timeline.coverage.to).filter(Boolean).sort()
    if (froms.length > 0 && tos.length > 0) {
      const from = froms[0]!
      const to = tos[tos.length - 1]!
      period = { from, to, months: monthsBetweenTs(from, to) }
    }
  }

  const markers: BattleMarker[] = []
  const monthBuckets = new Map<string, Record<BattleSlot, number>>()
  for (const event of events) {
    const ym = event.date.slice(0, 7)
    if (!/^\d{4}-\d{2}$/.test(ym)) continue
    let bucket = monthBuckets.get(ym)
    if (!bucket) {
      bucket = { a: 0, b: 0, c: 0 }
      monthBuckets.set(ym, bucket)
    }
    bucket[event.slot] += 1
  }

  if (monthBuckets.size > 0) {
    const sortedMonths = Array.from(monthBuckets.keys()).sort()
    const earliestIdx = monthIndex(sortedMonths[0]!)
    const latestIdx = monthIndex(sortedMonths[sortedMonths.length - 1]!)
    if (earliestIdx >= 0 && latestIdx >= earliestIdx) {
      const cappedStart = Math.max(earliestIdx, latestIdx - 35)
      for (let idx = cappedStart; idx <= latestIdx; idx += 1) {
        const month = ymFromIndex(idx)
        const bySlot = monthBuckets.get(month) ?? { a: 0, b: 0, c: 0 }
        const total = bySlot.a + bySlot.b + bySlot.c
        const activeSlots = [bySlot.a, bySlot.b, bySlot.c].filter((count) => count > 0).length
        markers.push({
          month,
          label: monthLabel(month),
          bySlot: { ...bySlot },
          total,
          concurrent: activeSlots >= 2,
        })
      }
    }
  }

  const firstMovers: FirstMoverRow[] = []
  const maybePush = (row: FirstMoverRow | null) => {
    if (row) firstMovers.push(row)
  }

  maybePush(
    makeFirstMoverRow(
      'price-change',
      'First price change observed',
      okTargets.map((target) =>
        firstEventObs(
          target,
          (event) =>
            event.type === 'page change' &&
            (event.field === 'price' || event.title === 'Price strings changed'),
        ),
      ),
    ),
  )

  maybePush(
    makeFirstMoverRow(
      'packaging-shift',
      'First packaging shift observed',
      okTargets.map((target) =>
        firstEventObs(
          target,
          (event) =>
            event.type === 'page change' &&
            (event.field === 'packaging' || (event.packagingDiff?.length ?? 0) > 0),
        ),
      ),
    ),
  )

  maybePush(
    makeFirstMoverRow(
      'enterprise-gate',
      'Enterprise sales gate observed',
      okTargets.map((target) => firstPackagingFlagObs(target, 'enterpriseGate')),
    ),
  )

  maybePush(
    makeFirstMoverRow(
      'free-tier',
      'Free tier observed',
      okTargets.map((target) => firstPackagingFlagObs(target, 'freeTier')),
    ),
  )

  maybePush(
    makeFirstMoverRow(
      'release',
      'First public release observed',
      okTargets.map((target) => firstEventObs(target, (event) => event.type === 'release')),
    ),
  )

  const caveats: string[] = []
  if (failedTargets.length > 0) {
    caveats.push(
      `${failedTargets.length} target${failedTargets.length === 1 ? '' : 's'} could not be read (${failedTargets
        .map((t) => `${t.target}: ${t.error}`)
        .join('; ')}). Unread targets are omitted from the stream, not treated as unchanged.`,
    )
  }
  caveats.push(
    'Earliest observed in sampled captures; unsampled gaps may precede these dates. Events in the same calendar month are co-occurrences, not proof one company reacted to another.',
    'Coverage differs across targets; compare sampled/listed capture counts before drawing conclusions.',
    'No revenue, traffic, conversion, ROAS or causal claim is made anywhere in this comparison.',
  )

  return {
    period,
    events,
    markers,
    firstMovers,
    caveats,
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
const isString = (value: unknown): value is string => typeof value === 'string'
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const isSlot = (value: unknown): value is BattleSlot => isString(value) && SLOTS.has(value)

const isCoverageAssessment = (value: unknown): value is CoverageAssessment =>
  isRecord(value) &&
  (value.level === 'multi-source' || value.level === 'limited' || value.level === 'thin') &&
  isNumber(value.sourceCount) &&
  isRecord(value.sources) &&
  isRecord(value.counts) &&
  typeof value.canNarrate === 'boolean' &&
  Array.isArray(value.caveats) &&
  value.caveats.every(isString)

const isCompareTargetResult = (value: unknown): value is CompareTargetResult => {
  if (!isRecord(value) || !isSlot(value.slot) || !isString(value.input) || !isString(value.target)) {
    return false
  }
  if (value.status === 'error') {
    return isString(value.error) && isNumber(value.httpStatus)
  }
  if (value.status === 'ok') {
    return (
      isTimeline(value.timeline) &&
      isGrowthTimeline(value.growth) &&
      isCoverageAssessment(value.coverage) &&
      (value.latestPackaging === null || isPackagingSignals(value.latestPackaging)) &&
      (value.latestMonthlyRange === null || isString(value.latestMonthlyRange)) &&
      (value.latestHeadline === null || isString(value.latestHeadline))
    )
  }
  return false
}

const isBattleMarker = (value: unknown): value is BattleMarker =>
  isRecord(value) &&
  isString(value.month) &&
  isString(value.label) &&
  isRecord(value.bySlot) &&
  isNumber(value.bySlot.a) &&
  isNumber(value.bySlot.b) &&
  isNumber(value.bySlot.c) &&
  isNumber(value.total) &&
  typeof value.concurrent === 'boolean'

const isFirstMoverObs = (value: unknown): boolean =>
  isRecord(value) &&
  isSlot(value.slot) &&
  isString(value.competitor) &&
  isString(value.date) &&
  isString(value.label) &&
  isString(value.summary) &&
  isString(value.url)

const isFirstMoverRow = (value: unknown): value is FirstMoverRow =>
  isRecord(value) &&
  isString(value.dimension) &&
  FIRST_MOVER_DIMS.has(value.dimension) &&
  isString(value.label) &&
  isSlot(value.firstSlot) &&
  isString(value.firstCompetitor) &&
  isString(value.firstDate) &&
  isString(value.firstLabel) &&
  isString(value.firstSummary) &&
  isString(value.firstUrl) &&
  Array.isArray(value.observations) &&
  value.observations.every(isFirstMoverObs)

const isBattleEvent = (value: unknown): value is BattleEvent =>
  isRecord(value) &&
  isSlot(value.slot) &&
  isString(value.competitor) &&
  isString(value.id) &&
  isString(value.date) &&
  isString(value.label) &&
  isString(value.title) &&
  isString(value.sourceUrl)

export function isCompareResponse(value: unknown): value is CompareResponse {
  if (!isRecord(value) || !isString(value.checkedAt) || !Array.isArray(value.targets)) return false
  if (!value.targets.every(isCompareTargetResult)) return false
  if (!isRecord(value.battle)) return false
  const battle = value.battle
  const periodOk =
    battle.period === null ||
    (isRecord(battle.period) &&
      isString(battle.period.from) &&
      isString(battle.period.to) &&
      isNumber(battle.period.months))
  return (
    periodOk &&
    Array.isArray(battle.events) &&
    battle.events.every(isBattleEvent) &&
    Array.isArray(battle.markers) &&
    battle.markers.every(isBattleMarker) &&
    Array.isArray(battle.firstMovers) &&
    battle.firstMovers.every(isFirstMoverRow) &&
    Array.isArray(battle.caveats) &&
    battle.caveats.every(isString)
  )
}

export function battleMarkdown(response: CompareResponse): string {
  const names = response.targets.map((t) => t.target).join(' vs ')
  const lines: string[] = [
    `# Category battle — ${names}`,
    '',
    `Checked: ${response.checkedAt}`,
    '',
    '## Targets',
    '',
  ]

  for (const target of response.targets) {
    if (target.status === 'error') {
      lines.push(`- **[${target.slot.toUpperCase()}] ${target.target}** — Unread (${target.error})`)
    } else {
      lines.push(
        `- **[${target.slot.toUpperCase()}] ${target.target}** — ${target.coverage.level} (${target.timeline.coverage.sampled}/${target.timeline.coverage.available} captures)` +
          (target.latestMonthlyRange ? ` · Latest monthly: ${target.latestMonthlyRange}` : '') +
          (target.latestHeadline ? ` · Headline: "${target.latestHeadline}"` : ''),
      )
    }
  }

  if (response.battle.firstMovers.length > 0) {
    lines.push('', '## First observed in sample', '')
    for (const row of response.battle.firstMovers) {
      lines.push(
        `- **${row.label}:** [${row.firstSlot.toUpperCase()}] ${row.firstCompetitor} on ${row.firstLabel} — ${row.firstSummary} (${row.firstUrl})`,
      )
    }
  }

  const concurrent = response.battle.markers.filter((m) => m.concurrent)
  if (concurrent.length > 0) {
    lines.push('', '## Concurrent months (co-occurrence, not proof of reaction)', '')
    for (const m of concurrent) {
      lines.push(`- **${m.label}** (${m.total} events: A=${m.bySlot.a}, B=${m.bySlot.b}, C=${m.bySlot.c})`)
    }
  }

  lines.push('', '## Chronological stream', '')
  if (response.battle.events.length === 0) {
    lines.push('- No dated events were observed across the sampled targets.')
  } else {
    for (const event of response.battle.events) {
      lines.push(
        `- **${event.label} · [${event.slot.toUpperCase()}] ${event.competitor} — ${event.title}** (${event.type}, ${event.source}; ${event.evidence})\n` +
          `  ${event.detail}\n` +
          `  ${event.sourceUrl}`,
      )
    }
  }

  lines.push('', '## Limits', '', ...response.battle.caveats.map((caveat) => `- ${caveat}`))
  return lines.join('\n')
}
