import { describe, expect, it } from 'vitest'
import { extractCapture, diffCaptures } from '../server/core'
import { extractPackaging } from '../server/packaging'
import { compareCaptures } from '../shared/compare'
import {
  diffPackaging,
  formatPackagingSummary,
  isPackagingDiffItem,
  isPackagingFlag,
  isPackagingReceipt,
  isPackagingSignals,
} from '../shared/packaging'
import { compareSnapshot, isTimeline } from '../shared/timeline'

const URL_OLD = 'https://web.archive.org/web/20240101000000/https://example.com/pricing'
const URL_NEW = 'https://web.archive.org/web/20250601000000/https://example.com/pricing'

describe('extractPackaging', () => {
  it('extracts tiers, freeTier, enterpriseGate, billingUnits, and primaryCta with verbatim DOM receipts', () => {
    const html = `
      <html>
        <body>
          <header><nav><a href="/login">Log in</a><a href="/pricing">Pricing</a></nav></header>
          <main>
            <h1>Simple pricing for product teams</h1>
            <section class="pricing-grid">
              <div class="plan-card">
                <h2>Free</h2>
                <p>$0 forever for small teams</p>
                <a href="/signup" class="cta">Start for free</a>
              </div>
              <div class="plan-card">
                <h2>Pro</h2>
                <p>$15/user/month billed annually</p>
                <p>Includes 1,000 credits per month</p>
              </div>
              <div class="plan-card">
                <h2>Enterprise</h2>
                <p>Custom pricing for global organizations</p>
                <button>Contact sales</button>
              </div>
            </section>
          </main>
          <footer><a href="/privacy">Privacy</a></footer>
        </body>
      </html>
    `
    const signals = extractPackaging(html, URL_OLD)

    expect(isPackagingSignals(signals)).toBe(true)
    expect(signals.tiers.map((t) => t.value)).toEqual(['Free', 'Pro', 'Enterprise'])
    expect(signals.tiers[0]).toEqual({
      value: 'Free',
      excerpt: 'Free',
      tag: 'h2',
      url: URL_OLD,
    })

    expect(signals.freeTier.state).toBe('present')
    expect(signals.freeTier.receipt?.excerpt).toContain('$0 forever')
    expect(signals.freeTier.receipt?.tag).toBe('p')
    expect(signals.freeTier.receipt?.url).toBe(URL_OLD)

    expect(signals.freeTrial.state).toBe('absent')
    expect(signals.freeTrial.receipt).toBeNull()

    expect(signals.enterpriseGate.state).toBe('present')
    expect(signals.enterpriseGate.receipt?.excerpt).toMatch(/Custom pricing|Contact sales/i)
    expect(signals.enterpriseGate.receipt?.url).toBe(URL_OLD)

    expect(signals.billingUnits.map((u) => u.value)).toEqual([
      'per-seat',
      'credits',
      'annual',
      'custom',
    ])
    for (const unit of signals.billingUnits) {
      expect(unit.url).toBe(URL_OLD)
      expect(unit.excerpt.length).toBeGreaterThan(0)
      expect(unit.excerpt.length).toBeLessThanOrEqual(140)
    }

    expect(signals.primaryCta).toEqual({
      value: 'start-free',
      excerpt: 'Start for free',
      tag: 'a',
      url: URL_OLD,
    })
  })

  it('distinguishes a free trial from a free tier', () => {
    const html = `
      <body>
        <h2>Starter</h2>
        <p>$29/mo · 14-day free trial, no credit card required</p>
        <a href="/trial">Try for free</a>
      </body>
    `
    const signals = extractPackaging(html, URL_OLD)
    expect(signals.freeTier.state).toBe('absent')
    expect(signals.freeTier.receipt).toBeNull()
    expect(signals.freeTrial.state).toBe('present')
    expect(signals.freeTrial.receipt?.excerpt).toContain('14-day free trial')
    expect(signals.primaryCta?.value).toBe('try-free')
  })

  it('keeps absent markers as unknown when there is no readable pricing surface', () => {
    const html = `<body><h1>About our company</h1><p>We build tools for engineers.</p></body>`
    const signals = extractPackaging(html, URL_OLD)
    expect(signals.tiers).toEqual([])
    expect(signals.freeTier).toEqual({ state: 'unknown', receipt: null })
    expect(signals.freeTrial).toEqual({ state: 'unknown', receipt: null })
    expect(signals.enterpriseGate).toEqual({ state: 'unknown', receipt: null })
    expect(signals.billingUnits).toEqual([])
    expect(signals.primaryCta).toBeNull()
  })

  it('ignores comparison headings and script/template content', () => {
    const html = `
      <body>
        <script>const plan = "Enterprise $0/mo Contact sales";</script>
        <template><h2>Enterprise</h2><button>Contact sales</button></template>
        <h2>Compare Free vs Pro</h2>
        <h2>Pricing for Teams</h2>
        <h3>Starter</h3>
        <p>$19/mo flat rate, pay once option: one-time payment available</p>
        <p>Usage-based API metering: $2 per 1,000 API calls</p>
      </body>
    `
    const signals = extractPackaging(html, URL_OLD)
    expect(signals.tiers.map((t) => t.value)).toEqual(['Starter'])
    expect(signals.enterpriseGate.state).toBe('absent')
    expect(signals.billingUnits.map((u) => u.value)).toEqual([
      'usage',
      'flat-monthly',
      'one-time',
    ])
  })
})

