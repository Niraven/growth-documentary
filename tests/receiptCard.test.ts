import { describe, expect, it } from 'vitest'
import { assessCoverage } from '../shared/coverage'
import { buildGrowthTimeline } from '../shared/growth'
import { buildGrowthBrief } from '../shared/growthBrief'
import type { PackagingSignals } from '../shared/packaging'
import type { Timeline } from '../shared/timeline'
import { buildReceiptSvg, escapeXml, RECEIPT_DIMENSIONS } from '../src/lib/receiptCard'

const samplePackaging: PackagingSignals = {
  tiers: [
    {
      value: 'Free',
      excerpt: 'Free',
      tag: 'h2',
      url: 'https://web.archive.org/web/20250101000000/acme.dev/pricing',
    },
    {
      value: 'Pro',
      excerpt: 'Pro',
      tag: 'h2',
      url: 'https://web.archive.org/web/20250101000000/acme.dev/pricing',
    },
    {
      value: 'Enterprise',
      excerpt: 'Enterprise',
      tag: 'h2',
      url: 'https://web.archive.org/web/20250101000000/acme.dev/pricing',
    },
  ],
  freeTier: {
    state: 'present',
    receipt: {
      value: 'free-tier',
      excerpt: '$0 forever for individuals',
      tag: 'p',
      url: 'https://web.archive.org/web/20250101000000/acme.dev/pricing',
    },
  },
  freeTrial: { state: 'absent', receipt: null },
  enterpriseGate: {
    state: 'present',
    receipt: {
      value: 'contact-sales',
      excerpt: 'Contact sales',
      tag: 'a',
      url: 'https://web.archive.org/web/20250101000000/acme.dev/pricing',
    },
  },
  billingUnits: [
    {
      value: 'per-seat',
      excerpt: '$20 per user / month',
      tag: 'p',
      url: 'https://web.archive.org/web/20250101000000/acme.dev/pricing',
    },
  ],
  primaryCta: {
    value: 'start-free',
    excerpt: 'Start free & ship <fast>',
    tag: 'a',
    url: 'https://web.archive.org/web/20250101000000/acme.dev/pricing',
  },
}

const sampleReport: Timeline = {
  domain: 'acme.dev',
  path: '/pricing',
  captures: [
    {
      ts: '20240115000000',
      label: '15 Jan 2024',
      title: 'Acme Pricing',
      h1: 'Simple pricing for small teams',
      prices: ['$10/mo', '$29/mo'],
      url: 'https://web.archive.org/web/20240115000000/acme.dev/pricing',
    },
    {
      ts: '20250101000000',
      label: '1 Jan 2025',
      title: 'Acme Pricing & Plans',
      h1: 'Built for scale & <enterprise> teams',
      prices: ['$0/mo', '$20/mo'],
      url: 'https://web.archive.org/web/20250101000000/acme.dev/pricing',
      packaging: samplePackaging,
    },
  ],
  changes: [
    {
      ts: '20240115000000',
      label: '15 Jan 2024',
      field: 'first capture',
      before: '',
      after: 'Acme Pricing',
      url: 'https://web.archive.org/web/20240115000000/acme.dev/pricing',
    },
    {
      ts: '20250101000000',
      label: '1 Jan 2025',
      field: 'headline',
      before: 'Simple pricing for small teams',
      after: 'Built for scale & <enterprise> teams',
      url: 'https://web.archive.org/web/20250101000000/acme.dev/pricing',
    },
    {
      ts: '20250101000000',
      label: '1 Jan 2025',
      field: 'price',
      before: '$10/mo, $29/mo',
      after: '$0/mo, $20/mo',
      url: 'https://web.archive.org/web/20250101000000/acme.dev/pricing',
    },
  ],
  coverage: {
    from: '20240115000000',
    to: '20250101000000',
    months: 12,
    sampled: 12,
    available: 48,
    strategy: 'adaptive',
  },
  checkedAt: '2026-12-08T12:00:00.000Z',
}

describe('buildReceiptSvg', () => {
  const growth = buildGrowthTimeline(sampleReport)
  const brief = buildGrowthBrief(sampleReport, growth)
  const coverage = assessCoverage({
    pageHistory: true,
    siteMap: false,
    publicSignals: false,
    feeds: false,
    sampled: 12,
    listed: 48,
  })

  it('generates valid standalone 16:9 SVG with provenance footer and zero external assets', () => {
    const svg = buildReceiptSvg({ report: sampleReport, brief, growth, coverage }, { aspect: '16:9', skin: 'paper' })
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    expect(svg.endsWith('</svg>')).toBe(true)
    expect(svg).toContain(`width="${RECEIPT_DIMENSIONS['16:9'].width}"`)
    expect(svg).toContain(`height="${RECEIPT_DIMENSIONS['16:9'].height}"`)
    expect(svg).toContain('acme.dev/pricing')
    expect(svg).toContain('Source: web.archive.org · sampled 12/48 · gaps unread · no revenue/causal claim')
    expect(svg).not.toContain('href="http')
    expect(svg).not.toContain('@import')
    expect(svg).not.toContain('<image')
  })

  it('generates valid 4:5 portrait carousel receipt card', () => {
    const svg = buildReceiptSvg({ report: sampleReport, brief, growth }, { aspect: '4:5', skin: 'day' })
    expect(svg).toContain(`width="${RECEIPT_DIMENSIONS['4:5'].width}"`)
    expect(svg).toContain(`height="${RECEIPT_DIMENSIONS['4:5'].height}"`)
    expect(svg).toContain('TEARDOWN RECEIPT')
    expect(svg).toContain('#fafafa')
  })

  it('escapes XML special characters in headlines and CTAs', () => {
    expect(escapeXml(`a & b <c> "d" 'e'`)).toBe('a &amp; b &lt;c&gt; &quot;d&quot; &#39;e&#39;')
    const svg = buildReceiptSvg({ report: sampleReport, brief, growth }, { aspect: '16:9', skin: 'night' })
    expect(svg).toContain('scale &amp; &lt;enterprise&gt; teams')
    expect(svg).toContain('Start free &amp; ship')
    expect(svg).not.toContain('<enterprise>')
  })

  it('applies distinct palette tokens for day, paper, and night skins', () => {
    const day = buildReceiptSvg({ report: sampleReport, brief, growth }, { skin: 'day' })
    const paper = buildReceiptSvg({ report: sampleReport, brief, growth }, { skin: 'paper' })
    const night = buildReceiptSvg({ report: sampleReport, brief, growth }, { skin: 'night' })
    expect(day).toContain('#fafafa')
    expect(paper).toContain('#f3efe4')
    expect(night).toContain('#0a0a0b')
    expect(night).toContain('#4ade80')
  })

  it('renders unknown packaging state honestly when packaging is absent', () => {
    const bareReport: Timeline = {
      ...sampleReport,
      captures: sampleReport.captures.map((c) => ({ ...c, packaging: undefined })),
    }
    const bareGrowth = buildGrowthTimeline(bareReport)
    const bareBrief = buildGrowthBrief(bareReport, bareGrowth)
    const svg = buildReceiptSvg({ report: bareReport, brief: bareBrief, growth: bareGrowth })
    expect(svg).toContain('Unread in sample')
  })
})
