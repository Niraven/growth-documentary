/**
 * Side-by-side Category Battle / Competitor Compare orchestrator.
 *
 * Resolves 2–3 public targets in parallel, preserves per-target errors cleanly
 * when at least one target succeeds, and derives the shared CategoryBattle
 * using `shared/battle.ts`.
 */

import {
  buildCategoryBattle,
  type BattleSlot,
  type CompareResponse,
  type CompareTargetResult,
} from '../shared/battle.js'
import { monthlyPrices } from '../shared/compare.js'
import { assessCoverage } from '../shared/coverage.js'
import { buildGrowthTimeline } from '../shared/growth.js'
import type { Timeline } from '../shared/timeline.js'
import { TimelineError } from './archive.js'
import { buildTimeline, normaliseTarget, type BuildOptions } from './core.js'
import { buildFeedSignals } from './feeds.js'
import { buildReleasesSignal } from './releases.js'
import type { SignalOptions } from './signal-http.js'
import { buildSiteInfo } from './site.js'
import { buildSources } from './sources.js'

export type CompareDeps = {
  resolveTimeline?: (target: string) => Promise<Timeline>
  buildSiteInfo?: typeof buildSiteInfo
  buildSources?: typeof buildSources
  buildFeedSignals?: typeof buildFeedSignals
  buildReleasesSignal?: typeof buildReleasesSignal
  buildOptions?: BuildOptions
  signals?: SignalOptions
}

export type ParsedCompareTarget = {
  input: string
  url: URL
  target: string
}

const SLOTS: readonly BattleSlot[] = ['a', 'b', 'c']

const money = (value: number): string =>
  Number.isInteger(value) ? `$${value.toLocaleString('en-US')}` : `$${value.toFixed(2)}`

const formatMonthlyRange = (prices: string[]): string | null => {
  const values = monthlyPrices(prices)
  if (values.length === 0) return null
  const min = values[0]!
  const max = values[values.length - 1]!
  return min === max ? `${money(min)}/mo` : `${money(min)}–${money(max)}/mo`
}

/** Validate 2–3 distinct public URLs before performing any network I/O. */
export function parseCompareUrls(rawUrls: string[]): ParsedCompareTarget[] {
  const cleaned = rawUrls.map((entry) => entry.trim()).filter(Boolean)
  if (cleaned.length < 2) {
    throw new TimelineError(
      'Pass 2 or 3 comma-separated URLs to compare, e.g. ?urls=basecamp.com/pricing,linear.app/pricing',
      400,
    )
  }
  if (cleaned.length > 3) {
    throw new TimelineError('Compare at most 3 pages at once', 400)
  }

  const parsed: ParsedCompareTarget[] = []
  const seen = new Set<string>()
  for (const input of cleaned) {
    const url = normaliseTarget(input)
    if (seen.has(url.href)) {
      throw new TimelineError('Pass distinct pages to compare', 400)
    }
    seen.add(url.href)
    parsed.push({ input, url, target: `${url.hostname}${url.pathname}` })
  }
  return parsed
}

export async function buildCompareReport(
  rawUrls: string[],
  deps: CompareDeps = {},
): Promise<CompareResponse> {
  const parsed = parseCompareUrls(rawUrls)
  const buildOptions = deps.buildOptions ?? {}
  const signals = deps.signals ?? {}
  const resolve =
    deps.resolveTimeline ?? ((target: string) => buildTimeline(target, buildOptions))
  const getSite = deps.buildSiteInfo ?? buildSiteInfo
  const getSources = deps.buildSources ?? buildSources
  const getFeeds = deps.buildFeedSignals ?? buildFeedSignals
  const getReleases = deps.buildReleasesSignal ?? buildReleasesSignal

  const targets: CompareTargetResult[] = await Promise.all(
    parsed.map(async (entry, index): Promise<CompareTargetResult> => {
      const slot = SLOTS[index]!
      try {
        const timeline = await resolve(entry.input)
        const [site, sources, feeds, releases] = await Promise.all([
          getSite(entry.input, {
            fetchImpl: buildOptions.fetchImpl,
            timeoutMs: buildOptions.timeoutMs,
          }).catch(() => null),
          getSources(entry.input, {
            fetchImpl: buildOptions.fetchImpl,
            timeoutMs: buildOptions.timeoutMs,
          }).catch(() => null),
          getFeeds(entry.input, signals).catch(() => null),
          getReleases(entry.input, signals).catch(() => null),
        ])

        const growth = buildGrowthTimeline(timeline, site, sources, feeds, releases)
        const coverage = assessCoverage({
          pageHistory: timeline.captures.length > 0,
          siteMap: Boolean(site?.sitemapUrl),
          publicSignals: sources?.mentions.status === 'read',
          feeds: feeds?.status === 'read',
          releases: releases?.status === 'read',
          sampled: timeline.coverage.sampled,
          listed: timeline.coverage.available,
        })
        const newest = [...timeline.captures].sort((a, b) => a.ts.localeCompare(b.ts)).pop() ?? null

        return {
          status: 'ok',
          slot,
          input: entry.input,
          target: `${timeline.domain}${timeline.path}`,
          timeline,
          growth,
          coverage,
          latestPackaging: newest?.packaging ?? null,
          latestMonthlyRange: newest ? formatMonthlyRange(newest.prices) : null,
          latestHeadline: newest?.h1.trim() || null,
        }
      } catch (error) {
        if (error instanceof TimelineError) {
          return {
            status: 'error',
            slot,
            input: entry.input,
            target: entry.target,
            error: error.message,
            httpStatus: error.status,
          }
        }
        return {
          status: 'error',
          slot,
          input: entry.input,
          target: entry.target,
          error: 'Could not read that target',
          httpStatus: 502,
        }
      }
    }),
  )

  const okCount = targets.filter((target) => target.status === 'ok').length
  if (okCount === 0) {
    const first = targets[0]!
    if (first.status === 'error') {
      throw new TimelineError(first.error, first.httpStatus)
    }
  }

  return {
    targets,
    battle: buildCategoryBattle(targets),
    checkedAt: new Date().toISOString(),
  }
}
