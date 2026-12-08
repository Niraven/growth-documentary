/**
 * The growth timeline is the product contract.
 *
 * It is derived from the report, the archived sitemap and the public-source
 * lanes. It never fetches anything itself, and it never turns a missing source
 * into an event. That keeps the API, the UI and the exports on the same facts.
 */

import { isPackagingDiffItem, type PackagingDiffItem } from './packaging.js'
import type { ChangeField, SiteInfo, Timeline } from './timeline.js'
import type { SourcesReport } from './sources.js'
import type { FeedSignal, ReleasesSignal } from './signals.js'

export type GrowthEventType = 'page change' | 'site expansion' | 'public signal' | 'release'
export type GrowthEventSource =
  | 'Internet Archive'
  | 'Archived sitemap'
  | 'Hacker News'
  | 'Public feed'
  | 'GitHub Releases'
  | 'Changelog feed'
export type GrowthEvidence =
  | 'dated capture'
  | 'self-reported'
  | 'public post'
  | 'published feed'
  | 'published release'

export type GrowthEvent = {
  id: string
  /** `YYYY-MM-DD` when the source gives a day, `YYYY-MM` for a sitemap month. */
  date: string
  /** Human-readable date label, in UTC. */
  label: string
  type: GrowthEventType
  title: string
  detail: string
  source: GrowthEventSource
  sourceUrl: string
  evidence: GrowthEvidence
  note: string
  /** For a page change, the exact before/after strings and capture links. */
  before?: string
  after?: string
  beforeUrl?: string
  afterUrl?: string
  /** Populated on `'page change'` events to distinguish packaging vs price vs headline vs title. */
  field?: ChangeField
  /** Structured verbatim DOM receipts when `field === 'packaging'`. */
  packagingDiff?: PackagingDiffItem[]
  /** Parsed tag or version string for release events (e.g. `v1.12.0`). */
  tag?: string
}

