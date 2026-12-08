/**
 * Pure AST extraction of structured packaging & positioning signals from HTML.
 *
 * Every extracted fact carries an exact verbatim DOM excerpt, element tag, and
 * source URL. When a page has no readable pricing surface (no prices and no
 * named tiers), absent markers stay `'unknown'` (gap) rather than `'absent'`.
 */

import { parse } from 'parse5'
import type {
  BillingUnitKind,
  CtaVerbKind,
  PackagingFlag,
  PackagingReceipt,
  PackagingSignals,
} from '../shared/packaging.js'
import { pricesIn } from './core.js'

type HtmlAttr = { name: string; value: string }
type HtmlNode = {
  nodeName: string
  tagName?: string
  value?: string
  attrs?: HtmlAttr[]
  childNodes?: HtmlNode[]
}

const SKIP_TAGS = new Set(['script', 'style', 'template', 'noscript', 'svg'])
const TEXT_CANDIDATE_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'li',
  'span',
  'div',
  'td',
  'th',
  'a',
  'button',
  'label',
  'strong',
  'em',
  'small',
])
const TIER_HEADING_TAGS = new Set(['h2', 'h3', 'h4', 'th'])
const CHROME_TAGS = new Set(['header', 'nav', 'footer'])

const TIER_NAMES = [
  'Pro Unlimited',
  'Free',
  'Hobby',
  'Personal',
  'Starter',
  'Basic',
  'Standard',
  'Essential',
  'Plus',
  'Pro',
  'Teams',
  'Team',
  'Business',
  'Growth',
  'Scale',
  'Premium',
  'Enterprise',
  'Custom',
  'Agency',
  'Organization',
] as const

const TIER_REGEX = new RegExp(`\\b(${TIER_NAMES.join('|')})\\b`, 'gi')
const TIER_CLASS_OR_ID = /(?:plan|tier|pricing|card-title)/i
const NON_TIER_HEADING =
  /^(?:compare|frequently|why\b|how\b|built\s+for|pricing\s+for|plans?\s+for|choose\b|trusted\s+by|everything\s+in|included\s+in|questions)/i

const FREE_TIER_RE =
  /(?:\$0\b|free\s+forever|forever\s+free|free\s+(?:plan|tier|edition|account)|\bstart\s+for\s+free\b)/i
const FREE_TRIAL_RE =
  /\b(?:\d+[-\s]?day\s+free(?:\s+trial)?|free\s+trial|try\b.{0,24}\bfor\s+free|start\s+(?:your\s+)?free\s+trial)\b/i
const ENTERPRISE_GATE_RE =
  /\b(?:contact\s+sales|talk\s+to\s+sales|speak\s+(?:with|to)\s+sales|book\s+a\s+demo|request\s+a\s+demo|schedule\s+a\s+demo|custom\s+pricing|get\s+a\s+quote)\b/i

const BILLING_PATTERNS: ReadonlyArray<{ kind: BillingUnitKind; regex: RegExp }> = [
  {
    kind: 'per-seat',
    regex:
      /(?:\bper\s+(?:user|seat|member|editor|agent|admin|person)\b|\/\s*(?:user|seat|member|editor|agent|admin)\b)/i,
  },
  {
    kind: 'credits',
    regex: /\b(?:credits?\s*(?:\/\s*mo|per\s+month|included|pack)|per\s+[\d,]+\s+credits?)\b/i,
  },
  {
    kind: 'usage',
    regex:
      /\b(?:usage[-\s]based|pay\s+as\s+you\s+go|metered|per\s+(?:[\d,]+\s+)?(?:api\s+call|request|event|gb|token|minute|execution)s?)\b/i,
  },
  {
    kind: 'annual',
    regex:
      /(?:\bbilled\s+(?:annually|yearly)\b|\bper\s+year\b|\/\s*(?:yr|year)\b|\bannual\s+billing\b)/i,
  },
  {
    kind: 'flat-monthly',
    regex:
      /\b(?:flat\s+(?:rate|monthly|fee)|unlimited\s+(?:users|seats)|per\s+(?:month|mo)\s+flat)\b/i,
  },
  {
    kind: 'one-time',
    regex: /\b(?:one[-\s]time\s+(?:payment|fee|purchase)|pay\s+once|lifetime\s+access)\b/i,
  },
  {
    kind: 'custom',
    regex: /\b(?:custom\s+(?:pricing|plan|quote|billing))\b/i,
  },
]

