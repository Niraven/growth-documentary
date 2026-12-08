import { describe, expect, it } from 'vitest'
import type { FetchLike } from '../server/archive.js'
import {
  buildReleasesSignal,
  discoverChangelogFeeds,
  discoverGitHubRepo,
  extractReleaseTag,
} from '../server/releases.js'
import { buildGrowthTimeline, isGrowthTimeline } from '../shared/growth.js'
import { isReleasesSignal, isSignalsReport } from '../shared/signals.js'
import type { Timeline } from '../shared/timeline.js'

const lookupImpl = async () => [{ address: '8.8.8.8', family: 4 }]

function fixture(pages: Record<string, { status?: number; text: string }>): FetchLike {
  return async (url) => {
    const entry = pages[url]
    const status = entry ? (entry.status ?? 200) : 404
    const text = entry?.text ?? ''
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => text,
      json: async () => ({}),
      headers: { get: () => null },
    }
  }
}

const GH_ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Release notes from acme</title>
  <entry>
    <title>v2.4.0 - Faster sync</title>
    <link rel="alternate" type="text/html" href="https://github.com/acme/app/releases/tag/v2.4.0"/>
    <updated>2025-10-12T10:00:00Z</updated>
    <content>Synced 2x faster.</content>
  </entry>
  <entry>
    <title>v2.3.0</title>
    <link rel="alternate" type="text/html" href="https://github.com/acme/app/releases/tag/v2.3.0"/>
    <updated>2025-09-01T08:00:00Z</updated>
    <content>Initial support.</content>
  </entry>
</feed>`

const CHANGELOG_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Acme Changelog</title>
  <item>
    <title>Release 2.5.0: Team permissions</title>
    <link>https://acme.test.example.com/changelog/2-5-0</link>
    <pubDate>Thu, 20 Nov 2025 00:00:00 GMT</pubDate>
    <description>Role-based permissions shipped.</description>
  </item>
</channel></rss>`

describe('releases discovery helpers', () => {
  it('discovers public GitHub repos and skips reserved non-repo paths', () => {
    const base = new URL('https://example.com/')
    expect(
      discoverGitHubRepo(
        '<a href="https://github.com/topics/saas">Topics</a><a href="https://github.com/sponsors/acme">Sponsor</a><a href="https://github.com/acme/widget.git">GitHub</a>',
        base,
      ),
    ).toEqual({
      owner: 'acme',
      repo: 'widget',
      repoUrl: 'https://github.com/acme/widget',
      atomUrl: 'https://github.com/acme/widget/releases.atom',
    })

    expect(discoverGitHubRepo('<a href="https://gitlab.com/acme/widget">GitLab</a>', base)).toBeNull()
    expect(discoverGitHubRepo('<a href="https://github.com/pricing">Pricing</a>', base)).toBeNull()
  })

  it('discovers same-origin changelog feeds and caps at 3', () => {
    const base = new URL('https://example.com/')
    const feeds = discoverChangelogFeeds(
      `<link rel="alternate" type="application/rss+xml" title="Product Changelog" href="/updates/rss.xml">
       <link rel="alternate" type="application/atom+xml" title="Changelog" href="https://other.com/changelog.xml">`,
      base,
    )
    expect(feeds).toHaveLength(3)
    expect(feeds[0]).toBe('https://example.com/updates/rss.xml')
    expect(feeds.every((u) => u.startsWith('https://example.com/'))).toBe(true)
  })

  it('extracts tags from GitHub release URLs and versioned titles', () => {
    expect(extractReleaseTag('Big update', 'https://github.com/acme/app/releases/tag/v1.9.2')).toBe(
      'v1.9.2',
    )
    expect(extractReleaseTag('Release 2.5.0-beta.1 is live', 'https://example.com/changelog/1')).toBe(
      '2.5.0-beta.1',
    )
    expect(extractReleaseTag('Spring improvements', 'https://example.com/changelog/spring')).toBeNull()
  })
})