export type GrowthTimeline = {
  target: string
  period: { from: string; to: string; months: number }
  coverage: { sampled: number; listed: number; strategy: 'adaptive' }
  events: GrowthEvent[]
  counts: { pageChanges: number; siteAdditions: number; publicSignals: number; releases: number }
  sources: {
    page: boolean
    site: boolean
    publicSignals: boolean
    feeds: boolean
    releases?: boolean
    ads: 'manual'
  }
  caveats: string[]
  checkedAt: string
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const monthLabel = (month: string): string => {
  const [year, value] = month.split('-').map(Number)
  return `${MONTHS[value - 1]} ${year}`
}

const dayLabel = (iso: string): string => {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
  return `${day} ${MONTHS[month - 1]} ${year}`
}

const dateOfTs = (ts: string): string =>
  `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`

const pageTitle = (field: ChangeField): string => {
  if (field === 'headline') return 'Headline changed'
  if (field === 'price') return 'Price strings changed'
  if (field === 'packaging') return 'Packaging & positioning changed'
  return 'Page title changed'
}

const normalizeUrlKey = (url: string): string =>
  url.trim().toLowerCase().replace(/\/+$/, '')

/**
 * Build the merged, newest-first growth timeline. `site`, `sources`, `feeds`,
 * and `releases` are optional so the UI can paint page events immediately while
 * public lanes load.
 */
export function buildGrowthTimeline(
  report: Timeline,
  site: SiteInfo | null = null,
  sources: SourcesReport | null = null,
  feeds: FeedSignal | null = null,
  releases: ReleasesSignal | null = null,
): GrowthTimeline {
  const events: GrowthEvent[] = []

  for (const change of report.changes) {
    if (change.field === 'first capture') continue
    const date = dateOfTs(change.ts)
    const index = report.captures.findIndex((capture) => capture.ts === change.ts)
    const previous = index > 0 ? report.captures[index - 1] : null
    const event: GrowthEvent = {
      id: `page:${change.ts}:${change.field}:${change.after}`,
      date,
      label: change.label,
      type: 'page change',
      title: pageTitle(change.field),
      detail: `${change.before || '—'} → ${change.after || '—'}`,
      source: 'Internet Archive',
      sourceUrl: change.url,
      evidence: 'dated capture',
      note: `Read from the archived capture at ${change.label}; observed, not a claim of cause.`,
      before: change.before,
      after: change.after,
      beforeUrl: previous?.url,
      afterUrl: change.url,
      field: change.field,
    }
    if (change.packagingDiff && change.packagingDiff.length > 0) {
      event.packagingDiff = change.packagingDiff
    }
    events.push(event)
  }

  const siteEvents: GrowthEvent[] = []
  if (site?.sitemapUrl) {
    for (const month of site.months) {
      if (month.added <= 0) continue
      siteEvents.push({
        id: `site:${month.month}`,
        date: `${month.month}-01`,
        label: monthLabel(month.month),
        type: 'site expansion',
        title: `${month.added} page${month.added === 1 ? '' : 's'} added`,
        detail: `The site’s own sitemap dates ${month.added} page${
          month.added === 1 ? '' : 's'
        } to this month.`,
        source: 'Archived sitemap',
        sourceUrl: site.sitemapUrl,
        evidence: 'self-reported',
        note: `Archived sitemap read ${
          site.archivedAt ? dayLabel(site.archivedAt) : 'at an unknown date'
        }; ${site.pages.toLocaleString()} unique pages in that read.`,
      })
    }
  }
  events.push(...siteEvents)

  const launchEvents: GrowthEvent[] = []
  if (sources?.mentions.status === 'read') {
    for (const story of sources.mentions.stories) {
      const date = story.createdAt.slice(0, 10)
      launchEvents.push({
        id: `launch:${story.id}`,
        date,
        label: dayLabel(date),
        type: 'public signal',
        title: story.title,
        detail: `${story.points} point${story.points === 1 ? '' : 's'} · ${
          story.comments
        } comment${story.comments === 1 ? '' : 's'} · submitted URL on this host`,
        source: 'Hacker News',
        sourceUrl: story.url,
        evidence: 'public post',
        note: `Top ${sources.mentions.stories.length} of ${
          sources.mentions.total
        } matched public stories${sources.mentions.truncated ? ' (a lower bound)' : ''}.`,
      })
    }
  }
  events.push(...launchEvents)

  const releaseEvents: GrowthEvent[] = []
  const seenReleaseUrls = new Set<string>()
  let feedReleaseCount = 0
  if (feeds?.status === 'read') {
    for (const entry of feeds.entries) {
      if (!entry.publishedAt) continue
      const date = entry.publishedAt.slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
      seenReleaseUrls.add(normalizeUrlKey(entry.url))
      feedReleaseCount += 1
      releaseEvents.push({
        id: `release:${entry.url}:${date}`,
        date,
        label: dayLabel(date),
        type: 'release',
        title: entry.title,
        detail: entry.summary || 'Release entry published by the site.',
        source: 'Public feed',
        sourceUrl: entry.url,
        evidence: 'published feed',
        note: 'Published by the site’s own feed; the date is the feed entry’s published date.',
      })
    }
  }

  let velocityReleaseCount = 0
  if (releases?.status === 'read') {
    for (const entry of releases.entries) {
      if (!entry.publishedAt) continue
      const date = entry.publishedAt.slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
      const key = normalizeUrlKey(entry.url)
      if (seenReleaseUrls.has(key)) continue
      seenReleaseUrls.add(key)
      velocityReleaseCount += 1
      const event: GrowthEvent = {
        id: `velocity:${entry.url}:${date}`,
        date,
        label: dayLabel(date),
        type: 'release',
        title: entry.title,
        detail: entry.summary || `Published via ${entry.provider}.`,
        source: entry.provider,
        sourceUrl: entry.url,
        evidence: entry.provider === 'GitHub Releases' ? 'published release' : 'published feed',
        note:
          entry.provider === 'GitHub Releases'
            ? 'Published to the linked public GitHub Releases Atom feed; observed, not a claim of product impact.'
            : 'Published by the site’s public changelog feed; the date is the feed entry’s published date.',
      }
      if (entry.tag) event.tag = entry.tag
      releaseEvents.push(event)
    }
  }
  events.push(...releaseEvents)

  events.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))

  const siteAdditions = site?.months.reduce((sum, month) => sum + month.added, 0) ?? 0
  const publicSignals = launchEvents.length
  const releaseCount = releaseEvents.length
  const pageChanges = events.length - siteEvents.length - launchEvents.length - releaseEvents.length
  const lists = `${report.coverage.sampled} of ${report.coverage.available}`

  const caveats = [
    `Page changes come from ${lists} sampled captures. Gaps are unread, not unchanged.`,
    site?.sitemapUrl
      ? 'Site expansion uses the site’s own sitemap `lastmod` claims. It is context, not traffic, quality or indexation.'
      : 'No archived sitemap was read. Site expansion is absent, not zero.',
    sources?.mentions.status === 'read'
      ? `Hacker News shows ${publicSignals} of ${sources.mentions.total} matched stories. It counts submitted links, not every discussion.`
      : 'Hacker News is unread or empty. That is not proof of zero public signals.',
    feeds?.status === 'read'
      ? `Public feed shows ${feedReleaseCount} dated release entr${feedReleaseCount === 1 ? 'y' : 'ies'}. A missing feed is unread, not a quiet period.`
      : 'No public release feed was read; release cadence is unknown.',
    releases?.status === 'read'
      ? `Product velocity read ${velocityReleaseCount} dated entr${velocityReleaseCount === 1 ? 'y' : 'ies'} from ${releases.provider ?? 'public releases'}. Unlinked repos or private changelogs are unread, not zero.`
      : 'No linked GitHub Releases or public changelog feed was read; product velocity is unread, not zero.',
    'Ad libraries remain manual outbound lookups. No ad start date, spend or ROAS is in this timeline.',
    'No revenue, traffic, conversion, ROAS or causal claim is made anywhere in this report.',
  ]

  const target = `${report.domain}${report.path}`
  const timeline: GrowthTimeline = {
    target,
    period: {
      from: report.coverage.from,
      to: report.coverage.to,
      months: report.coverage.months,
    },
    coverage: {
      sampled: report.coverage.sampled,
      listed: report.coverage.available,
      strategy: report.coverage.strategy,
    },
    events,
    counts: { pageChanges, siteAdditions, publicSignals, releases: releaseCount },
    sources: {
      page: report.changes.length > 0,
      site: Boolean(site?.sitemapUrl),
      publicSignals: sources?.mentions.status === 'read',
      feeds: feeds?.status === 'read',
      releases: releases?.status === 'read',
      ads: 'manual',
    },
    caveats,
    checkedAt: report.checkedAt,
  }

  return timeline
}

