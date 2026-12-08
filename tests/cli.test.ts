import { describe, expect, it } from 'vitest'
import { TimelineError } from '../server/archive'
import { CLI_VERSION, runCli, type CliDeps } from '../server/cli'
import { extractCapture } from '../server/core'
import { extractPackaging } from '../server/packaging'
import type { LiveCheck, Timeline } from '../shared/timeline'

const captureA = extractCapture(
  '<title>Acme Pricing</title><h1>Simple plans</h1><h2>Free</h2><p>$0/mo</p><h2>Pro</h2><p>$10/mo</p>',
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

const sameLive: LiveCheck = {
  domain: 'acme.com',
  path: '/pricing',
  fetchedAt: '2026-02-01T00:00:00.000Z',
  finalUrl: 'https://acme.com/pricing',
  title: captureA.title,
  h1: captureA.h1,
  prices: captureA.prices,
  robots: 'allowed',
  packaging: extractPackaging(
    '<title>Acme Pricing</title><h1>Simple plans</h1><h2>Free</h2><p>$0/mo</p><h2>Pro</h2><p>$10/mo</p>',
    'https://acme.com/pricing',
  ),
}

const changedLive: LiveCheck = {
  ...sameLive,
  h1: 'Enterprise plans',
  prices: ['$25/mo'],
  packaging: extractPackaging(
    '<title>Acme Pricing</title><h1>Enterprise plans</h1><h2>Pro</h2><p>$25/mo</p><h2>Enterprise</h2><button>Contact sales</button>',
    'https://acme.com/pricing',
  ),
}

function captureIo() {
  let out = ''
  let err = ''
  return {
    stdout: (t: string) => {
      out += t
    },
    stderr: (t: string) => {
      err += t
    },
    out: () => out,
    err: () => err,
  }
}

const baseDeps = (): CliDeps => ({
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
})

describe('CLI (runCli)', () => {
  it('prints version and help with exit 0', async () => {
    const vIo = captureIo()
    expect(await runCli(['--version'], { stdout: vIo.stdout, stderr: vIo.stderr })).toBe(0)
    expect(vIo.out().trim()).toBe(CLI_VERSION)

    const hIo = captureIo()
    expect(await runCli(['--help'], { stdout: hIo.stdout, stderr: hIo.stderr })).toBe(0)
    expect(hIo.out()).toContain('gd timeline')
    expect(hIo.out()).toContain('gd compare')
    expect(hIo.out()).toContain('gd diff')
  })

  it('runs gd timeline in markdown and json modes', async () => {
    const mdIo = captureIo()
    const code1 = await runCli(['timeline', 'acme.com/pricing', '--max-captures', '6'], {
      ...baseDeps(),
      stdout: mdIo.stdout,
      stderr: mdIo.stderr,
    })
    expect(code1).toBe(0)
    expect(mdIo.out()).toContain('acme.com/pricing — public growth timeline')

    const jsonIo = captureIo()
    const code2 = await runCli(['timeline', 'acme.com/pricing', '--json'], {
      ...baseDeps(),
      stdout: jsonIo.stdout,
      stderr: jsonIo.stderr,
    })
    expect(code2).toBe(0)
    expect(JSON.parse(jsonIo.out()).target).toBe('acme.com/pricing')
  })

  it('runs gd compare', async () => {
    const io = captureIo()
    const code = await runCli(['compare', 'acme.com/pricing', 'beta.com/pricing', '--json'], {
      ...baseDeps(),
      stdout: io.stdout,
      stderr: io.stderr,
    })
    expect(code).toBe(0)
    const parsed = JSON.parse(io.out())
    expect(parsed.targets).toHaveLength(2)
  })

  it('returns exit 0 for unchanged live diff, exit 2 for detected diff, and supports snapshot save/load', async () => {
    const files = new Map<string, string>()

    const sameIo = captureIo()
    const codeSame = await runCli(
      ['diff', 'acme.com/pricing', '--save-snapshot', '/tmp/snap.json'],
      {
        ...baseDeps(),
        fetchLive: async () => sameLive,
        writeFile: async (p, c) => {
          files.set(p, c)
        },
        stdout: sameIo.stdout,
        stderr: sameIo.stderr,
      },
    )
    expect(codeSame).toBe(0)
    expect(sameIo.out()).toContain('NO COMPARABLE DIFF')
    expect(sameIo.out()).toContain('Live vs archive/snapshot comparison; not a dated archive change.')
    expect(files.has('/tmp/snap.json')).toBe(true)

    const diffIo = captureIo()
    const codeDiff = await runCli(
      ['diff', 'acme.com/pricing', '--snapshot', '/tmp/snap.json', '--json'],
      {
        ...baseDeps(),
        fetchLive: async () => changedLive,
        readFile: async (p) => files.get(p) ?? '',
        stdout: diffIo.stdout,
        stderr: diffIo.stderr,
      },
    )
    expect(codeDiff).toBe(2)
    const parsed = JSON.parse(diffIo.out())
    expect(parsed.changed).toBe(true)
    expect(parsed.fields).toEqual(['headline', 'price', 'packaging'])
    expect(parsed.packagingDiff.changed).toBe(true)
    expect(parsed.note).toBe('Live vs archive/snapshot comparison; not a dated archive change.')
  })

  it('returns exit 1 on robots 403, invalid URL, or unknown command', async () => {
    const io1 = captureIo()
    const codeRobots = await runCli(['diff', 'acme.com/pricing'], {
      ...baseDeps(),
      fetchLive: async () => {
        throw new TimelineError('robots.txt asks this tool not to read that page', 403)
      },
      stdout: io1.stdout,
      stderr: io1.stderr,
    })
    expect(codeRobots).toBe(1)
    expect(io1.err()).toContain('robots.txt')

    const io2 = captureIo()
    expect(await runCli(['diff', 'localhost'], { stdout: io2.stdout, stderr: io2.stderr })).toBe(1)

    const io3 = captureIo()
    expect(await runCli(['bogus'], { stdout: io3.stdout, stderr: io3.stderr })).toBe(1)
  })
})