const SKIP_CTA_TEXT =
  /^(?:log\s*in|sign\s*in|login|signin|pricing|plans?|docs?|documentation|blog|careers?|jobs?|privacy(?:\s+policy)?|terms(?:\s+of\s+(?:service|use))?|skip\s+to\b.*|home|about(?:\s+us)?|support|help|status|security|changelog|contact|menu|close|learn\s+more)$/i

const CTA_VERBS: ReadonlyArray<{ kind: CtaVerbKind; regex: RegExp }> = [
  {
    kind: 'start-free',
    regex: /\b(?:start\s+(?:for\s+)?free|get\s+started\s+(?:for\s+)?free|start\s+free|create\s+(?:a\s+)?free\s+account)\b/i,
  },
  {
    kind: 'try-free',
    regex: /\b(?:try\b.{0,20}\bfree|start\s+(?:your\s+)?(?:\d+[-\s]?day\s+)?free\s+trial|free\s+trial)\b/i,
  },
  {
    kind: 'contact-sales',
    regex: /\b(?:contact\s+sales|talk\s+to\s+sales|speak\s+(?:with|to)\s+sales|get\s+a\s+quote)\b/i,
  },
  {
    kind: 'book-demo',
    regex: /\b(?:book\s+a?\s*demo|request\s+a?\s*demo|schedule\s+a?\s*demo|get\s+a?\s*demo)\b/i,
  },
  {
    kind: 'buy-now',
    regex: /\b(?:buy\s+now|purchase|subscribe|upgrade(?:\s+now)?|choose\s+(?:plan|pro|starter|team|business))\b/i,
  },
  {
    kind: 'sign-up',
    regex: /\b(?:sign\s*up|create\s+(?:an?\s+)?account|register|join\s+now)\b/i,
  },
  {
    kind: 'get-started',
    regex: /\b(?:get\s+started|start\s+now|start\s+building|launch\s+now)\b/i,
  },
]

const cleanText = (value: string): string => value.replace(/\s+/g, ' ').trim()

const attrOf = (node: HtmlNode, name: string): string =>
  node.attrs?.find((attr) => attr.name.toLowerCase() === name)?.value ?? ''

const canonicalTierName = (raw: string): string => {
  const lower = raw.toLowerCase()
  return TIER_NAMES.find((name) => name.toLowerCase() === lower) ?? raw
}

function visibleText(node: HtmlNode | undefined): string {
  if (!node) return ''
  if (node.nodeName === '#text') return node.value ?? ''
  if (node.nodeName === '#comment' || node.nodeName === '#documentType') return ''
  if (node.tagName && SKIP_TAGS.has(node.tagName)) return ''
  let out = ''
  for (const child of node.childNodes ?? []) out += ` ${visibleText(child)}`
  return out
}

function findBody(node: HtmlNode | undefined): HtmlNode | undefined {
  if (!node) return undefined
  if (node.tagName === 'body') return node
  if (node.tagName && SKIP_TAGS.has(node.tagName)) return undefined
  for (const child of node.childNodes ?? []) {
    const found = findBody(child)
    if (found) return found
  }
  return undefined
}

/** Extract a <= maxLen verbatim substring centered around the match when text is long. */
function excerptAround(text: string, regex: RegExp, maxLen = 140): string {
  if (text.length <= maxLen) return text
  const match = regex.exec(text)
  if (!match) return text.slice(0, maxLen).trim()
  const matchStart = match.index
  const matchEnd = matchStart + match[0].length
  if (matchEnd <= maxLen) return text.slice(0, maxLen).trim()
  const half = Math.floor((maxLen - match[0].length) / 2)
  let start = Math.max(0, matchStart - half)
  let end = Math.min(text.length, start + maxLen)
  if (end - start < maxLen) start = Math.max(0, end - maxLen)
  return text.slice(start, end).trim()
}