/** Markdown is generated from the finished timeline, not from a parallel story. */
export function growthMarkdown(timeline: GrowthTimeline): string {
  const header = [
    `# ${timeline.target} — public growth timeline`,
    '',
    `Period: ${dayLabel(timeline.period.from)} → ${dayLabel(timeline.period.to)}` +
      ` (${timeline.period.months} months)`,
    `Coverage: ${timeline.coverage.sampled} of ${timeline.coverage.listed} listed captures sampled`,
    `Events: ${timeline.events.length} (${timeline.counts.pageChanges} page changes, ` +
      `${timeline.counts.siteAdditions} site additions, ${timeline.counts.publicSignals} public signals, ${timeline.counts.releases} releases)`,
    '',
  ]
  const body = timeline.events.map(
    (event) =>
      `- **${event.label} — ${event.title}**${event.tag ? ` [${event.tag}]` : ''} (${event.type}, ${event.source}; ${event.evidence})\n` +
      `  ${event.detail}\n` +
      `  ${event.sourceUrl}` +
      (event.beforeUrl && event.beforeUrl !== event.sourceUrl
        ? `\n  before: ${event.beforeUrl}`
        : ''),
  )
  const limits = ['', '## Limits', '', ...timeline.caveats.map((caveat) => `- ${caveat}`)]
  return [...header, ...body, ...limits].join('\n')
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
const isString = (value: unknown): value is string => typeof value === 'string'
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const TYPES: ReadonlySet<string> = new Set([
  'page change',
  'site expansion',
  'public signal',
  'release',
])
const SOURCES: ReadonlySet<string> = new Set([
  'Internet Archive',
  'Archived sitemap',
  'Hacker News',
  'Public feed',
  'GitHub Releases',
  'Changelog feed',
])
const EVIDENCE: ReadonlySet<string> = new Set([
  'dated capture',
  'self-reported',
  'public post',
  'published feed',
  'published release',
])
const CHANGE_FIELDS: ReadonlySet<string> = new Set<ChangeField>([
  'title',
  'headline',
  'price',
  'packaging',
  'first capture',
])

const isGrowthEvent = (value: unknown): value is GrowthEvent =>
  isRecord(value) &&
  isString(value.id) &&
  isString(value.date) &&
  isString(value.label) &&
  isString(value.type) &&
  TYPES.has(value.type) &&
  isString(value.title) &&
  isString(value.detail) &&
  isString(value.source) &&
  SOURCES.has(value.source) &&
  isString(value.sourceUrl) &&
  isString(value.evidence) &&
  EVIDENCE.has(value.evidence) &&
  isString(value.note) &&
  (value.before === undefined || isString(value.before)) &&
  (value.after === undefined || isString(value.after)) &&
  (value.beforeUrl === undefined || isString(value.beforeUrl)) &&
  (value.afterUrl === undefined || isString(value.afterUrl)) &&
  (value.field === undefined || (isString(value.field) && CHANGE_FIELDS.has(value.field))) &&
  (value.packagingDiff === undefined ||
    (Array.isArray(value.packagingDiff) && value.packagingDiff.every(isPackagingDiffItem))) &&
  (value.tag === undefined || isString(value.tag))

/** Boundary check for `GET /api/growth`. */
export function isGrowthTimeline(value: unknown): value is GrowthTimeline {
  return (
    isRecord(value) &&
    isString(value.target) &&
    isRecord(value.period) &&
    isString(value.period.from) &&
    isString(value.period.to) &&
    isNumber(value.period.months) &&
    isRecord(value.coverage) &&
    isNumber(value.coverage.sampled) &&
    isNumber(value.coverage.listed) &&
    value.coverage.strategy === 'adaptive' &&
    Array.isArray(value.events) &&
    value.events.every(isGrowthEvent) &&
    isRecord(value.counts) &&
    isNumber(value.counts.pageChanges) &&
    isNumber(value.counts.siteAdditions) &&
    isNumber(value.counts.publicSignals) &&
    isNumber(value.counts.releases) &&
    isRecord(value.sources) &&
    typeof value.sources.page === 'boolean' &&
    typeof value.sources.site === 'boolean' &&
    typeof value.sources.publicSignals === 'boolean' &&
    typeof value.sources.feeds === 'boolean' &&
    (value.sources.releases === undefined || typeof value.sources.releases === 'boolean') &&
    value.sources.ads === 'manual' &&
    Array.isArray(value.caveats) &&
    value.caveats.every(isString) &&
    isString(value.checkedAt)
  )
}
