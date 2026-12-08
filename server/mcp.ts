/**
 * Ultra-thin 2-tool stdio MCP server (pure JSON-RPC 2.0, zero SDK dependencies).
 *
 * Tools:
 *   1. growth_timeline   — dated archive timeline + context lanes + coverage + brief
 *   2. growth_check_live — robots-compliant live read + optional latest-archive diff
 *
 * Strictly never writes logs to stdout; stdout is reserved for JSON-RPC frames.
 */

import { createInterface } from 'node:readline'
import { assessCoverage } from '../shared/coverage.js'
import { buildGrowthTimeline, growthMarkdown } from '../shared/growth.js'
import { buildGrowthBrief } from '../shared/growthBrief.js'
import { diffPackaging } from '../shared/packaging.js'
import { compareSnapshot, type Capture } from '../shared/timeline.js'
import { buildTimeline, normaliseTarget } from './core.js'
import { buildFeedSignals } from './feeds.js'
import { fetchLive } from './live.js'
import { buildReleasesSignal } from './releases.js'
import { buildSiteInfo } from './site.js'
import { buildSources } from './sources.js'

export const MCP_VERSION = '1.0.0'
const DEFAULT_PROTOCOL_VERSION = '2025-03-26'

export type McpDeps = {
  buildTimeline?: typeof buildTimeline
  buildSiteInfo?: typeof buildSiteInfo
  buildSources?: typeof buildSources
  buildFeedSignals?: typeof buildFeedSignals
  buildReleasesSignal?: typeof buildReleasesSignal
  fetchLive?: typeof fetchLive
}

const TOOLS = [
  {
    name: 'growth_timeline',
    description:
      'Build a dated, sourced public growth timeline for a URL using Wayback captures (with packaging receipts), archived sitemap, Hacker News, public feeds, and GitHub Releases / Changelog feeds.',
    inputSchema: {
      type: 'object',
      required: ['url'],
      properties: {
        url: { type: 'string', description: 'Public domain or page URL, e.g. linear.app/pricing' },
        format: {
          type: 'string',
          enum: ['json', 'markdown'],
          description: 'Output text format (default: markdown)',
        },
        max_captures: {
          type: 'integer',
          minimum: 2,
          maximum: 24,
          description: 'Maximum Wayback captures to sample (2–24)',
        },
      },
    },
  },
  {
    name: 'growth_check_live',
    description:
      'Perform a robots.txt-compliant live read of a public page (including structured packaging signals) and optionally compare it against the latest Wayback Machine capture.',
    inputSchema: {
      type: 'object',
      required: ['url'],
      properties: {
        url: { type: 'string', description: 'Public domain or page URL, e.g. linear.app/pricing' },
        compare_latest_archive: {
          type: 'boolean',
          description: 'Compare live page against the latest Wayback capture (default: true)',
        },
      },
    },
  },
] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const jsonRpcResult = (id: unknown, result: Record<string, unknown>) => ({
  jsonrpc: '2.0',
  id,
  result,
})

const jsonRpcError = (id: unknown, code: number, message: string) => ({
  jsonrpc: '2.0',
  id: id ?? null,
  error: { code, message },
})

const toolError = (message: string) => ({
  isError: true,
  content: [{ type: 'text', text: message }],
})