describe('buildReleasesSignal', () => {
  it('reads both GitHub Releases Atom and Changelog RSS from the site root even for subpath targets', async () => {
    const fetchImpl = fixture({
      'https://acme.test.example.com/': {
        text: `
          <head><link rel="alternate" type="application/rss+xml" title="Changelog" href="/changelog.xml"></head>
          <body><a href="https://github.com/acme/app">GitHub</a></body>
        `,
      },
      'https://github.com/acme/app/releases.atom': { text: GH_ATOM },
      'https://acme.test.example.com/changelog.xml': { text: CHANGELOG_RSS },
    })

    const result = await buildReleasesSignal('acme.test.example.com/pricing', {
      fetchImpl,
      lookupImpl,
    })

    expect(isReleasesSignal(result)).toBe(true)
    expect(result.status).toBe('read')
    expect(result.provider).toBe('mixed')
    expect(result.repoUrl).toBe('https://github.com/acme/app')
    expect(result.feedUrl).toBe('https://acme.test.example.com/changelog.xml')
    expect(result.entries).toHaveLength(3)
    expect(result.entries[0]).toMatchObject({
      title: 'Release 2.5.0: Team permissions',
      provider: 'Changelog feed',
      tag: '2.5.0',
    })
    expect(result.entries[1]).toMatchObject({
      title: 'v2.4.0 - Faster sync',
      provider: 'GitHub Releases',
      tag: 'v2.4.0',
    })

    const report: Timeline = {
      domain: 'acme.test.example.com',
      path: '/pricing',
      captures: [
        {
          ts: '20250101000000',
          label: '1 Jan 2025',
          title: 'Pricing',
          h1: 'Plans',
          prices: ['$10/mo'],
          url: 'https://web.archive.org/web/20250101000000/https://acme.test.example.com/pricing',
        },
      ],
      changes: [],
      coverage: {
        from: '20250101000000',
        to: '20250101000000',
        months: 1,
        sampled: 1,
        available: 1,
        strategy: 'adaptive',
      },
      checkedAt: '2026-01-01T00:00:00Z',
    }

    const growth = buildGrowthTimeline(
      report,
      null,
      null,
      {
        status: 'read',
        entries: [
          {
            title: 'Duplicate changelog entry',
            url: 'https://acme.test.example.com/changelog/2-5-0/',
            publishedAt: '2025-11-20T00:00:00.000Z',
            summary: 'Already in blog feed',
          },
        ],
        note: 'read',
        checkedAt: '2026-01-01T00:00:00Z',
      },
      result,
    )
    expect(isGrowthTimeline(growth)).toBe(true)
    expect(growth.sources.releases).toBe(true)
    // 1 from feeds + 2 non-duplicate from GitHub Releases = 3 total
    expect(growth.counts.releases).toBe(3)
    const ghEvent = growth.events.find((e) => e.source === 'GitHub Releases')
    expect(ghEvent?.evidence).toBe('published release')
    expect(ghEvent?.tag).toBe('v2.4.0')
  })

  it('returns empty (not fake zero) when homepage reads cleanly with no repo and 404 probes', async () => {
    const fetchImpl = fixture({
      'https://example.com/': { text: '<html><body><h1>Hello</h1></body></html>' },
    })
    const result = await buildReleasesSignal('example.com', { fetchImpl, lookupImpl })
    expect(result.status).toBe('empty')
    expect(result.entries).toEqual([])
    expect(result.note).toContain('does not mean nothing shipped')
  })

  it('returns unavailable when upstream errors or returns 503', async () => {
    const fetchImpl = fixture({
      'https://example.com/': { text: '<a href="https://github.com/acme/app">GitHub</a>' },
      'https://github.com/acme/app/releases.atom': { status: 503, text: '' },
    })
    const result = await buildReleasesSignal('example.com', { fetchImpl, lookupImpl })
    expect(result.status).toBe('unavailable')
    expect(result.note).toContain('unread, not zero')
  })

  it('rejects private DNS before making any network request', async () => {
    let calls = 0
    const fetchImpl: FetchLike = async () => {
      calls += 1
      throw new Error('should not fetch')
    }
    const result = await buildReleasesSignal('example.com', {
      fetchImpl,
      lookupImpl: async () => [{ address: '127.0.0.1', family: 4 }],
    })
    expect(result.status).toBe('unavailable')
    expect(calls).toBe(0)
  })

  it('validates SignalsReport with and without releases for backward compatibility', () => {
    const base = {
      domain: 'example.com',
      checkedAt: '2026-01-01T00:00:00Z',
      feeds: { status: 'empty', entries: [], note: '', checkedAt: '2026-01-01T00:00:00Z' },
      jobs: {
        status: 'empty',
        provider: null,
        boardUrl: null,
        openRoles: null,
        roles: [],
        note: '',
        checkedAt: '2026-01-01T00:00:00Z',
      },
    }
    expect(isSignalsReport(base)).toBe(true)
    expect(
      isSignalsReport({
        ...base,
        releases: {
          status: 'empty',
          provider: null,
          repoUrl: null,
          feedUrl: null,
          entries: [],
          note: '',
          checkedAt: '2026-01-01T00:00:00Z',
        },
      }),
    ).toBe(true)
    expect(isSignalsReport({ ...base, releases: { status: 'bad' } })).toBe(false)
  })
})
