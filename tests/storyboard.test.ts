import { describe, expect, it } from 'vitest'
import { growthDocumentary } from '../shared/documentary'
import { buildGrowthTimeline } from '../shared/growth'
import type { PackagingSignals } from '../shared/packaging'
import type { ReleasesSignal } from '../shared/signals'
import type { Timeline } from '../shared/timeline'
import { buildStoryboard, storyboardJson } from '../src/lib/storyboard'

const packagingBefore: PackagingSignals = {
  tiers: [
    {
      value: 'Starter',
      excerpt: 'Starter',
      tag: 'h2',
      url: 'https://web.archive.org/web/20240101000000/linear.example/pricing',
    },
  ],
  freeTier: { state: 'absent', receipt: null },
  freeTrial: { state: 'absent', receipt: null },
  enterpriseGate: { state: 'absent', receipt: null },
  billingUnits: [
    {
      value: 'per-seat',
      excerpt: '$8 per user/mo',
      tag: 'p',
      url: 'https://web.archive.org/web/20240101000000/linear.example/pricing',
    },
  ],
  primaryCta: {
    value: 'sign-up',
    excerpt: 'Sign up',
    tag: 'a',
    url: 'https://web.archive.org/web/20240101000000/linear.example/pricing',
  },
}

const packagingAfter: PackagingSignals = {
  tiers: [
    {
      value: 'Free',
      excerpt: 'Free',
      tag: 'h2',
      url: 'https://web.archive.org/web/20250101000000/linear.example/pricing',
    },
    {
      value: 'Enterprise',
      excerpt: 'Enterprise',
      tag: 'h2',
      url: 'https://web.archive.org/web/20250101000000/linear.example/pricing',
    },
  ],
  freeTier: {
    state: 'present',
    receipt: {
      value: 'free-tier',
      excerpt: '$0 Free forever',
      tag: 'p',
      url: 'https://web.archive.org/web/20250101000000/linear.example/pricing',
    },
  },
  freeTrial: { state: 'absent', receipt: null },
  enterpriseGate: {
    state: 'present',
    receipt: {
      value: 'contact-sales',
      excerpt: 'Contact sales',
      tag: 'button',
      url: 'https://web.archive.org/web/20250101000000/linear.example/pricing',
    },
  },
  billingUnits: [
    {
      value: 'per-seat',
      excerpt: '$12 per seat/mo',
      tag: 'p',
      url: 'https://web.archive.org/web/20250101000000/linear.example/pricing',
    },
  ],
  primaryCta: {
    value: 'start-free',
    excerpt: 'Start free',
    tag: 'a',
    url: 'https://web.archive.org/web/20250101000000/linear.example/pricing',
  },
}

const report: Timeline = {
  domain: 'linear.example',
  path: '/pricing',
  captures: [
    {
      ts: '20240101000000',
      label: '1 Jan 2024',
      title: 'Pricing',
      h1: 'Simple team pricing',
      prices: ['$8/mo'],
      url: 'https://web.archive.org/web/20240101000000/linear.example/pricing',
      packaging: packagingBefore,
    },
    {
      ts: '20250101000000',
      label: '1 Jan 2025',
      title: 'Pricing',
      h1: 'Pricing for every stage',
      prices: ['$0/mo', '$12/mo'],
      url: 'https://web.archive.org/web/20250101000000/linear.example/pricing',
      packaging: packagingAfter,
    },
  ],
  changes: [
    {
      ts: '20240101000000',
      label: '1 Jan 2024',
      field: 'first capture',
      before: '',
      after: 'Pricing',
      url: 'https://web.archive.org/web/20240101000000/linear.example/pricing',
    },
    {
      ts: '20250101000000',
      label: '1 Jan 2025',
      field: 'headline',
      before: 'Simple team pricing',
      after: 'Pricing for every stage',
      url: 'https://web.archive.org/web/20250101000000/linear.example/pricing',
    },
    {
      ts: '20250101000000',
      label: '1 Jan 2025',
      field: 'packaging',
      before: 'Tiers: Starter · Billing: per-seat · CTA: "Sign up"',
      after: 'Tiers: Free, Enterprise · Free tier · Enterprise gate · Billing: per-seat · CTA: "Start free"',
      url: 'https://web.archive.org/web/20250101000000/linear.example/pricing',
      packagingDiff: [
        {
          dimension: 'enterpriseGate',
          summary: 'Enterprise "Contact sales" gate appeared',
          before: 'Not observed',
          after: 'Present',
          beforeReceipt: null,
          afterReceipt: packagingAfter.enterpriseGate.receipt,
        },
      ],
    },
  ],
  coverage: {
    from: '20240101000000',
    to: '20250101000000',
    months: 13,
    sampled: 10,
    available: 20,
    strategy: 'adaptive',
  },
  checkedAt: '2026-12-08T12:00:00.000Z',
}

