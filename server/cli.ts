/**
 * Agent-ready CLI for Growth Documentary.
 *
 * Subcommands:
 *   gd timeline <url> [--json | --markdown] [--max-captures <n>]
 *   gd compare <url1> <url2> [url3] [--json | --markdown]
 *   gd diff <url> [--json] [--snapshot <path>] [--save-snapshot <path>]
 *
 * Exit codes:
 *   0 = success (or no comparable diff in `diff` mode)
 *   2 = comparable diff detected in `diff` mode (watch/CI alert)
 *   1 = error (invalid URL, robots 403, network failure, bad flags)
 */

import { mkdir, readFile as fsReadFile, rename, writeFile as fsWriteFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { battleMarkdown } from '../shared/battle.js'
import { buildGrowthTimeline, growthMarkdown } from '../shared/growth.js'
import { diffPackaging, formatPackagingSummary } from '../shared/packaging.js'
import { compareSnapshot, isLiveCheck, type Capture, type LiveCheck } from '../shared/timeline.js'
import { buildCompareReport } from './compare.js'
import { buildTimeline, normaliseTarget } from './core.js'
import { buildFeedSignals } from './feeds.js'
import { fetchLive } from './live.js'
import { buildReleasesSignal } from './releases.js'
import { buildSiteInfo } from './site.js'
import { buildSources } from './sources.js'

export const CLI_VERSION = '1.0.0'

export type CliDeps = {
  buildTimeline?: typeof buildTimeline
  buildSiteInfo?: typeof buildSiteInfo
  buildSources?: typeof buildSources
  buildFeedSignals?: typeof buildFeedSignals
  buildReleasesSignal?: typeof buildReleasesSignal
  fetchLive?: typeof fetchLive
  buildCompare?: typeof buildCompareReport
  readFile?: (path: string) => Promise<string>
  writeFile?: (path: string, content: string) => Promise<void>
  stdout?: (text: string) => void
  stderr?: (text: string) => void
}

const USAGE = `growth-documentary v${CLI_VERSION} — dated public growth timelines from the command line

Usage:
  gd timeline <url> [--json | --markdown] [--max-captures <n>]
  gd compare <url1> <url2> [url3] [--json | --markdown]
  gd diff <url> [--json] [--snapshot <path>] [--save-snapshot <path>]
  gd --help | --version

Exit codes (gd diff):
  0  No comparable diff detected
  2  Diff detected (live page differs from archive/snapshot baseline)
  1  Error (invalid URL, robots.txt disallow, or unreachable target)
`

async function atomicWriteFile(filePath: string, content: string): Promise<void> {
  const dir = dirname(filePath)
  await mkdir(dir, { recursive: true })
  const tempPath = join(dir, `.gd-snapshot-${process.pid}-${Date.now()}.tmp`)
  await fsWriteFile(tempPath, content, 'utf8')
  await rename(tempPath, filePath)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

type DiffBaseline = Pick<Capture, 'title' | 'h1' | 'prices' | 'packaging'> & {
  source: 'snapshot' | 'archive'
  label: string
  url: string
}

export async function runCli(argv: string[], deps: CliDeps = {}): Promise<number> {
  const stdout = deps.stdout ?? ((text: string) => process.stdout.write(text))
  const stderr = deps.stderr ?? ((text: string) => process.stderr.write(text))
  const getTimeline = deps.buildTimeline ?? buildTimeline
  const getSite = deps.buildSiteInfo ?? buildSiteInfo
  const getSources = deps.buildSources ?? buildSources
  const getFeeds = deps.buildFeedSignals ?? buildFeedSignals
  const getReleases = deps.buildReleasesSignal ?? buildReleasesSignal
  const getLive = deps.fetchLive ?? fetchLive
  const getCompare = deps.buildCompare ?? buildCompareReport
  const read = deps.readFile ?? ((p: string) => fsReadFile(p, 'utf8'))
  const write = deps.writeFile ?? atomicWriteFile

  const args = argv.filter((arg) => arg.length > 0)
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h' || args[0] === 'help') {
    stdout(USAGE)
    return 0
  }
  if (args[0] === '--version' || args[0] === '-v' || args[0] === 'version') {
    stdout(`${CLI_VERSION}\n`)
    return 0
  }

  const command = args[0]
  const rest = args.slice(1)

  if (command === 'timeline') {
    let url = ''
    let format: 'markdown' | 'json' = 'markdown'
    let maxCaptures: number | undefined

    for (let i = 0; i < rest.length; i += 1) {
      const token = rest[i]!
      if (token === '--json') {
        format = 'json'
      } else if (token === '--markdown') {
        format = 'markdown'
      } else if (token === '--max-captures') {
        const next = rest[i + 1]
        const parsed = Number(next)
        if (!next || !Number.isInteger(parsed) || parsed < 2 || parsed > 40) {
          stderr('Invalid --max-captures value (expected integer between 2 and 40)\n')
          return 1
        }
        maxCaptures = parsed
        i += 1
      } else if (token.startsWith('--')) {
        stderr(`Unknown option: ${token}\n`)
        return 1
      } else if (!url) {
        url = token
      } else {
        stderr(`Unexpected argument: ${token}\n`)
        return 1
      }
    }

    if (!url) {
      stderr('Missing <url>. Usage: gd timeline <url> [--json | --markdown] [--max-captures <n>]\n')
      return 1
    }

    try {
      normaliseTarget(url)
      const timeline = await getTimeline(url, maxCaptures ? { maxCaptures } : {})
      const [site, sources, feeds, releases] = await Promise.all([
        getSite(url).catch(() => null),
        getSources(url).catch(() => null),
        getFeeds(url).catch(() => null),
        getReleases(url).catch(() => null),
      ])
      const growth = buildGrowthTimeline(timeline, site, sources, feeds, releases)
      stdout(format === 'json' ? `${JSON.stringify(growth, null, 2)}\n` : `${growthMarkdown(growth)}\n`)
      return 0
    } catch (error) {
      stderr(`Error: ${errorMessage(error)}\n`)
      return 1
    }
  }

  if (command === 'compare') {
    const urls: string[] = []
    let format: 'markdown' | 'json' = 'markdown'

    for (const token of rest) {
      if (token === '--json') format = 'json'
      else if (token === '--markdown') format = 'markdown'
      else if (token.startsWith('--')) {
        stderr(`Unknown option: ${token}\n`)
        return 1
      } else {
        urls.push(token)
      }
    }

    if (urls.length < 2 || urls.length > 3) {
      stderr('Usage: gd compare <url1> <url2> [url3] [--json | --markdown]\n')
      return 1
    }

    try {
      const response = await getCompare(urls, {
        resolveTimeline: (t) => getTimeline(t),
        buildSiteInfo: getSite,
        buildSources: getSources,
        buildFeedSignals: getFeeds,
        buildReleasesSignal: getReleases,
      })
      stdout(
        format === 'json' ? `${JSON.stringify(response, null, 2)}\n` : `${battleMarkdown(response)}\n`,
      )
      return 0
    } catch (error) {
      stderr(`Error: ${errorMessage(error)}\n`)
      return 1
    }
  }

  if (command === 'diff') {
    let url = ''
    let asJson = false
    let snapshotPath: string | null = null
    let saveSnapshotPath: string | null = null

    for (let i = 0; i < rest.length; i += 1) {
      const token = rest[i]!
      if (token === '--json') {
        asJson = true
      } else if (token === '--snapshot') {
        const next = rest[i + 1]
        if (!next) {
          stderr('Missing path after --snapshot\n')
          return 1
        }
        snapshotPath = next
        i += 1
      } else if (token === '--save-snapshot') {
        const next = rest[i + 1]
        if (!next) {
          stderr('Missing path after --save-snapshot\n')
          return 1
        }
        saveSnapshotPath = next
        i += 1
      } else if (token.startsWith('--')) {
        stderr(`Unknown option: ${token}\n`)
        return 1
      } else if (!url) {
        url = token
      } else {
        stderr(`Unexpected argument: ${token}\n`)
        return 1
      }
    }

    if (!url) {
      stderr('Missing <url>. Usage: gd diff <url> [--json] [--snapshot <path>] [--save-snapshot <path>]\n')
      return 1
    }

    try {
      normaliseTarget(url)
      const live: LiveCheck = await getLive(url)

      let baseline: DiffBaseline
      if (snapshotPath) {
        const rawText = await read(snapshotPath)
        const parsed = JSON.parse(rawText) as unknown
        if (!isLiveCheck(parsed)) {
          throw new Error(`Invalid snapshot file at ${snapshotPath}: expected a LiveCheck JSON object`)
        }
        baseline = {
          source: 'snapshot',
          label: parsed.fetchedAt,
          url: parsed.finalUrl,
          title: parsed.title,
          h1: parsed.h1,
          prices: parsed.prices,
          packaging: parsed.packaging,
        }
      } else {
        const timeline = await getTimeline(url, { maxCaptures: 4 })
        const latest = [...timeline.captures].sort((a, b) => a.ts.localeCompare(b.ts)).pop()
        if (!latest) {
          throw new Error('No readable archive capture found to compare against')
        }
        baseline = {
          source: 'archive',
          label: latest.label,
          url: latest.url,
          title: latest.title,
          h1: latest.h1,
          prices: latest.prices,
          packaging: latest.packaging,
        }
      }

      const fields = compareSnapshot(baseline, live)
      const packagingDiff = diffPackaging(baseline.packaging, live.packaging)
      const changed = fields.length > 0

      if (saveSnapshotPath) {
        await write(saveSnapshotPath, `${JSON.stringify(live, null, 2)}\n`)
      }

      const note = 'Live vs archive/snapshot comparison; not a dated archive change.'
      const payload = {
        target: `${live.domain}${live.path}`,
        changed,
        fields,
        baseline: {
          source: baseline.source,
          label: baseline.label,
          url: baseline.url,
          title: baseline.title,
          h1: baseline.h1,
          prices: baseline.prices,
          packaging: baseline.packaging ?? null,
        },
        live,
        packagingDiff,
        note,
      }

      if (asJson) {
        stdout(`${JSON.stringify(payload, null, 2)}\n`)
      } else {
        const lines = [
          `# ${payload.target} — live diff (${changed ? 'CHANGES DETECTED' : 'NO COMPARABLE DIFF'})`,
          `Baseline (${baseline.source}): ${baseline.label} (${baseline.url})`,
          `Live check: ${live.fetchedAt} (${live.finalUrl})`,
          '',
        ]
        if (!changed) {
          lines.push('No comparable differences observed in title, headline, price strings, or packaging.')
        } else {
          lines.push(`Changed fields: ${fields.join(', ')}`)
          if (fields.includes('title')) lines.push(`- Title: "${baseline.title}" → "${live.title}"`)
          if (fields.includes('headline')) lines.push(`- Headline: "${baseline.h1}" → "${live.h1}"`)
          if (fields.includes('price')) {
            lines.push(`- Prices: ${baseline.prices.join(', ')} → ${live.prices.join(', ')}`)
          }
          if (fields.includes('packaging') && baseline.packaging && live.packaging) {
            lines.push(
              `- Packaging: ${formatPackagingSummary(baseline.packaging)} → ${formatPackagingSummary(live.packaging)}`,
            )
            for (const item of packagingDiff.items) {
              lines.push(`  · [${item.dimension}] ${item.summary}`)
            }
          }
        }
        lines.push('', note)
        stdout(`${lines.join('\n')}\n`)
      }

      return changed ? 2 : 0
    } catch (error) {
      stderr(`Error: ${errorMessage(error)}\n`)
      return 1
    }
  }

  stderr(`Unknown command: ${command}\nRun "gd --help" for usage.\n`)
  return 1
}
