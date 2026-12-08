import type { CoverageAssessment } from '../../shared/coverage'
import type { GrowthEvent, GrowthTimeline } from '../../shared/growth'
import type { GrowthBrief } from '../../shared/growthBrief'
import type { PackagingFlag, PackagingSignals } from '../../shared/packaging'
import type { Timeline } from '../../shared/timeline'

export type ReceiptSkin = 'day' | 'paper' | 'night'
export type ReceiptAspect = '16:9' | '4:5'

export type ReceiptCardOptions = {
  aspect?: ReceiptAspect
  skin?: ReceiptSkin
}

export type ReceiptCardInput = {
  report: Timeline
  brief: GrowthBrief
  growth: GrowthTimeline
  coverage?: CoverageAssessment
}

export const RECEIPT_DIMENSIONS: Record<ReceiptAspect, { width: number; height: number }> = {
  '16:9': { width: 1200, height: 675 },
  '4:5': { width: 1080, height: 1350 },
}

type Palette = {
  canvas: string
  card: string
  mastheadBg: string
  mastheadFg: string
  mastheadMuted: string
  ink: string
  muted: string
  border: string
  dash: string
  pillBg: string
  pillBorder: string
  pillFg: string
  good: string
  unread: string
  accent: string
}

const PALETTES: Record<ReceiptSkin, Palette> = {
  day: {
    canvas: '#fafafa',
    card: '#ffffff',
    mastheadBg: '#18181b',
    mastheadFg: '#fafafa',
    mastheadMuted: '#d4d4d8',
    ink: '#09090b',
    muted: '#52525b',
    border: '#e4e4e7',
    dash: '#d4d4d8',
    pillBg: '#f4f4f5',
    pillBorder: '#e4e4e7',
    pillFg: '#18181b',
    good: '#166534',
    unread: '#854d0e',
    accent: '#9a3412',
  },
  paper: {
    canvas: '#f3efe4',
    card: '#ffffff',
    mastheadBg: '#151210',
    mastheadFg: '#fcfaf4',
    mastheadMuted: '#d6ccbc',
    ink: '#151210',
    muted: '#574a3d',
    border: '#e3dac8',
    dash: '#d4c7b0',
    pillBg: '#f3e5df',
    pillBorder: '#e3dac8',
    pillFg: '#7a2e22',
    good: '#2e5b41',
    unread: '#854d0e',
    accent: '#7a2e22',
  },
  night: {
    canvas: '#0a0a0b',
    card: '#141416',
    mastheadBg: '#fafaf9',
    mastheadFg: '#0a0a0b',
    mastheadMuted: '#52525b',
    ink: '#fafaf9',
    muted: '#c4c4cc',
    border: '#26262a',
    dash: '#3f3f46',
    pillBg: '#1c1c1f',
    pillBorder: '#3f3f46',
    pillFg: '#fafaf9',
    good: '#4ade80',
    unread: '#facc15',
    accent: '#fb923c',
  },
}

