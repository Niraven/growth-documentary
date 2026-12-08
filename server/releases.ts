/**
 * Verifiable Product Velocity Lane: public GitHub Releases Atom feeds and
 * same-origin public Changelog RSS/Atom feeds.
 *
 * Uses the same DNS-pinned, private-IP-blocking, robots.txt-respecting HTTP
 * primitives as `server/feeds.ts` and `server/jobs.ts`. Never fakes zero.
 */

import type { ReleaseEntry, ReleaseProvider, ReleasesSignal } from '../shared/signals.js'
import { normaliseTarget } from './core.js'
import { parseFeed } from './feeds.js'
import {
  budget,
  htmlLinks,
  publicPage,
  requestPublic,
  webUrl,
  type SignalOptions,
} from './signal-http.js'

const RESERVED_GH_OWNERS = new Set([
  'topics',
  'sponsors',
  'features',
  'pricing',
  'login',
  'signup',
  'orgs',
  'marketplace',
  'explore',
  'about',
  'settings',
  'issues',
  'pulls',
  'blog',
  'security',
  'enterprise',
  'team',
  'customer-stories',
  'readme',
  'collections',
  'events',
  'apps',
  'notifications',
  'new',
  'search',
  'site',
  'contact',
  'solutions',
  'resources',
])

const RESERVED_GH_REPOS = new Set([
  'followers',
  'following',
  'repositories',
  'projects',
  'packages',
  'stars',
  'sponsors',
])

const GH_SEGMENT = /^[a-z0-9_.-]{1,100}$/i
const CHANGELOG_HINT = /(?:changelog|release|update)/i
const CHANGELOG_PROBES = [
  '/changelog.xml',
  '/changelog/rss.xml',
  '/changelog/feed',
  '/releases.xml',
  '/releases/feed',
]

export type DiscoveredGitHubRepo = {
  owner: string
  repo: string
  repoUrl: string
  atomUrl: string
}

/**
 * Scan HTML `<a>` links for a public `https://github.com/<owner>/<repo>` link.
 * Strict host and 2-segment check; skips reserved GitHub top-level paths.
 */
export function discoverGitHubRepo(html: string, base: URL): DiscoveredGitHubRepo | null {
  for (const { tag, attrs } of htmlLinks(html)) {
    if (tag !== 'a' || !attrs.href) continue
    const url = webUrl(attrs.href, base)
    if (!url || url.hostname.toLowerCase() !== 'github.com') continue
    const segments = url.pathname.split('/').filter(Boolean)
    if (segments.length < 2) continue
    const owner = segments[0]!
    const rawRepo = segments[1]!.replace(/\.git$/i, '')
    if (RESERVED_GH_OWNERS.has(owner.toLowerCase())) continue
    if (RESERVED_GH_REPOS.has(rawRepo.toLowerCase())) continue
    if (!GH_SEGMENT.test(owner) || !GH_SEGMENT.test(rawRepo)) continue
    // If there are extra segments, accept root repo or releases/blob/tree pages, skip arbitrary non-repo paths like /orgs/x/people
    if (segments.length > 2 && !/^(?:releases|tags|tree|blob|issues|discussions|wiki)$/i.test(segments[2]!)) {
      continue
    }
    const repoUrl = `https://github.com/${owner}/${rawRepo}`
    return {
      owner,
      repo: rawRepo,
      repoUrl,
      atomUrl: `${repoUrl}/releases.atom`,
    }
  }
  return null
}

/**
 * Discover same-origin changelog RSS/Atom feeds via `<link rel="alternate">`
 * hints plus bounded probe paths (capped at 3 URLs total).
 */
export function discoverChangelogFeeds(html: string, base: URL): string[] {
  const candidates: string[] = []
  for (const { tag, attrs } of htmlLinks(html)) {
    if (tag !== 'link') continue
    if (!attrs.rel?.toLowerCase().split(/\s+/).includes('alternate')) continue
    if (!/^(application\/(rss|atom)\+xml)(?:\s*;|$)/i.test(attrs.type ?? '')) continue
    const hint = `${attrs.href ?? ''} ${attrs.title ?? ''}`
    if (!CHANGELOG_HINT.test(hint)) continue
    const url = webUrl(attrs.href ?? '', base)
    if (url && url.origin === base.origin) candidates.push(url.href)
  }
  for (const path of CHANGELOG_PROBES) {
    candidates.push(new URL(path, base.origin).href)
  }
  return Array.from(new Set(candidates)).slice(0, 3)
}