const releases: ReleasesSignal = {
  status: 'read',
  provider: 'GitHub Releases',
  repoUrl: 'https://github.com/linear-example/app',
  feedUrl: 'https://github.com/linear-example/app/releases.atom',
  entries: [
    {
      title: 'v2.4.0 — Faster sync',
      url: 'https://github.com/linear-example/app/releases/tag/v2.4.0',
      publishedAt: '2025-01-15T00:00:00Z',
      summary: 'Sync improvements',
      tag: 'v2.4.0',
      provider: 'GitHub Releases',
    },
  ],
  note: '1 GitHub release read.',
  checkedAt: '2026-12-08T12:00:00.000Z',
}

describe('buildStoryboard', () => {
  it('emits growth-documentary.storyboard.v1 with linked receipts on every slide', () => {
    const growth = buildGrowthTimeline(report, null, null, null, releases)
    const documentary = growthDocumentary(report)
    const storyboard = buildStoryboard(report, growth, documentary)

    expect(storyboard.schema).toBe('growth-documentary.storyboard.v1')
    expect(storyboard.target).toBe('linear.example/pricing')
    expect(storyboard.coverage.sampled).toBe(10)
    expect(storyboard.coverage.listed).toBe(20)
    expect(storyboard.caveats.length).toBeGreaterThan(0)

    const kinds = storyboard.slides.map((s) => s.kind)
    expect(kinds).toContain('cover')
    expect(kinds).toContain('opening')
    expect(kinds).toContain('packaging')
    expect(kinds).toContain('shift')
    expect(kinds).toContain('velocity')
    expect(kinds).toContain('closing')
    expect(kinds).toContain('limits')

    // Sequential 1-based indexing and every slide carries at least one primary URL receipt
    storyboard.slides.forEach((slide, i) => {
      expect(slide.index).toBe(i + 1)
      expect(slide.receipts.length).toBeGreaterThan(0)
      for (const receipt of slide.receipts) {
        expect(receipt.url.startsWith('https://')).toBe(true)
      }
    })
  })

  it('includes packaging DOM quotes and release tags without inventing claims', () => {
    const growth = buildGrowthTimeline(report, null, null, null, releases)
    const documentary = growthDocumentary(report)
    const json = storyboardJson(report, growth, documentary)
    const parsed = JSON.parse(json) as ReturnType<typeof buildStoryboard>

    const packSlide = parsed.slides.find((s) => s.kind === 'packaging')
    expect(packSlide?.receipts.some((r) => r.excerpt === 'Contact sales')).toBe(true)

    const velocitySlide = parsed.slides.find((s) => s.kind === 'velocity')
    expect(velocitySlide?.subtitle).toContain('v2.4.0')
    expect(velocitySlide?.receipts[0]?.url).toBe(
      'https://github.com/linear-example/app/releases/tag/v2.4.0',
    )

    // No revenue/conversion/traffic fabrication
    const limitsSlide = parsed.slides.find((s) => s.kind === 'limits')
    expect(limitsSlide?.subtitle).toContain('not traffic, revenue, conversion')
  })
})