type MatchedNode = { node: HtmlNode; tag: string; text: string }

/**
 * Find the tightest (most specific descendant) element matching `predicate` in
 * document order. This ensures a `<button>` or `<p>` wins over an enclosing
 * `<div>` wrapper so tag + excerpt stay tight and verbatim.
 */
function findTightestMatches(
  root: HtmlNode,
  predicate: (node: HtmlNode, tag: string, text: string) => boolean,
  allowedTags: ReadonlySet<string> = TEXT_CANDIDATE_TAGS,
): MatchedNode[] {
  const results: MatchedNode[] = []

  const walk = (node: HtmlNode): boolean => {
    if (node.tagName && SKIP_TAGS.has(node.tagName)) return false
    let descendantMatched = false
    for (const child of node.childNodes ?? []) {
      if (walk(child)) descendantMatched = true
    }
    if (descendantMatched) return true
    if (node.tagName && allowedTags.has(node.tagName)) {
      const text = cleanText(visibleText(node))
      if (text && predicate(node, node.tagName, text)) {
        results.push({ node, tag: node.tagName, text })
        return true
      }
    }
    return false
  }

  walk(root)
  return results
}

type TierEntry = { receipt: PackagingReceipt; parent: HtmlNode | null }

function extractTiers(body: HtmlNode, url: string): TierEntry[] {
  const seen = new Set<string>()
  const entries: TierEntry[] = []

  const walk = (node: HtmlNode, parent: HtmlNode | null): boolean => {
    if (node.tagName && SKIP_TAGS.has(node.tagName)) return false
    let childMatched = false
    for (const child of node.childNodes ?? []) {
      if (walk(child, node)) childMatched = true
    }
    if (childMatched) return true
    if (!node.tagName) return false

    const tag = node.tagName
    const cls = attrOf(node, 'class')
    const id = attrOf(node, 'id')
    const isTierCandidate =
      TIER_HEADING_TAGS.has(tag) || TIER_CLASS_OR_ID.test(cls) || TIER_CLASS_OR_ID.test(id)
    if (!isTierCandidate) return false

    const text = cleanText(visibleText(node))
    if (text.length < 2 || text.length > 40) return false
    if (NON_TIER_HEADING.test(text)) return false
    const wordCount = text.split(/\s+/).length
    if (wordCount > 4) return false

    const matches = Array.from(text.matchAll(TIER_REGEX)).map((m) => canonicalTierName(m[1]!))
    const unique = Array.from(new Set(matches))
    // Skip comparison headers like "Free vs Pro" that mention multiple distinct tiers.
    if (unique.length !== 1) return false

    const value = unique[0]!
    if (!seen.has(value) && entries.length < 8) {
      seen.add(value)
      entries.push({
        receipt: {
          value,
          excerpt: text.slice(0, 140),
          tag,
          url,
        },
        parent,
      })
    }
    return true
  }

  walk(body, null)
  return entries
}

function extractPrimaryCta(
  body: HtmlNode,
  url: string,
): (PackagingReceipt & { value: CtaVerbKind }) | null {
  type CtaCandidate = {
    tag: string
    text: string
    inChrome: boolean
    inHeroOrPricing: boolean
    verb: CtaVerbKind | null
  }
  const candidates: CtaCandidate[] = []

  const walk = (node: HtmlNode, inChrome: boolean, inHeroOrPricing: boolean) => {
    if (node.tagName && SKIP_TAGS.has(node.tagName)) return
    const tag = node.tagName
    const nextChrome = inChrome || Boolean(tag && CHROME_TAGS.has(tag))
    const clsAndId = `${attrOf(node, 'class')} ${attrOf(node, 'id')}`
    const nextHeroOrPricing =
      inHeroOrPricing || /(?:hero|pricing|plan|tier|cta|primary|btn)/i.test(clsAndId)

    if (tag === 'a' || tag === 'button') {
      const text = cleanText(visibleText(node))
      if (text.length >= 2 && text.length <= 80 && !SKIP_CTA_TEXT.test(text)) {
        const matchedVerb = CTA_VERBS.find((entry) => entry.regex.test(text))?.kind ?? null
        candidates.push({
          tag,
          text,
          inChrome: nextChrome,
          inHeroOrPricing: nextHeroOrPricing,
          verb: matchedVerb,
        })
      }
      return
    }

    for (const child of node.childNodes ?? []) {
      walk(child, nextChrome, nextHeroOrPricing)
    }
  }

  walk(body, false, false)

  const outsideChrome = candidates.filter((c) => !c.inChrome)
  const pool = outsideChrome.length > 0 ? outsideChrome : candidates

  const explicit = pool.find((c) => c.verb !== null)
  if (explicit && explicit.verb) {
    return {
      value: explicit.verb,
      excerpt: explicit.text.slice(0, 80),
      tag: explicit.tag,
      url,
    }
  }

  const prominent = pool.find((c) => c.inHeroOrPricing)
  if (prominent) {
    return {
      value: 'other',
      excerpt: prominent.text.slice(0, 80),
      tag: prominent.tag,
      url,
    }
  }

  return null
}

