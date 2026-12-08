import { describe, expect, it } from 'vitest'
import { TimelineError } from '../server/archive'
import { extractCapture } from '../server/core'
import { handleMcpMessage, MCP_VERSION, type McpDeps } from '../server/mcp'
import { extractPackaging } from '../server/packaging'
import type { LiveCheck, Timeline } from '../shared/timeline'

const captureA = extractCapture(
  '<title>Acme Pricing</title><h1>Old headline</h1><h2>Free</h2><p>$0/mo</p><h2>Pro</h2><p>$10/mo</p>',
  '20250101000000',
  'https://web.archive.org/web/20250101000000/https://acme.com/pricing',
)

const sampleTimeline: Timeline = {
  domain: 'acme.com',
  path: '/pricing',
  captures: [captureA],
  changes: [
    {
      ts: captureA.ts,
      label: captureA.label,
      field: 'first capture',
      before: '',
      after: captureA.title,
      url: captureA.url,
    },
  ],
  coverage: {
    from: captureA.ts,
    to: captureA.ts,
    months: 1,
    sampled: 1,
    available: 1,
    strategy: 'adaptive',
  },
  checkedAt: '2026-01-01T00:00:00.000Z',
}

const sampleLive: LiveCheck = {
  domain: 'acme.com',
  path: '/pricing',
  fetchedAt: '2026-02-01T00:00:00.000Z',
  finalUrl: 'https://acme.com/pricing',
  title: 'Acme Pricing',
  h1: 'New headline',
  prices: ['$20/mo'],
  robots: 'allowed',
  packaging: extractPackaging(
    '<title>Acme Pricing</title><h1>New headline</h1><h2>Pro</h2><p>$20/mo</p><h2>Enterprise</h2><button>Contact sales</button>',
    'https://acme.com/pricing',
  ),
}

const deps: McpDeps = {
  buildTimeline: async () => sampleTimeline,
  buildSiteInfo: async () => ({
    domain: 'acme.com',
    sitemapUrl: null,
    archivedAt: null,
    pages: 0,
    dated: 0,
    months: [],
    children: 0,
    note: 'none',
  }),
  buildSources: async () => ({
    domain: 'acme.com',
    checkedAt: '2026-01-01T00:00:00.000Z',
    mentions: {
      provider: 'Hacker News',
      status: 'empty',
      total: 0,
      truncated: false,
      months: [],
      stories: [],
      note: 'empty',
      checkedAt: '2026-01-01T00:00:00.000Z',
    },
    archives: {
      provider: 'Arquivo.pt',
      status: 'empty',
      count: 0,
      first: null,
      last: null,
      captures: [],
      note: 'empty',
      checkedAt: '2026-01-01T00:00:00.000Z',
    },
  }),
  buildFeedSignals: async () => ({
    status: 'empty',
    entries: [],
    note: 'empty',
    checkedAt: '2026-01-01T00:00:00.000Z',
  }),
  buildReleasesSignal: async () => ({
    status: 'empty',
    provider: null,
    repoUrl: null,
    feedUrl: null,
    entries: [],
    note: 'empty',
    checkedAt: '2026-01-01T00:00:00.000Z',
  }),
  fetchLive: async () => sampleLive,
}

describe('MCP stdio server (handleMcpMessage)', () => {
  it('handles initialize, notifications/initialized, ping, and tools/list with exactly 2 tools', async () => {
    const init = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26' },
    })
    expect(init).toMatchObject({
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: '2025-03-26',
        serverInfo: { name: 'growth-documentary', version: MCP_VERSION },
      },
    })

    expect(
      await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    ).toBeNull()

    expect(await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'ping' })).toEqual({
      jsonrpc: '2.0',
      id: 2,
      result: {},
    })

    const list = (await handleMcpMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/list',
    })) as { result: { tools: Array<{ name: string }> } }
    expect(list.result.tools).toHaveLength(2)
    expect(list.result.tools.map((t) => t.name)).toEqual([
      'growth_timeline',
      'growth_check_live',
    ])
  })

  it('executes growth_timeline and returns structured timeline, growth, coverage, and brief', async () => {
    const reply = (await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'growth_timeline',
          arguments: { url: 'acme.com/pricing', format: 'markdown', max_captures: 6 },
        },
      },
      deps,
    )) as {
      result: {
        content: Array<{ type: string; text: string }>
        structuredContent: {
          timeline: Timeline
          growth: { target: string }
          coverage: { level: string }
          brief: { sampled: number }
        }
      }
    }

    expect(reply.result.content[0].text).toContain('acme.com/pricing — public growth timeline')
    expect(reply.result.structuredContent.timeline.domain).toBe('acme.com')
    expect(reply.result.structuredContent.growth.target).toBe('acme.com/pricing')
    expect(reply.result.structuredContent.coverage.level).toBe('limited')
    expect(reply.result.structuredContent.brief.sampled).toBe(1)
  })

  it('executes growth_check_live with latest-archive diff and honest caveat', async () => {
    const reply = (await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'growth_check_live',
          arguments: { url: 'acme.com/pricing', compare_latest_archive: true },
        },
      },
      deps,
    )) as {
      result: {
        content: Array<{ text: string }>
        structuredContent: {
          changedFields: string[]
          packagingDiff: { changed: boolean; items: unknown[] }
          note: string
        }
      }
    }

    expect(reply.result.structuredContent.changedFields).toEqual([
      'headline',
      'price',
      'packaging',
    ])
    expect(reply.result.structuredContent.packagingDiff.changed).toBe(true)
    expect(reply.result.structuredContent.note).toContain('not a dated archive change')
    expect(reply.result.content[0].text).toContain('not a dated archive change')
  })

  it('returns tool isError on failure and proper JSON-RPC errors on malformed requests', async () => {
    const fail = (await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: { name: 'growth_check_live', arguments: { url: 'acme.com/pricing' } },
      },
      {
        ...deps,
        fetchLive: async () => {
          throw new TimelineError('robots.txt asks this tool not to read that page', 403)
        },
      },
    )) as { result: { isError: boolean; content: Array<{ text: string }> } }
    expect(fail.result.isError).toBe(true)
    expect(fail.result.content[0].text).toContain('robots.txt')

    const unknownTool = (await handleMcpMessage({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'nope', arguments: {} },
    })) as { result: { isError: boolean } }
    expect(unknownTool.result.isError).toBe(true)

    const unknownMethod = (await handleMcpMessage({
      jsonrpc: '2.0',
      id: 8,
      method: 'resources/list',
    })) as { error: { code: number } }
    expect(unknownMethod.error.code).toBe(-32601)

    const malformed = (await handleMcpMessage({ bogus: true })) as { error: { code: number } }
    expect(malformed.error.code).toBe(-32600)
  })
})
