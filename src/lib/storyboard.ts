import type { GrowthDocumentary } from '../../shared/documentary'
import type { GrowthTimeline } from '../../shared/growth'
import type { PackagingReceipt, PackagingSignals } from '../../shared/packaging'
import type { Timeline } from '../../shared/timeline'

export type StoryboardSlideKind =
  | 'cover'
  | 'opening'
  | 'packaging'
  | 'shift'
  | 'velocity'
  | 'closing'
  | 'limits'

export type StoryboardReceipt = {
  label: string
  excerpt?: string
  url: string
}

export type StoryboardSlide = {
  index: number
  kind: StoryboardSlideKind
  title: string
  subtitle: string
  dateLabel: string
  quote?: string
  before?: string
  after?: string
  receipts: StoryboardReceipt[]
  evidence: string
}

export type StoryboardExport = {
  schema: 'growth-documentary.storyboard.v1'
  exportedAt: string
  target: string
  period: string
  coverage: {
    sampled: number
    listed: number
    months: number
    label: string
  }
  slides: StoryboardSlide[]
  caveats: string[]
}

const packagingReceiptsFrom = (signals: PackagingSignals): StoryboardReceipt[] => {
  const receipts: StoryboardReceipt[] = []
  const add = (label: string, r: PackagingReceipt | null) => {
    if (!r) return
    receipts.push({ label, excerpt: r.excerpt, url: r.url })
  }
  for (const tier of signals.tiers.slice(0, 4)) add(`Tier: ${tier.value}`, tier)
  add('Free tier', signals.freeTier.receipt)
  add('Free trial', signals.freeTrial.receipt)
  add('Enterprise gate', signals.enterpriseGate.receipt)
  for (const unit of signals.billingUnits.slice(0, 3)) add(`Billing: ${unit.value}`, unit)
  add('Primary CTA', signals.primaryCta)
  return receipts
}

const summarizePackaging = (signals: PackagingSignals): string => {
  const parts: string[] = []
  if (signals.tiers.length > 0) {
    parts.push(`Tiers: ${signals.tiers.map((t) => t.value).join(', ')}`)
  }
  if (signals.freeTier.state !== 'unknown') {
    parts.push(`Free tier: ${signals.freeTier.state}`)
  }
  if (signals.enterpriseGate.state !== 'unknown') {
    parts.push(`Enterprise gate: ${signals.enterpriseGate.state}`)
  }
  if (signals.billingUnits.length > 0) {
    parts.push(`Billing: ${signals.billingUnits.map((b) => b.value).join(', ')}`)
  }
  if (signals.primaryCta) {
    parts.push(`CTA: "${signals.primaryCta.excerpt}"`)
  }
  return parts.join(' · ')
}

const FIELD_TITLE: Record<string, string> = {
  title: 'Page title shifted',
  headline: 'Headline shifted',
  price: 'Price strings shifted',
  packaging: 'Packaging & positioning shifted',
  'first capture': 'Opening capture',
}

/**
 * Pure structured storyboard JSON generator (`growth-documentary.storyboard.v1`),
 * ready for Hyperframes / Remotion video pipelines. Every slide maps directly
 * to observed archive/feed receipts with zero invented prose.
 */