describe('diffPackaging and integration', () => {
  it('never emits a diff when either side is unknown or empty', () => {
    const readable = extractPackaging(
      '<body><h2>Free</h2><p>$0/mo</p><h2>Pro</h2><p>$20/mo per seat</p><a href="/go">Start for free</a></body>',
      URL_OLD,
    )
    const unreadable = extractPackaging('<body><h1>Maintenance</h1></body>', URL_NEW)

    expect(diffPackaging(readable, unreadable)).toEqual({ changed: false, items: [] })
    expect(diffPackaging(unreadable, readable)).toEqual({ changed: false, items: [] })
    expect(diffPackaging(undefined, readable)).toEqual({ changed: false, items: [] })
  })

  it('detects tier additions, free-tier removal, enterprise gate addition, billing & CTA shifts', () => {
    const beforeHtml = `
      <body>
        <title>Pricing</title>
        <h1>Simple pricing</h1>
        <h2>Free</h2><p>$0 forever</p>
        <h2>Pro</h2><p>$15/mo flat rate</p>
        <a href="/start">Start for free</a>
      </body>
    `
    const afterHtml = `
      <body>
        <title>Pricing</title>
        <h1>Simple pricing</h1>
        <h2>Pro</h2><p>$20/user/month</p>
        <h2>Enterprise</h2><button>Contact sales</button>
        <a href="/demo">Book a demo</a>
      </body>
    `

    const c1 = extractCapture(beforeHtml, '20240101000000', URL_OLD)
    const c2 = extractCapture(afterHtml, '20250601000000', URL_NEW)
    const diff = diffPackaging(c1.packaging, c2.packaging)

    expect(diff.changed).toBe(true)
    const dims = diff.items.map((item) => item.dimension)
    expect(dims).toEqual(['tiers', 'freeTier', 'enterpriseGate', 'billingUnits', 'primaryCta'])
    for (const item of diff.items) {
      expect(isPackagingDiffItem(item)).toBe(true)
    }

    const freeItem = diff.items.find((i) => i.dimension === 'freeTier')!
    expect(freeItem.before).toBe('Present')
    expect(freeItem.after).toBe('Not observed')
    expect(freeItem.beforeReceipt?.url).toBe(URL_OLD)
    expect(freeItem.afterReceipt).toBeNull()

    const entItem = diff.items.find((i) => i.dimension === 'enterpriseGate')!
    expect(entItem.before).toBe('Not observed')
    expect(entItem.after).toBe('Present')
    expect(entItem.afterReceipt?.excerpt).toBe('Contact sales')
    expect(entItem.afterReceipt?.url).toBe(URL_NEW)

    const changes = diffCaptures([c1, c2])
    const pkgChange = changes.find((c) => c.field === 'packaging')
    expect(pkgChange).toBeDefined()
    expect(pkgChange?.packagingDiff).toHaveLength(5)
    expect(pkgChange?.before).toBe(formatPackagingSummary(c1.packaging!))
    expect(pkgChange?.after).toBe(formatPackagingSummary(c2.packaging!))

    expect(compareSnapshot(c1, c2)).toContain('packaging')
    const comparison = compareCaptures(c1, c2)
    expect(comparison.fields).toContain('packaging')
    expect(comparison.packaging?.changed).toBe(true)

    expect(
      isTimeline({
        domain: 'example.com',
        path: '/pricing',
        captures: [c1, c2],
        changes,
        coverage: {
          from: c1.ts,
          to: c2.ts,
          months: 18,
          sampled: 2,
          available: 2,
          strategy: 'adaptive',
        },
        checkedAt: '2026-01-01T00:00:00.000Z',
      }),
    ).toBe(true)
  })

  it('ignores tier reorder and validates runtime guards', () => {
    const a = extractPackaging('<body><h2>Starter</h2><h2>Pro</h2><p>$10/mo</p></body>', URL_OLD)
    const b = extractPackaging('<body><h2>Pro</h2><h2>Starter</h2><p>$10/mo</p></body>', URL_NEW)
    expect(diffPackaging(a, b)).toEqual({ changed: false, items: [] })

    expect(isPackagingReceipt({ value: 'Pro', excerpt: 'Pro', tag: 'h2', url: URL_OLD })).toBe(true)
    expect(isPackagingReceipt({ value: 'Pro', excerpt: 123, tag: 'h2', url: URL_OLD })).toBe(false)
    expect(isPackagingFlag({ state: 'present', receipt: null })).toBe(false)
    expect(isPackagingFlag({ state: 'unknown', receipt: null })).toBe(true)
  })
})