/** Extract a release version/tag string from a GitHub release URL or title. */
export function extractReleaseTag(title: string, url: string): string | null {
  const urlMatch = /\/releases\/tag\/([^/?#]+)/i.exec(url)
  if (urlMatch?.[1]) {
    try {
      return decodeURIComponent(urlMatch[1]).slice(0, 64)
    } catch {
      return urlMatch[1].slice(0, 64)
    }
  }
  const titleMatch = /\b(v?\d+\.\d+(?:\.\d+)?(?:[-+][a-z0-9.-]+)?)\b/i.exec(title)
  return titleMatch ? titleMatch[1]!.slice(0, 64) : null
}

const isNotFound = (error: unknown): boolean =>
  error instanceof Error && /^HTTP (404|410)$/.test(error.message)

export async function buildReleasesSignal(
  rawTarget: string,
  options: SignalOptions = {},
): Promise<ReleasesSignal> {
  const target = normaliseTarget(rawTarget)
  const rootUrl = new URL('/', target.origin)
  const checkedAt = new Date().toISOString()

  const unavailable = (
    repoUrl: string | null = null,
    feedUrl: string | null = null,
  ): ReleasesSignal => ({
    status: 'unavailable',
    provider: null,
    repoUrl,
    feedUrl,
    entries: [],
    note: 'Could not read GitHub releases or a public changelog feed. This lane is unread, not zero.',
    checkedAt,
  })

  try {
    return await budget(options, async (signal) => {
      const html = await publicPage(rootUrl, options, signal)
      const gh = discoverGitHubRepo(html, rootUrl)
      const changelogUrls = discoverChangelogFeeds(html, rootUrl)

      let ghEntries: ReleaseEntry[] = []
      let ghRead = false
      let ghHardError = false

      const ghTask = async () => {
        if (!gh) return
        try {
          const xml = await requestPublic(new URL(gh.atomUrl), options, signal)
          const parsed = parseFeed(xml, new URL(gh.atomUrl))
          ghEntries = parsed.map((entry) => ({
            ...entry,
            tag: extractReleaseTag(entry.title, entry.url),
            provider: 'GitHub Releases' as const,
          }))
          ghRead = true
        } catch (error) {
          if (!isNotFound(error)) ghHardError = true
        }
      }

      let changelogEntries: ReleaseEntry[] = []
      let changelogFeedUrl: string | null = null
      let changelogRead = false
      let changelogHardError = false

      const changelogTask = async () => {
        const results = await Promise.allSettled(
          changelogUrls.map(async (feedUrl) => {
            const xml = await publicPage(new URL(feedUrl), options, signal)
            const parsed = parseFeed(xml, new URL(feedUrl))
            return { feedUrl, parsed }
          }),
        )
        for (const result of results) {
          if (result.status === 'fulfilled') {
            changelogRead = true
            if (!changelogFeedUrl) changelogFeedUrl = result.value.feedUrl
            changelogEntries.push(
              ...result.value.parsed.map((entry) => ({
                ...entry,
                tag: extractReleaseTag(entry.title, entry.url),
                provider: 'Changelog feed' as const,
              })),
            )
          } else if (!isNotFound(result.reason)) {
            changelogHardError = true
          }
        }
      }

      await Promise.all([ghTask(), changelogTask()])

      const combined = [...ghEntries, ...changelogEntries]
      const seen = new Set<string>()
      const deduped = combined
        .filter((entry) => {
          const key = entry.url.trim().toLowerCase().replace(/\/+$/, '')
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
        .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
        .slice(0, 30)

      if (deduped.length > 0) {
        const hasGh = deduped.some((e) => e.provider === 'GitHub Releases')
        const hasCl = deduped.some((e) => e.provider === 'Changelog feed')
        const provider: ReleaseProvider | 'mixed' =
          hasGh && hasCl ? 'mixed' : hasGh ? 'GitHub Releases' : 'Changelog feed'
        const sources: string[] = []
        if (hasGh && gh) sources.push(`GitHub Releases (${gh.owner}/${gh.repo})`)
        if (hasCl) sources.push('public changelog feed')
        return {
          status: 'read',
          provider,
          repoUrl: gh?.repoUrl ?? null,
          feedUrl: changelogFeedUrl ?? (ghRead ? gh?.atomUrl ?? null : null),
          entries: deduped,
          note: `Read ${deduped.length} dated release entr${deduped.length === 1 ? 'y' : 'ies'} from ${sources.join(' and ')}; up to 30 entries.`,
          checkedAt,
        }
      }

      if (ghHardError || (changelogHardError && !ghRead && !changelogRead)) {
        return unavailable(gh?.repoUrl ?? null, changelogFeedUrl)
      }

      return {
        status: 'empty',
        provider: ghRead ? 'GitHub Releases' : changelogRead ? 'Changelog feed' : null,
        repoUrl: gh?.repoUrl ?? null,
        feedUrl: changelogFeedUrl,
        entries: [],
        note: 'No linked GitHub repository or public changelog feed was detected; this does not mean nothing shipped.',
        checkedAt,
      }
    })
  } catch {
    return unavailable()
  }
}