export function buildStoryboard(
  report: Timeline,
  growth: GrowthTimeline,
  documentary: GrowthDocumentary,
): StoryboardExport {
  const target = `${report.domain}${report.path}`
  const rawSlides: Array<Omit<StoryboardSlide, 'index'>> = []

  // 1. Cover slide
  const coverReceipts: StoryboardReceipt[] = []
  if (documentary.opening) {
    coverReceipts.push({ label: `Opening (${documentary.opening.label})`, url: documentary.opening.url })
  }
  if (documentary.closing && documentary.closing.url !== documentary.opening?.url) {
    coverReceipts.push({ label: `Closing (${documentary.closing.label})`, url: documentary.closing.url })
  }
  rawSlides.push({
    kind: 'cover',
    title: documentary.headline,
    subtitle: documentary.lede,
    dateLabel: documentary.period,
    receipts: coverReceipts,
    evidence: documentary.coverage,
  })

  // 2. Opening record slide
  if (documentary.opening) {
    const o = documentary.opening
    rawSlides.push({
      kind: 'opening',
      title: `Opening record · ${o.label}`,
      subtitle:
        o.prices.length > 0
          ? `Price strings read: ${o.prices.join(' · ')}`
          : 'No price strings readable in opening capture.',
      dateLabel: o.label,
      quote: o.h1 || o.title || undefined,
      receipts: [{ label: `Wayback capture (${o.label})`, excerpt: o.h1 || o.title || undefined, url: o.url }],
      evidence: 'Archived offer snapshot (Wayback Machine)',
    })
  }

  // 3. Packaging snapshot slide (when structured packaging was read)
  const latestWithPackaging = [...report.captures].reverse().find((capture) => capture.packaging)
  if (latestWithPackaging?.packaging) {
    const summary = summarizePackaging(latestWithPackaging.packaging)
    const receipts = packagingReceiptsFrom(latestWithPackaging.packaging)
    if (summary || receipts.length > 0) {
      rawSlides.push({
        kind: 'packaging',
        title: `Packaging snapshot · ${latestWithPackaging.label}`,
        subtitle: summary || 'Packaging signals checked against archived HTML.',
        dateLabel: latestWithPackaging.label,
        receipts:
          receipts.length > 0
            ? receipts
            : [{ label: `Capture (${latestWithPackaging.label})`, url: latestWithPackaging.url }],
        evidence: 'DOM-quoted packaging receipts',
      })
    }
  }

  // 4. Key shift slides from documentary chapters (capped at 8)
  const allScenes = documentary.chapters.flatMap((chapter) => chapter.scenes)
  for (const scene of allScenes.slice(0, 8)) {
    const receipts: StoryboardReceipt[] = []
    if (scene.before) {
      receipts.push({ label: `Before (${scene.before.label})`, url: scene.before.url })
    }
    if (scene.after) {
      receipts.push({ label: `After (${scene.after.label})`, url: scene.after.url })
    }
    if (scene.change.packagingDiff) {
      for (const diffItem of scene.change.packagingDiff.slice(0, 3)) {
        if (diffItem.afterReceipt) {
          receipts.push({
            label: `${diffItem.dimension} (after)`,
            excerpt: diffItem.afterReceipt.excerpt,
            url: diffItem.afterReceipt.url,
          })
        } else if (diffItem.beforeReceipt) {
          receipts.push({
            label: `${diffItem.dimension} (before)`,
            excerpt: diffItem.beforeReceipt.excerpt,
            url: diffItem.beforeReceipt.url,
          })
        }
      }
    }
    if (receipts.length === 0) {
      receipts.push({ label: `Capture (${scene.change.label})`, url: scene.change.url })
    }
    rawSlides.push({
      kind: 'shift',
      title: FIELD_TITLE[scene.change.field] ?? `${scene.change.field} changed`,
      subtitle: `${scene.change.label} · ${target}`,
      dateLabel: scene.change.label,
      before: scene.change.before || '—',
      after: scene.change.after || '—',
      receipts,
      evidence: 'Observed archived diff',
    })
  }

  // 5. Product velocity slide (when releases were read)
  const releases = growth.events.filter((event) => event.type === 'release')
  if (releases.length > 0) {
    const latestReleases = releases.slice(0, 5)
    rawSlides.push({
      kind: 'velocity',
      title: `Product velocity · ${releases.length} observed release${releases.length === 1 ? '' : 's'}`,
      subtitle: latestReleases
        .map((r) => (r.tag ? `${r.tag} (${r.label})` : `${r.title} (${r.label})`))
        .join(' · '),
      dateLabel:
        latestReleases.length > 1
          ? `${latestReleases[latestReleases.length - 1]!.label} → ${latestReleases[0]!.label}`
          : latestReleases[0]!.label,
      receipts: latestReleases.map((r) => ({
        label: r.tag ? `${r.source}: ${r.tag}` : `${r.source}: ${r.label}`,
        excerpt: r.title,
        url: r.sourceUrl,
      })),
      evidence: 'Published release / changelog feed',
    })
  }

  // 6. Closing record slide
  if (documentary.closing) {
    const c = documentary.closing
    rawSlides.push({
      kind: 'closing',
      title: `Closing record · ${c.label}`,
      subtitle:
        c.prices.length > 0
          ? `Price strings read: ${c.prices.join(' · ')}`
          : 'No price strings readable in closing capture.',
      dateLabel: c.label,
      quote: c.h1 || c.title || undefined,
      receipts: [{ label: `Wayback capture (${c.label})`, excerpt: c.h1 || c.title || undefined, url: c.url }],
      evidence: 'Archived offer snapshot (Wayback Machine)',
    })
  }

  // 7. Limits / epistemic boundary slide
  const caveats = Array.from(new Set([...growth.caveats, documentary.note]))
  rawSlides.push({
    kind: 'limits',
    title: 'What this record cannot prove',
    subtitle: documentary.note,
    dateLabel: report.checkedAt.slice(0, 10),
    receipts: coverReceipts,
    evidence: 'Coverage & epistemic limits',
  })

  const slides: StoryboardSlide[] = rawSlides.map((slide, index) => ({
    index: index + 1,
    ...slide,
  }))

  return {
    schema: 'growth-documentary.storyboard.v1',
    exportedAt: new Date().toISOString(),
    target,
    period: documentary.period,
    coverage: {
      sampled: report.coverage.sampled,
      listed: report.coverage.available,
      months: report.coverage.months,
      label: documentary.coverage,
    },
    slides,
    caveats,
  }
}

export function storyboardJson(
  report: Timeline,
  growth: GrowthTimeline,
  documentary: GrowthDocumentary,
): string {
  return JSON.stringify(buildStoryboard(report, growth, documentary), null, 2)
}