export async function handleMcpMessage(
  raw: unknown,
  deps: McpDeps = {},
): Promise<Record<string, unknown> | null> {
  if (!isRecord(raw) || raw.jsonrpc !== '2.0' || typeof raw.method !== 'string') {
    return jsonRpcError(isRecord(raw) ? raw.id : null, -32600, 'Invalid Request')
  }

  const { id, method, params } = raw
  const hasId = Object.prototype.hasOwnProperty.call(raw, 'id') && id !== undefined

  if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
    return null
  }

  if (method === 'initialize') {
    const requestedVersion =
      isRecord(params) && typeof params.protocolVersion === 'string'
        ? params.protocolVersion
        : DEFAULT_PROTOCOL_VERSION
    return jsonRpcResult(id, {
      protocolVersion: requestedVersion,
      capabilities: { tools: {} },
      serverInfo: {
        name: 'growth-documentary',
        version: MCP_VERSION,
      },
    })
  }

  if (method === 'ping') {
    return jsonRpcResult(id, {})
  }

  if (method === 'tools/list') {
    return jsonRpcResult(id, { tools: TOOLS })
  }

  if (method === 'tools/call') {
    if (!isRecord(params) || typeof params.name !== 'string') {
      return jsonRpcError(id, -32602, 'Invalid params: expected { name, arguments }')
    }
    const toolName = params.name
    const args = isRecord(params.arguments) ? params.arguments : {}

    const getTimeline = deps.buildTimeline ?? buildTimeline
    const getSite = deps.buildSiteInfo ?? buildSiteInfo
    const getSources = deps.buildSources ?? buildSources
    const getFeeds = deps.buildFeedSignals ?? buildFeedSignals
    const getReleases = deps.buildReleasesSignal ?? buildReleasesSignal
    const getLive = deps.fetchLive ?? fetchLive

    if (toolName === 'growth_timeline') {
      if (typeof args.url !== 'string' || !args.url.trim()) {
        return jsonRpcResult(id, toolError('Missing required string argument: url'))
      }
      const format = args.format === 'json' ? 'json' : 'markdown'
      let maxCaptures: number | undefined
      if (args.max_captures !== undefined) {
        if (
          typeof args.max_captures !== 'number' ||
          !Number.isInteger(args.max_captures) ||
          args.max_captures < 2 ||
          args.max_captures > 24
        ) {
          return jsonRpcResult(
            id,
            toolError('Invalid argument max_captures: expected integer between 2 and 24'),
          )
        }
        maxCaptures = args.max_captures
      }

      try {
        normaliseTarget(args.url)
        const timeline = await getTimeline(args.url, maxCaptures ? { maxCaptures } : {})
        const [site, sources, feeds, releases] = await Promise.all([
          getSite(args.url).catch(() => null),
          getSources(args.url).catch(() => null),
          getFeeds(args.url).catch(() => null),
          getReleases(args.url).catch(() => null),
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
        const brief = buildGrowthBrief(timeline, growth)
        const structuredContent = { timeline, growth, coverage, brief }
        const text =
          format === 'json'
            ? JSON.stringify(structuredContent, null, 2)
            : growthMarkdown(growth)

        return jsonRpcResult(id, {
          content: [{ type: 'text', text }],
          structuredContent,
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return jsonRpcResult(id, toolError(message))
      }
    }

    if (toolName === 'growth_check_live') {
      if (typeof args.url !== 'string' || !args.url.trim()) {
        return jsonRpcResult(id, toolError('Missing required string argument: url'))
      }
      const compareLatestArchive =
        args.compare_latest_archive === undefined ? true : Boolean(args.compare_latest_archive)

      try {
        normaliseTarget(args.url)
        const live = await getLive(args.url)
        let latestArchive: Capture | null = null
        let archiveNote: string | null = null

        if (compareLatestArchive) {
          try {
            const timeline = await getTimeline(args.url, { maxCaptures: 4 })
            latestArchive =
              [...timeline.captures].sort((a, b) => a.ts.localeCompare(b.ts)).pop() ?? null
          } catch (error) {
            archiveNote = error instanceof Error ? error.message : String(error)
          }
        }

        const changedFields = latestArchive ? compareSnapshot(latestArchive, live) : []
        const packagingDiff = latestArchive
          ? diffPackaging(latestArchive.packaging, live.packaging)
          : { changed: false, items: [] }
        const note = 'Live vs archive comparison; not a dated archive change.'

        const structuredContent = {
          live,
          latestArchive,
          archiveNote,
          changedFields,
          packagingDiff,
          note,
        }

        const summaryLines = [
          `${live.domain}${live.path} — live check (${live.fetchedAt})`,
          `Final URL: ${live.finalUrl}`,
          `Title: ${live.title || '—'}`,
          `Headline: ${live.h1 || '—'}`,
          `Prices: ${live.prices.length > 0 ? live.prices.join(', ') : 'none observed'}`,
        ]
        if (latestArchive) {
          summaryLines.push(
            `Latest archive (${latestArchive.label}): ${changedFields.length > 0 ? `changed fields: ${changedFields.join(', ')}` : 'no comparable diff'}`,
          )
        } else if (compareLatestArchive && archiveNote) {
          summaryLines.push(`Latest archive unread: ${archiveNote}`)
        }
        summaryLines.push(note)

        return jsonRpcResult(id, {
          content: [{ type: 'text', text: summaryLines.join('\n') }],
          structuredContent,
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return jsonRpcResult(id, toolError(message))
      }
    }

    return jsonRpcResult(id, toolError(`Unknown tool: ${toolName}`))
  }

  if (!hasId) return null
  return jsonRpcError(id, -32601, `Method not found: ${method}`)
}

export function startMcpServer(deps: McpDeps = {}): void {
  const rl = createInterface({ input: process.stdin, crlfDelay: Number.POSITIVE_INFINITY })

  const sendLine = (payload: Record<string, unknown>) => {
    process.stdout.write(`${JSON.stringify(payload)}\n`)
  }

  rl.on('line', (line) => {
    const trimmed = line.trim()
    if (!trimmed) return
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      sendLine(jsonRpcError(null, -32700, 'Parse error'))
      return
    }
    void handleMcpMessage(parsed, deps).then((reply) => {
      if (reply) sendLine(reply)
    })
  })
}