/** Extract structured packaging & positioning signals with verbatim DOM receipts. */
export function extractPackaging(html: string, url: string): PackagingSignals {
  const doc = parse(html) as unknown as HtmlNode
  const body = findBody(doc) ?? doc
  const prices = pricesIn(html)
  const tierEntries = extractTiers(body, url)
  const tiers = tierEntries.map((entry) => entry.receipt)
  const hasPricingSurface = prices.length > 0 || tiers.length > 0

  const makeFlag = (
    match: MatchedNode | null,
    value: string,
    regex: RegExp,
  ): PackagingFlag => {
    if (match) {
      return {
        state: 'present',
        receipt: {
          value,
          excerpt: excerptAround(match.text, regex, 140),
          tag: match.tag,
          url,
        },
      }
    }
    return { state: hasPricingSurface ? 'absent' : 'unknown', receipt: null }
  }

  const freeTierMatches = findTightestMatches(
    body,
    (_node, _tag, text) => FREE_TIER_RE.test(text) && !FREE_TRIAL_RE.test(text),
  )
  let freeTier: PackagingFlag = makeFlag(freeTierMatches[0] ?? null, 'free-tier', FREE_TIER_RE)

  if (freeTier.state !== 'present') {
    const freeNamedTier = tierEntries.find(
      (entry) => entry.receipt.value === 'Free' || entry.receipt.value === 'Hobby',
    )
    if (freeNamedTier) {
      const parentText = cleanText(visibleText(freeNamedTier.parent ?? undefined))
      if (/(?:\$0\b|\bfree\b)/i.test(parentText) && !FREE_TRIAL_RE.test(parentText)) {
        freeTier = {
          state: 'present',
          receipt: {
            value: 'free-tier',
            excerpt: freeNamedTier.receipt.excerpt,
            tag: freeNamedTier.receipt.tag,
            url,
          },
        }
      }
    }
  }

  const freeTrialMatches = findTightestMatches(body, (_node, _tag, text) =>
    FREE_TRIAL_RE.test(text),
  )
  const freeTrial = makeFlag(freeTrialMatches[0] ?? null, 'free-trial', FREE_TRIAL_RE)

  const enterpriseMatches = findTightestMatches(body, (_node, _tag, text) =>
    ENTERPRISE_GATE_RE.test(text),
  )
  const enterpriseGate = makeFlag(
    enterpriseMatches[0] ?? null,
    'enterprise-gate',
    ENTERPRISE_GATE_RE,
  )

  const billingUnits: Array<PackagingReceipt & { value: BillingUnitKind }> = []
  for (const { kind, regex } of BILLING_PATTERNS) {
    if (billingUnits.length >= 6) break
    const matches = findTightestMatches(body, (_node, _tag, text) => regex.test(text))
    if (matches.length > 0) {
      const hit = matches[0]!
      billingUnits.push({
        value: kind,
        excerpt: excerptAround(hit.text, regex, 140),
        tag: hit.tag,
        url,
      })
    }
  }

  const primaryCta = extractPrimaryCta(body, url)

  return {
    tiers,
    freeTier,
    freeTrial,
    enterpriseGate,
    billingUnits,
    primaryCta,
  }
}