const FONT_SERIF = "Georgia, 'Iowan Old Style', 'Times New Roman', serif"
const FONT_SANS = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
const FONT_MONO = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const truncate = (value: string, max: number): string => {
  const clean = value.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  return `${clean.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}

const wrapLines = (text: string, maxChars: number, maxLines: number): string[] => {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const words = clean.split(' ')
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length <= maxChars) {
      current = candidate
    } else {
      if (current) lines.push(current)
      current = word.length > maxChars ? truncate(word, maxChars) : word
      if (lines.length === maxLines - 1) break
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current)
  }
  const consumed = lines.join(' ').length
  if (consumed < clean.length && lines.length > 0) {
    lines[lines.length - 1] = truncate(lines[lines.length - 1]!, maxChars)
  }
  return lines
}

const flagText = (flag: PackagingFlag): string => {
  if (flag.state === 'present') return 'Present'
  if (flag.state === 'absent') return 'Not observed'
  return 'Unknown'
}

function packagingBadges(packaging: PackagingSignals | null | undefined): Array<{ label: string; value: string; tone: 'normal' | 'good' | 'unread' }> {
  if (!packaging) {
    return [{ label: 'Packaging', value: 'Unread in sample', tone: 'unread' }]
  }
  const tiersValue =
    packaging.tiers.length > 0
      ? packaging.tiers
          .slice(0, 3)
          .map((t) => t.value)
          .join(', ') + (packaging.tiers.length > 3 ? ` +${packaging.tiers.length - 3}` : '')
      : 'None read'
  const billingValue =
    packaging.billingUnits.length > 0
      ? packaging.billingUnits
          .slice(0, 2)
          .map((b) => b.value)
          .join(', ')
      : 'Unknown'
  return [
    {
      label: 'Tiers',
      value: tiersValue,
      tone: packaging.tiers.length > 0 ? 'normal' : 'unread',
    },
    {
      label: 'Free tier',
      value: flagText(packaging.freeTier),
      tone:
        packaging.freeTier.state === 'present'
          ? 'good'
          : packaging.freeTier.state === 'unknown'
            ? 'unread'
            : 'normal',
    },
    {
      label: 'Enterprise gate',
      value: flagText(packaging.enterpriseGate),
      tone:
        packaging.enterpriseGate.state === 'present'
          ? 'good'
          : packaging.enterpriseGate.state === 'unknown'
            ? 'unread'
            : 'normal',
    },
    {
      label: 'Billing',
      value: billingValue,
      tone: packaging.billingUnits.length > 0 ? 'normal' : 'unread',
    },
    {
      label: 'CTA',
      value: packaging.primaryCta ? truncate(packaging.primaryCta.excerpt, 20) : 'Unknown',
      tone: packaging.primaryCta ? 'normal' : 'unread',
    },
  ]
}

function pickReceiptRows(growth: GrowthTimeline, limit: number): GrowthEvent[] {
  const priority = (event: GrowthEvent): number => {
    if (event.type === 'page change' && event.field === 'packaging') return 0
    if (event.type === 'page change' && event.title.toLowerCase().includes('price')) return 1
    if (event.type === 'page change') return 2
    if (event.type === 'release') return 3
    if (event.type === 'site expansion') return 4
    return 5
  }
  return [...growth.events]
    .sort((a, b) => priority(a) - priority(b) || b.date.localeCompare(a.date))
    .slice(0, limit)
}

function eventSummary(event: GrowthEvent, maxChars: number): string {
  if (event.before !== undefined && event.after !== undefined) {
    const before = truncate(event.before || '—', Math.floor(maxChars * 0.42))
    const after = truncate(event.after || '—', Math.floor(maxChars * 0.48))
    return `${before} → ${after}`
  }
  return truncate(event.detail || event.title, maxChars)
}

/**
 * Pure standalone SVG teardown receipt card.
 * Zero external fonts or remote assets — rasterizes identically offline on every OS.
 */
export function buildReceiptSvg(
  input: ReceiptCardInput,
  options: ReceiptCardOptions = {},
): string {
  const aspect: ReceiptAspect = options.aspect ?? '16:9'
  const skin: ReceiptSkin = options.skin ?? 'paper'
  const { width, height } = RECEIPT_DIMENSIONS[aspect]
  const p = PALETTES[skin]
  const { report, brief, growth, coverage } = input

  const target = `${report.domain}${report.path}`
  const periodLabel = `${brief.from} → ${brief.to} · ${brief.months} mo`
  const coverageBadge = coverage
    ? `${coverage.level.replace('-', ' ').toUpperCase()} RECORD`
    : `${brief.percent}% SAMPLED`
  const sampledFraction = `${brief.sampled}/${brief.listed} captures (${brief.percent}%)`

  const headlineBefore = brief.headline?.before || report.captures[0]?.h1 || report.captures[0]?.title || ''
  const headlineAfter =
    brief.headline?.after ||
    report.captures[report.captures.length - 1]?.h1 ||
    report.captures[report.captures.length - 1]?.title ||
    ''
  const headlineChanged = Boolean(brief.headline?.changed)

  const priceText = brief.price
    ? brief.price.changed
      ? `${brief.price.before} → ${brief.price.after}`
      : `${brief.price.after} (unchanged in sample)`
    : 'No monthly price range read'

  const latestPackaging =
    brief.packaging?.latest ??
    [...report.captures].reverse().find((c) => c.packaging)?.packaging ??
    null
  const badges = packagingBadges(latestPackaging)
  const rows = pickReceiptRows(growth, aspect === '4:5' ? 4 : 3)

  const footerText = `Source: web.archive.org · sampled ${brief.sampled}/${brief.listed} · gaps unread · no revenue/causal claim`
  const ariaLabel = `Growth Documentary teardown receipt for ${target}`

  if (aspect === '16:9') {
    const pad = 28
    const cardX = pad
    const cardY = pad
    const cardW = width - pad * 2
    const cardH = height - pad * 2
    const mastH = 112

    const headlineText = headlineAfter
      ? `“${headlineAfter}”`
      : 'No headline readable in sampled captures.'
    const headlineLines = wrapLines(headlineText, 46, 2)

    const leftX = cardX + 36
    const rightX = cardX + 610
    const bodyTop = cardY + mastH + 34

    // Packaging badges laid out in a neat row across card width
    const packY = bodyTop + 178
    const badgeGap = 12
    const availW = cardW - 72
    const badgeW = Math.floor((availW - badgeGap * (badges.length - 1)) / badges.length)

    const receiptsTop = packY + 86

    const badgeSvg = badges
      .map((badge, i) => {
        const bx = leftX + i * (badgeW + badgeGap)
        const valColor =
          badge.tone === 'good' ? p.good : badge.tone === 'unread' ? p.unread : p.ink
        return [
          `<g>`,
          `<rect x="${bx}" y="${packY}" width="${badgeW}" height="58" rx="6" fill="${p.pillBg}" stroke="${p.pillBorder}" stroke-width="1" />`,
          `<text x="${bx + 12}" y="${packY + 21}" font-family="${FONT_MONO}" font-size="10" font-weight="600" letter-spacing="1.2" fill="${p.muted}">${escapeXml(badge.label.toUpperCase())}</text>`,
          `<text x="${bx + 12}" y="${packY + 43}" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="${valColor}">${escapeXml(truncate(badge.value, Math.max(12, Math.floor((badgeW - 24) / 7.5))))}</text>`,
          `</g>`,
        ].join('')
      })
      .join('')

    const rowsSvg =
      rows.length > 0
        ? rows
            .map((event, idx) => {
              const ry = receiptsTop + 26 + idx * 46
              const tagText = event.tag ? ` [${event.tag}]` : ''
              const titleStr = truncate(`${event.title}${tagText}`, 34)
              const detailStr = eventSummary(event, 54)
              return [
                `<g>`,
                idx > 0
                  ? `<line x1="${leftX}" y1="${ry - 18}" x2="${cardX + cardW - 36}" y2="${ry - 18}" stroke="${p.dash}" stroke-width="1" stroke-dasharray="4 4" />`
                  : '',
                `<text x="${leftX}" y="${ry + 6}" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" fill="${p.muted}">${escapeXml(truncate(event.label, 14))}</text>`,
                `<text x="${leftX + 122}" y="${ry + 6}" font-family="${FONT_SANS}" font-size="13.5" font-weight="600" fill="${p.ink}">${escapeXml(titleStr)}</text>`,
                `<text x="${leftX + 412}" y="${ry + 6}" font-family="${FONT_MONO}" font-size="12" fill="${p.muted}">${escapeXml(detailStr)}</text>`,
                `</g>`,
              ].join('')
            })
            .join('')
        : `<text x="${leftX}" y="${receiptsTop + 34}" font-family="${FONT_SANS}" font-size="14" fill="${p.muted}">No dated field changes observed in sampled captures. Gaps are unread, not unchanged.</text>`

    return [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(ariaLabel)}">`,
      `<rect width="${width}" height="${height}" fill="${p.canvas}" />`,
      `<rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="12" fill="${p.card}" stroke="${p.border}" stroke-width="1.5" />`,
      // Masthead
      `<path d="M${cardX + 12},${cardY} h${cardW - 24} a12,12 0 0 1 12,12 v${mastH - 12} h-${cardW} v-${mastH - 12} a12,12 0 0 1 12,-12 z" fill="${p.mastheadBg}" />`,
      `<text x="${leftX}" y="${cardY + 34}" font-family="${FONT_MONO}" font-size="11" font-weight="600" letter-spacing="1.6" fill="${p.mastheadMuted}">GROWTH DOCUMENTARY · FIELD RECEIPT</text>`,
      `<text x="${leftX}" y="${cardY + 76}" font-family="${FONT_SERIF}" font-size="34" font-weight="600" letter-spacing="-0.8" fill="${p.mastheadFg}">${escapeXml(truncate(target, 42))}</text>`,
      `<text x="${cardX + cardW - 36}" y="${cardY + 36}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" font-weight="600" letter-spacing="1.2" fill="${p.mastheadMuted}">${escapeXml(coverageBadge)}</text>`,
      `<text x="${cardX + cardW - 36}" y="${cardY + 62}" text-anchor="end" font-family="${FONT_MONO}" font-size="13" fill="${p.mastheadFg}">${escapeXml(periodLabel)}</text>`,
      `<text x="${cardX + cardW - 36}" y="${cardY + 84}" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" fill="${p.mastheadMuted}">${escapeXml(sampledFraction)}</text>`,

      // Top row: Left headline shift, Right monthly price delta + counts
      `<text x="${leftX}" y="${bodyTop}" font-family="${FONT_MONO}" font-size="10.5" font-weight="600" letter-spacing="1.4" fill="${p.muted}">${headlineChanged ? 'HEADLINE SHIFT (LATEST SAMPLED)' : 'LATEST SAMPLED HEADLINE'}</text>`,
      ...headlineLines.map(
        (line, idx) =>
          `<text x="${leftX}" y="${bodyTop + 34 + idx * 32}" font-family="${FONT_SERIF}" font-size="25" fill="${p.ink}">${escapeXml(line)}</text>`,
      ),
      headlineChanged && headlineBefore
        ? `<text x="${leftX}" y="${bodyTop + 106}" font-family="${FONT_SANS}" font-size="13" fill="${p.muted}">Opened as: “${escapeXml(truncate(headlineBefore, 56))}”</text>`
        : `<text x="${leftX}" y="${bodyTop + 106}" font-family="${FONT_SANS}" font-size="13" fill="${p.muted}">Verbatim archive text · ${brief.counts.pageChanges} page-field edit${brief.counts.pageChanges === 1 ? '' : 's'} observed</text>`,

      // Vertical divider
      `<line x1="${rightX - 28}" y1="${bodyTop - 10}" x2="${rightX - 28}" y2="${bodyTop + 122}" stroke="${p.dash}" stroke-width="1" stroke-dasharray="5 5" />`,

      // Right column: Monthly price delta + velocity
      `<text x="${rightX}" y="${bodyTop}" font-family="${FONT_MONO}" font-size="10.5" font-weight="600" letter-spacing="1.4" fill="${p.muted}">MONTHLY PRICE DELTA</text>`,
      `<text x="${rightX}" y="${bodyTop + 38}" font-family="${FONT_SERIF}" font-size="28" font-weight="600" fill="${p.ink}">${escapeXml(truncate(priceText, 34))}</text>`,
      `<text x="${rightX}" y="${bodyTop + 72}" font-family="${FONT_MONO}" font-size="12" fill="${p.muted}">${escapeXml(`${brief.counts.events} dated observations · ${brief.counts.pageChanges} page edits · ${brief.counts.releases} releases`)}</text>`,
      `<text x="${rightX}" y="${bodyTop + 98}" font-family="${FONT_MONO}" font-size="11.5" fill="${p.muted}">${escapeXml(
        brief.packaging && brief.packaging.shifts > 0
          ? `${brief.packaging.shifts} packaging shift${brief.packaging.shifts === 1 ? '' : 's'} detected in sample`
          : 'Monthly prices parsed from archived HTML strings',
      )}</text>`,

      // Horizontal dashed divider before packaging strip
      `<line x1="${leftX}" y1="${packY - 26}" x2="${cardX + cardW - 36}" y2="${packY - 26}" stroke="${p.dash}" stroke-width="1" stroke-dasharray="6 5" />`,
      `<text x="${leftX}" y="${packY - 8}" font-family="${FONT_MONO}" font-size="10.5" font-weight="600" letter-spacing="1.4" fill="${p.muted}">PACKAGING &amp; POSITIONING SNAPSHOT</text>`,
      badgeSvg,

      // Horizontal dashed divider before receipts
      `<line x1="${leftX}" y1="${receiptsTop - 14}" x2="${cardX + cardW - 36}" y2="${receiptsTop - 14}" stroke="${p.dash}" stroke-width="1" stroke-dasharray="6 5" />`,
      `<text x="${leftX}" y="${receiptsTop + 4}" font-family="${FONT_MONO}" font-size="10.5" font-weight="600" letter-spacing="1.4" fill="${p.muted}">TOP DATED RECEIPTS</text>`,
      rowsSvg,

      // Footer provenance bar
      `<line x1="${cardX}" y1="${cardY + cardH - 46}" x2="${cardX + cardW}" y2="${cardY + cardH - 46}" stroke="${p.border}" stroke-width="1" />`,
      `<text x="${leftX}" y="${cardY + cardH - 18}" font-family="${FONT_MONO}" font-size="11.5" fill="${p.muted}">${escapeXml(footerText)}</text>`,
      `<text x="${cardX + cardW - 36}" y="${cardY + cardH - 18}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="${p.muted}">Checked ${escapeXml(report.checkedAt.slice(0, 10))} UTC</text>`,
      `</svg>`,
    ].join('')
  }

  // 4:5 Portrait Carousel Receipt Card (1080 × 1350)
  const pad = 36
  const cardX = pad
  const cardY = pad
  const cardW = width - pad * 2
  const cardH = height - pad * 2
  const mastH = 196
  const leftX = cardX + 44
  const contentW = cardW - 88

  const headlineText = headlineAfter
    ? `“${headlineAfter}”`
    : 'No headline readable in sampled captures.'
  const headlineLines = wrapLines(headlineText, 34, 3)

  const section1Y = cardY + mastH + 46
  const priceY = section1Y + 190
  const packY = priceY + 126
  const receiptsY = packY + 236

  // 2-column grid for packaging badges in 4:5 portrait
  const colGap = 16
  const cellW = Math.floor((contentW - colGap) / 2)
  const packBadgesSvg = badges
    .map((badge, idx) => {
      const col = idx % 2
      const row = Math.floor(idx / 2)
      const isLastOdd = idx === badges.length - 1 && badges.length % 2 === 1
      const bx = leftX + col * (cellW + colGap)
      const by = packY + 18 + row * 64
      const bw = isLastOdd ? contentW : cellW
      const valColor =
        badge.tone === 'good' ? p.good : badge.tone === 'unread' ? p.unread : p.ink
      return [
        `<g>`,
        `<rect x="${bx}" y="${by}" width="${bw}" height="54" rx="8" fill="${p.pillBg}" stroke="${p.pillBorder}" stroke-width="1" />`,
        `<text x="${bx + 16}" y="${by + 20}" font-family="${FONT_MONO}" font-size="10.5" font-weight="600" letter-spacing="1.2" fill="${p.muted}">${escapeXml(badge.label.toUpperCase())}</text>`,
        `<text x="${bx + 16}" y="${by + 41}" font-family="${FONT_SANS}" font-size="15" font-weight="600" fill="${valColor}">${escapeXml(truncate(badge.value, isLastOdd ? 56 : 26))}</text>`,
        `</g>`,
      ].join('')
    })
    .join('')

  const portraitRowsSvg =
    rows.length > 0
      ? rows
          .map((event, idx) => {
            const ry = receiptsY + 34 + idx * 88
            const tagText = event.tag ? ` [${event.tag}]` : ''
            return [
              `<g>`,
              idx > 0
                ? `<line x1="${leftX}" y1="${ry - 22}" x2="${leftX + contentW}" y2="${ry - 22}" stroke="${p.dash}" stroke-width="1" stroke-dasharray="5 5" />`
                : '',
              `<text x="${leftX}" y="${ry}" font-family="${FONT_MONO}" font-size="12" font-weight="600" fill="${p.muted}">${escapeXml(event.label.toUpperCase())} · ${escapeXml(event.source.toUpperCase())}</text>`,
              `<text x="${leftX}" y="${ry + 25}" font-family="${FONT_SANS}" font-size="16" font-weight="600" fill="${p.ink}">${escapeXml(truncate(`${event.title}${tagText}`, 58))}</text>`,
              `<text x="${leftX}" y="${ry + 48}" font-family="${FONT_MONO}" font-size="13" fill="${p.muted}">${escapeXml(eventSummary(event, 68))}</text>`,
              `</g>`,
            ].join('')
          })
          .join('')
      : `<text x="${leftX}" y="${receiptsY + 42}" font-family="${FONT_SANS}" font-size="16" fill="${p.muted}">No dated field changes observed in sampled captures.</text>`

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(ariaLabel)}">`,
    `<rect width="${width}" height="${height}" fill="${p.canvas}" />`,
    `<rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="14" fill="${p.card}" stroke="${p.border}" stroke-width="1.5" />`,
    // Masthead
    `<path d="M${cardX + 14},${cardY} h${cardW - 28} a14,14 0 0 1 14,14 v${mastH - 14} h-${cardW} v-${mastH - 14} a14,14 0 0 1 14,-14 z" fill="${p.mastheadBg}" />`,
    `<text x="${leftX}" y="${cardY + 44}" font-family="${FONT_MONO}" font-size="12.5" font-weight="600" letter-spacing="1.8" fill="${p.mastheadMuted}">GROWTH DOCUMENTARY · TEARDOWN RECEIPT</text>`,
    `<text x="${cardX + cardW - 44}" y="${cardY + 44}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" font-weight="600" letter-spacing="1.2" fill="${p.mastheadMuted}">${escapeXml(coverageBadge)}</text>`,
    `<text x="${leftX}" y="${cardY + 108}" font-family="${FONT_SERIF}" font-size="44" font-weight="600" letter-spacing="-1" fill="${p.mastheadFg}">${escapeXml(truncate(target, 30))}</text>`,
    `<text x="${leftX}" y="${cardY + 154}" font-family="${FONT_MONO}" font-size="15" fill="${p.mastheadFg}">${escapeXml(periodLabel)}   ·   ${escapeXml(sampledFraction)}</text>`,

    // Section 1: Headline shift
    `<text x="${leftX}" y="${section1Y}" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" letter-spacing="1.5" fill="${p.muted}">${headlineChanged ? 'HEADLINE SHIFT (LATEST SAMPLED)' : 'LATEST SAMPLED HEADLINE'}</text>`,
    ...headlineLines.map(
      (line, idx) =>
        `<text x="${leftX}" y="${section1Y + 42 + idx * 40}" font-family="${FONT_SERIF}" font-size="33" fill="${p.ink}">${escapeXml(line)}</text>`,
    ),
    headlineChanged && headlineBefore
      ? `<text x="${leftX}" y="${section1Y + 162}" font-family="${FONT_SANS}" font-size="15" fill="${p.muted}">Opened as: “${escapeXml(truncate(headlineBefore, 64))}”</text>`
      : `<text x="${leftX}" y="${section1Y + 162}" font-family="${FONT_SANS}" font-size="15" fill="${p.muted}">Verbatim archived text · ${brief.counts.pageChanges} page-field edit${brief.counts.pageChanges === 1 ? '' : 's'}</text>`,

    // Section 2: Monthly price delta
    `<line x1="${leftX}" y1="${priceY - 22}" x2="${leftX + contentW}" y2="${priceY - 22}" stroke="${p.dash}" stroke-width="1" stroke-dasharray="6 5" />`,
    `<text x="${leftX}" y="${priceY + 6}" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" letter-spacing="1.5" fill="${p.muted}">MONTHLY PRICE DELTA</text>`,
    `<text x="${leftX}" y="${priceY + 52}" font-family="${FONT_SERIF}" font-size="36" font-weight="600" fill="${p.ink}">${escapeXml(truncate(priceText, 38))}</text>`,
    `<text x="${leftX}" y="${priceY + 84}" font-family="${FONT_MONO}" font-size="13.5" fill="${p.muted}">${escapeXml(`${brief.counts.events} dated observations · ${brief.counts.pageChanges} page edits · ${brief.counts.releases} releases`)}</text>`,

    // Section 3: Packaging snapshot
    `<line x1="${leftX}" y1="${packY - 24}" x2="${leftX + contentW}" y2="${packY - 24}" stroke="${p.dash}" stroke-width="1" stroke-dasharray="6 5" />`,
    `<text x="${leftX}" y="${packY + 2}" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" letter-spacing="1.5" fill="${p.muted}">PACKAGING &amp; POSITIONING SNAPSHOT</text>`,
    packBadgesSvg,

    // Section 4: Top dated receipts
    `<line x1="${leftX}" y1="${receiptsY - 22}" x2="${leftX + contentW}" y2="${receiptsY - 22}" stroke="${p.dash}" stroke-width="1" stroke-dasharray="6 5" />`,
    `<text x="${leftX}" y="${receiptsY + 4}" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" letter-spacing="1.5" fill="${p.muted}">DATED RECEIPTS</text>`,
    portraitRowsSvg,

    // Footer provenance
    `<line x1="${cardX}" y1="${cardY + cardH - 68}" x2="${cardX + cardW}" y2="${cardY + cardH - 68}" stroke="${p.border}" stroke-width="1" />`,
    `<text x="${leftX}" y="${cardY + cardH - 38}" font-family="${FONT_MONO}" font-size="12.5" fill="${p.muted}">${escapeXml(footerText)}</text>`,
    `<text x="${leftX}" y="${cardY + cardH - 16}" font-family="${FONT_MONO}" font-size="11.5" fill="${p.muted}">Checked ${escapeXml(report.checkedAt.slice(0, 10))} UTC · Verified snapshot URLs in full report</text>`,
    `</svg>`,
  ].join('')
}

/**
 * Rasterizes a standalone receipt SVG into a 2x PNG Blob via an offscreen canvas.
 */
export async function renderReceiptPng(
  svg: string,
  width: number,
  height: number,
): Promise<Blob> {
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(svgBlob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('Could not rasterize receipt SVG'))
      image.src = url
    })
    const scale = 2
    const canvas = document.createElement('canvas')
    canvas.width = width * scale
    canvas.height = height * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context is unavailable')
    ctx.scale(scale, scale)
    ctx.drawImage(img, 0, 0, width, height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Could not encode receipt PNG'))
      }, 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}
