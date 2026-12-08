# Growth Documentary v1.0 Upgrade Specification

- **Status:** Architecture & Parallel Implementation Spec (v0.12.0 → v1.0.0)
- **Repository:** `/workspace/projects/growth-documentary`
- **Soul / Non-Negotiable Invariant:** Every claim is dated and linked to its primary snapshot or verbatim DOM receipt. Missing lanes say `unread` (never zero). Unreadable fields are gaps (never deletions). Thin runs refuse to invent a narrative. Zero revenue, traffic, conversion, or causal claims.

---

## 1. Baseline Audit (v0.12.0)

Verified read-only on `main` (`fbfefbd`, tag `v0.12.0`), Node `v26.13.1`, pnpm `11.15.1`:

| Check | Command | Baseline Result |
|---|---|---|
| Git status | `git status -sb` | Clean working tree on `main...origin/main` |
| Unit & contract tests | `pnpm test` (`vitest run`) | **23 test files, 248 passed, 0 failed** (441ms) |
| Type-check & production build | `pnpm build` (`tsc -b && vite build`) | **Pass** (464ms; 0 TS errors) |
| Linter | `pnpm lint` (`oxlint server src`) | **Pass** (0 errors, 2 warnings: `react(only-export-components)` in `src/components/ui/button.tsx:48` and `badge.tsx:33`) |

### Architectural Strengths to Preserve
1. **Strict framework-free `server/` core:** `core.ts`, `archive.ts`, `live.ts`, `site.ts`, `sitegraph.ts`, `feeds.ts`, `jobs.ts`, `mentions.ts`, `arquivo.ts`, `sources.ts`, `store.ts` all accept injectable `fetchImpl`/`lookupImpl`/`timeoutMs` and enforce SSRF/DNS-pinning + `robots.txt` guards.
2. **Pure, client-safe `shared/` boundary:** Type definitions, runtime type guards (`isTimeline`, `isGrowthTimeline`, `isSignalsReport`, etc.), LCS diffs (`shared/compare.ts`), coverage gate (`shared/coverage.ts`), chapters (`shared/chapters.ts`), brief (`shared/growthBrief.ts`), and documentary (`shared/documentary.ts`) cannot fetch and cannot invent data.
3. **Editorial "Field Receipt" design system (`docs/DESIGN.md`, `src/index.css`):** Fraunces Variable display, Instrument Sans body/controls, JetBrains Mono metadata, Day/Paper/Night skins, 1px hairline edges, dashed receipt dividers, 44px mobile touch targets, 0 axe-core WCAG 2.1 A/AA violations.
4. **Clean NodeNext ESM imports in `server/` and `shared/`:** Zero `.ts` extension imports in `server/` or `shared/` (every import already uses `.js` extensions). *Runtime note verified empirically:* raw `node` cannot directly import `.ts` files that reference `./archive.js` without emitting JS first — therefore v1.0 adds a fast `tsconfig.server.json` emitting `dist-server/` as part of `pnpm build` so CLI and MCP binaries run cleanly on Node 22/24/26 with **zero new runtime dependencies**.

### Concrete Gaps Addressed in v1.0
1. **Shallow HTML extraction:** `readVisibleFields` only reads `<title>`, first `<h1>`, and raw `$` regex matches. It misses packaging structure (tier names, free-tier presence/removal, enterprise `"Contact sales"` gating, billing units like seat/usage/credits, primary CTA verb).
2. **Single-target only:** Operators comparing 2–3 rivals in a category must open separate tabs and eyeball dates manually.
3. **Weak product velocity discovery:** `server/feeds.ts` only checks generic blog feeds (`/feed`, `/rss.xml`, `/feed.xml`, `/blog/feed`, max 2) on the target origin; it ignores public GitHub Releases Atom feeds (`github.com/<org>/<repo>/releases.atom`) and dedicated `/changelog` RSS/Atom feeds.
4. **No visual/storyboard export for decks & video:** Users can export CSV/JSON/Markdown, but cannot export a crisp shareable PNG/SVG Teardown Receipt Card or a structured Documentary Storyboard JSON.
5. **No agent/automation interface:** No CLI for live-vs-archive watch diffs (`gd diff <url>`) and no thin MCP interface for agentic workflows.

---

## 2. Parallel Builder Ownership Map (Zero File Overlap)

Two builders can execute v1.0 cleanly in parallel with **zero overlapping files**:

| Slice | Owner | Exclusive Files (Create / Edit) | Must NOT Touch |
|---|---|---|---|
| **Slice A: Backend + Shared + CLI/MCP** | `gd-backend` | `shared/*` (all files)<br>`server/*` (all files)<br>`scripts/gd-cli.mjs`, `scripts/gd-mcp.mjs`<br>`package.json`, `tsconfig.server.json`, `.gitignore`<br>`tests/packaging.test.ts`, `tests/releases.test.ts`, `tests/battle.test.ts`, `tests/cli.test.ts`, `tests/mcp.test.ts`<br>Updates to `tests/api.test.ts`, `tests/core.test.ts`, `tests/contract.test.ts`, `tests/growth.test.ts`, `tests/signals.test.ts`, `tests/documentary.test.ts`, `tests/growthBrief.test.ts`, `tests/compare.test.ts` | `src/**`<br>`tests/export.test.ts`<br>`tests/receiptCard.test.ts`<br>`tests/storyboard.test.ts` |
| **Slice B: Frontend + Editorial UI + Exports** | `gd-frontend` | `src/**` (all components, libs, CSS)<br>`tests/receiptCard.test.ts`, `tests/storyboard.test.ts`<br>Updates to `tests/export.test.ts` | `server/**`<br>`shared/**`<br>`scripts/**`<br>`package.json`, `tsconfig.server.json`, `.gitignore`<br>Any server/shared test files |

> **Parallel Execution & Merge Note:** Because `src/` imports types from `shared/`, Section 3 below defines the **exact verbatim TypeScript interfaces, union members, and function signatures** for every `shared/` module. Either:
> 1. Run `gd-backend` to land `shared/` + `server/` + `scripts/` while `gd-frontend` builds against the exact verbatim contracts in Section 3 (merging both branches with zero merge conflicts, then running `pnpm check`), OR
> 2. Merge `gd-backend`'s `shared/` contracts into `main` first if running live `tsc` inside `gd-frontend`'s worktree.
>
> **Important Backward-Compatibility Rule:** Every new field added to `Capture`, `LiveCheck`, `Change`, `GrowthEvent`, `GrowthTimeline`, `GrowthBrief`, and `SignalsReport` is **optional** (`?:`) on the wire/type guard so all existing frozen saved reports in `data/reports.json` and all 248 baseline tests remain valid without migration.

---

## 3. Exact Shared TypeScript Contracts (`shared/`)

`gd-backend` MUST implement these exact exported names, types, and runtime guards. `gd-frontend` MUST consume these exact signatures.

### 3.1 `shared/packaging.ts` (NEW)

```ts
export type PackagingFlagState = 'present' | 'absent' | 'unknown'

export type BillingUnitKind =
  | 'per-seat'
  | 'flat-monthly'
  | 'annual'
  | 'usage'
  | 'credits'
  | 'one-time'
  | 'custom'

export type CtaVerbKind =
  | 'start-free'
  | 'try-free'
  | 'buy-now'
  | 'contact-sales'
  | 'book-demo'
  | 'sign-up'
  | 'get-started'
  | 'other'

/** Every extracted packaging fact MUST carry an exact verbatim DOM excerpt and source URL. */
export type PackagingReceipt = {
  /** Normalized canonical value (e.g. 'Enterprise', 'per-seat', 'contact-sales'). */
  value: string
  /** Exact verbatim visible text extracted from the DOM node (max 140 chars). */
  excerpt: string
  /** HTML tag that produced the excerpt (e.g. 'h2', 'h3', 'a', 'button', 'p', 'li', 'th'). */
  tag: string
  /** Wayback capture URL (or live finalUrl for LiveCheck). */
  url: string
}

export type PackagingFlag = {
  /**
   * 'present' = explicit DOM marker found (receipt is non-null).
   * 'absent'  = pricing surface readable (prices or tiers found) and marker not observed.
   * 'unknown' = no readable pricing surface; never treat as absent/removed.
   */
  state: PackagingFlagState
  receipt: PackagingReceipt | null
}

export type PackagingSignals = {
  /** Named plan/tier headings found on the page (deduped, capped at 8). */
  tiers: PackagingReceipt[]
  /** Explicit free plan ($0 / Free forever / Free tier), distinct from free trials. */
  freeTier: PackagingFlag
  /** Explicit free trial signal (14-day free trial / Try for free). */
  freeTrial: PackagingFlag
  /** Explicit enterprise sales gating (Contact sales / Book a demo / Custom pricing). */
  enterpriseGate: PackagingFlag
  /** Detected billing unit kinds (deduped by `value`, capped at 6). */
  billingUnits: Array<PackagingReceipt & { value: BillingUnitKind }>
  /** Primary hero/pricing call-to-action element, or null if none detected. */
  primaryCta: (PackagingReceipt & { value: CtaVerbKind }) | null
}

export type PackagingDimension =
  | 'tiers'
  | 'freeTier'
  | 'freeTrial'
  | 'enterpriseGate'
  | 'billingUnits'
  | 'primaryCta'

export type PackagingDiffItem = {
  dimension: PackagingDimension
  /** Plain-language factual summary (e.g. 'Enterprise "Contact sales" gate appeared'). */
  summary: string
  before: string
  after: string
  beforeReceipt: PackagingReceipt | null
  afterReceipt: PackagingReceipt | null
}

export type PackagingDiff = {
  changed: boolean
  items: PackagingDiffItem[]
}

export function isPackagingReceipt(value: unknown): value is PackagingReceipt
export function isPackagingFlag(value: unknown): value is PackagingFlag
export function isPackagingSignals(value: unknown): value is PackagingSignals
export function isPackagingDiffItem(value: unknown): value is PackagingDiffItem

/**
 * Pure, conservative diff between two PackagingSignals snapshots.
 * Rules:
 * - Never emits a change when either side is 'unknown' (gap, not a change).
 * - Tiers & billingUnits only diff when BOTH sides have >= 1 entry (empty side = gap).
 * - primaryCta only diffs when BOTH sides are non-null and `value` OR `excerpt` differs
 *   (case-insensitive trimmed comparison on excerpt).
 * - freeTier / freeTrial / enterpriseGate only diff on 'present' <-> 'absent' flips.
 */
export function diffPackaging(
  before: PackagingSignals | undefined,
  after: PackagingSignals | undefined,
): PackagingDiff

/** Compact single-line human summary for Change.before / Change.after and Markdown/CSV exports. */
export function formatPackagingSummary(signals: PackagingSignals): string
```

### 3.2 Updates to `shared/timeline.ts`

```ts
import type { PackagingDiffItem, PackagingSignals } from './packaging.js'

export type Capture = {
  ts: string
  label: string
  title: string
  h1: string
  prices: string[]
  url: string
  /** Optional for backward compatibility with v0.12 frozen saved reports. */
  packaging?: PackagingSignals
}

export type ChangeField = 'title' | 'headline' | 'price' | 'packaging' | 'first capture'

export type Change = {
  ts: string
  label: string
  field: ChangeField
  before: string
  after: string
  url: string
  /** Present when field === 'packaging'; carries structured verbatim DOM receipts. */
  packagingDiff?: PackagingDiffItem[]
}

export type LiveCheck = {
  domain: string
  path: string
  fetchedAt: string
  finalUrl: string
  title: string
  h1: string
  prices: string[]
  robots: 'allowed'
  packaging?: PackagingSignals
}
```

- `FIELDS` set adds `'packaging'`.
- `isCapture` validates `value.packaging === undefined || isPackagingSignals(value.packaging)`.
- `isChange` validates `value.packagingDiff === undefined || (Array.isArray(value.packagingDiff) && value.packagingDiff.every(isPackagingDiffItem))`.
- `isLiveCheck` validates `value.packaging === undefined || isPackagingSignals(value.packaging)`.
- `compareSnapshot(previous, next)` accepts optional `packaging?: PackagingSignals` on both sides and pushes `'packaging'` when `diffPackaging(previous.packaging, next.packaging).changed` is true.

### 3.3 Updates to `shared/signals.ts`

```ts
export type ReleaseProvider = 'GitHub Releases' | 'Changelog feed'

export type ReleaseEntry = {
  title: string
  url: string
  publishedAt: string | null
  summary: string
  /** Parsed tag or version string when present (e.g. 'v2.4.0'), else null. */
  tag: string | null
  provider: ReleaseProvider
}

export type ReleasesSignal = {
  status: SourceStatus
  provider: ReleaseProvider | 'mixed' | null
  repoUrl: string | null
  feedUrl: string | null
  entries: ReleaseEntry[]
  note: string
  checkedAt: string
}

export type SignalsReport = {
  domain: string
  checkedAt: string
  feeds: FeedSignal
  jobs: JobsSignal
  /** Verifiable product velocity lane (GitHub Releases Atom + Changelog RSS/Atom). */
  releases?: ReleasesSignal
}

export function isReleasesSignal(v: unknown): v is ReleasesSignal
```

- `isSignalsReport` validates `v.releases === undefined || isReleasesSignal(v.releases)` (backward compatible with existing tests, while `/api/signals` always returns `releases`).

### 3.4 Updates to `shared/growth.ts`, `shared/growthBrief.ts`, `shared/compare.ts`, `shared/coverage.ts`, `shared/documentary.ts`

- **`shared/growth.ts`:**
  - `GrowthEventSource` adds `'GitHub Releases' | 'Changelog feed'`.
  - `GrowthEvidence` adds `'published release'`.
  - `GrowthEvent` adds optional fields:
    - `field?: ChangeField` (populated on `'page change'` events so UI can reliably distinguish `'packaging'` vs `'price'` vs `'headline'` vs `'title'`)
    - `packagingDiff?: PackagingDiffItem[]`
    - `tag?: string` (for GitHub release tags like `v1.12.0`)
  - `GrowthTimeline.sources` adds optional `releases?: boolean`.
  - `buildGrowthTimeline(report, site = null, sources = null, feeds = null, releases: ReleasesSignal | null = null)`:
    - Handles `change.field === 'packaging'` → `title: 'Packaging & positioning changed'`, `packagingDiff: change.packagingDiff`, `field: 'packaging'`.
    - Merges `releases.entries` when `releases?.status === 'read'` (deduplicating against `feeds` by normalized `entry.url`), emitting `type: 'release'`, `source: entry.provider`, `evidence: entry.provider === 'GitHub Releases' ? 'published release' : 'published feed'`, `tag: entry.tag ?? undefined`.
    - Appends honest caveat for releases lane (`read` count vs unread).
  - `isGrowthTimeline` accepts optional `sources.releases` (`undefined` or `boolean`), optional `event.field`, optional `event.packagingDiff`, optional `event.tag`, and updated `SOURCES`/`EVIDENCE` sets.
- **`shared/growthBrief.ts`:**
  - `GrowthBrief` adds:
    - `packaging: { latest: PackagingSignals | null; shifts: number; latestDiff: PackagingDiffItem[] }`
    - `lanes.releases?: boolean`
- **`shared/compare.ts`:**
  - `CaptureComparison` adds `packaging?: PackagingDiff`.
  - `compareCaptures(before, after)` computes `packaging = diffPackaging(before.packaging, after.packaging)` and appends `'packaging'` to `fields` when `packaging.changed`.
- **`shared/coverage.ts`:**
  - `CoverageInput` adds `releases?: boolean`.
  - `CoverageAssessment.sources` adds `releases: boolean` (default `false`).
  - `contextLanes` includes `sources.releases` (conservative gate unchanged: `multi-source` requires `pageHistory && sampled >= 8 && sampleRatio >= 0.1 && contextLanes >= 2`).
- **`shared/documentary.ts`:**
  - `fieldLabel` adds `packaging: 'Packaging & positioning'`.
  - `captureValue` handles `'packaging'` using `capture.packaging ? formatPackagingSummary(capture.packaging) : ''`.

### 3.5 `shared/battle.ts` (NEW — Category Battle / Competitor Compare)

```ts
import type { CoverageAssessment } from './coverage.js'
import type { GrowthEvent, GrowthTimeline } from './growth.js'
import type { PackagingSignals } from './packaging.js'
import type { Timeline } from './timeline.js'

export type BattleSlot = 'a' | 'b' | 'c'

export type CompareTargetResult =
  | {
      status: 'ok'
      slot: BattleSlot
      input: string
      target: string
      timeline: Timeline
      growth: GrowthTimeline
      coverage: CoverageAssessment
      latestPackaging: PackagingSignals | null
      latestMonthlyRange: string | null
      latestHeadline: string | null
    }
  | {
      status: 'error'
      slot: BattleSlot
      input: string
      target: string
      error: string
      httpStatus: number
    }

export type BattleEvent = GrowthEvent & {
  slot: BattleSlot
  competitor: string
}

export type BattleMarker = {
  /** `YYYY-MM` */
  month: string
  label: string
  bySlot: Record<BattleSlot, number>
  total: number
  /** True when >= 2 competitors had observed events in the same calendar month. */
  concurrent: boolean
}

export type FirstMoverRow = {
  dimension: 'price-change' | 'packaging-shift' | 'enterprise-gate' | 'free-tier' | 'release'
  label: string
  /** Competitor with the earliest observed event in the sampled record. */
  firstSlot: BattleSlot
  firstCompetitor: string
  firstDate: string
  firstLabel: string
  firstSummary: string
  firstUrl: string
  /** Chronological observations across all competitors that had a readable signal. */
  observations: Array<{
    slot: BattleSlot
    competitor: string
    date: string
    label: string
    summary: string
    url: string
  }>
}

export type CategoryBattle = {
  period: { from: string; to: string; months: number } | null
  events: BattleEvent[]
  markers: BattleMarker[]
  firstMovers: FirstMoverRow[]
  caveats: string[]
}

export type CompareResponse = {
  targets: CompareTargetResult[]
  battle: CategoryBattle
  checkedAt: string
}

export function buildCategoryBattle(targets: CompareTargetResult[]): CategoryBattle
export function isCompareResponse(value: unknown): value is CompareResponse
export function battleMarkdown(response: CompareResponse): string
```

---

## 4. Detailed Design of the 5 Upgrades

### Upgrade 1 — Structured Packaging & Positioning Diff Engine (`server/packaging.ts`, `shared/packaging.ts`)

1. **Pure AST extraction via `parse5`** in `server/packaging.ts` (`extractPackaging(html: string, url: string): PackagingSignals`):
   - Walks the `parse5` document skipping `script`, `style`, `template`, `noscript`, `svg`.
   - **`tiers`**: Collects visible text from `h2`, `h3`, `h4`, `th`, and elements whose `class` or `id` contains `plan|tier|pricing|card-title` (length 2–40 chars). Matches canonical SaaS tier names via word-boundary regex (`Free`, `Hobby`, `Personal`, `Starter`, `Basic`, `Standard`, `Essential`, `Plus`, `Pro`, `Pro Unlimited`, `Team`, `Teams`, `Business`, `Growth`, `Scale`, `Premium`, `Enterprise`, `Custom`, `Agency`, `Organization`). Deduplicates by canonical name (preserving first DOM occurrence), caps at 8, stores `{ value, excerpt, tag, url }`.
   - **`freeTier`**: Searches visible leaf/block nodes (`h2`–`h4`, `p`, `li`, `span`, `div`, `td`, `th`, `a`, `button`) for explicit free-plan evidence:
     - Matches `/(?:\$0\b|free\s+forever|forever\s+free|free\s+(?:plan|tier|edition|account)|\bstart\s+for\s+free\b)/i` OR a detected `Free` / `Hobby` tier whose sibling/parent text includes `$0` or `free`.
     - Explicitly **excludes** trial-only copy (`/\bfree\s+trial\b|\btry\b.{0,24}\bfor\s+free\b|\b\d+[-\s]?day\s+free\b/i`) from counting as a free tier.
     - State logic: match → `'present'` + receipt; no match AND (`prices.length > 0 || tiers.length > 0`) → `'absent'`; else `'unknown'`.
   - **`freeTrial`**: Matches `/\b(?:\d+[-\s]?day\s+free(?:\s+trial)?|free\s+trial|try\b.{0,24}\bfor\s+free|start\s+(?:your\s+)?free\s+trial)\b/i`. Same `'present' | 'absent' | 'unknown'` rule.
   - **`enterpriseGate`**: Matches `/\b(?:contact\s+sales|talk\s+to\s+sales|speak\s+(?:with|to)\s+sales|book\s+a\s+demo|request\s+a\s+demo|schedule\s+a\s+demo|custom\s+pricing|get\s+a\s+quote)\b/i` in buttons, links, headings, or plan blocks. Same `'present' | 'absent' | 'unknown'` rule.
   - **`billingUnits`**: Scans visible text nodes for explicit billing unit expressions:
     - `'per-seat'`: `/\b(?:per\s+(?:user|seat|member|editor|agent|admin|person)|\/\s*(?:user|seat|member|editor|agent|admin)\b)/i`
     - `'credits'`: `/\b(?:credits?\s*(?:\/\s*mo|per\s+month|included|pack)|per\s+[\d,]+\s+credits?)\b/i`
     - `'usage'`: `/\b(?:usage[-\s]based|pay\s+as\s+you\s+go|metered|per\s+(?:[\d,]+\s+)?(?:api\s+call|request|event|gb|token|minute|execution)s?)\b/i`
     - `'annual'`: `/\b(?:billed\s+(?:annually|yearly)|per\s+year|\/\s*(?:yr|year)\b|annual\s+billing)\b/i`
     - `'flat-monthly'`: `/\b(?:flat\s+(?:rate|monthly|fee)|unlimited\s+(?:users|seats)|per\s+(?:month|mo)\s+flat)\b/i`
     - `'one-time'`: `/\b(?:one[-\s]time\s+(?:payment|fee|purchase)|pay\s+once|lifetime\s+access)\b/i`
     - `'custom'`: `/\b(?:custom\s+(?:pricing|plan|quote|billing))\b/i`
     - Deduplicates by `value`, caps at 6, extracts <= 140-char surrounding text excerpt + `tag` + `url`.
   - **`primaryCta`**: Inspects `<a>` and `<button>` elements outside `<header>` nav / `<footer>` (falling back to any body `<a>`/`<button>` if `<main>` is absent), skips navigation/auth links (`login`, `log in`, `sign in`, `pricing`, `docs`, `blog`, `careers`, `privacy`, `terms`, `skip to`), picks the first CTA matching an action verb (`start-free`, `try-free`, `buy-now`, `contact-sales`, `book-demo`, `sign-up`, `get-started`, or prominent CTA in pricing/hero section → `'other'`), captures verbatim button text (`excerpt`, max 80 chars) + `tag` + `url`.
2. **Integration in `server/core.ts` & `server/live.ts`:**
   - `extractCapture(html, ts, archiveUrl)` attaches `packaging: extractPackaging(html, archiveUrl)`.
   - `fetchLive(raw, options)` attaches `packaging: extractPackaging(html, finalUrl.href)`.
   - `diffCaptures(captures)` calls `diffPackaging(previous.packaging, capture.packaging)` on each consecutive capture pair and pushes a `Change` with `field: 'packaging'`, `before: formatPackagingSummary(previous.packaging)`, `after: formatPackagingSummary(capture.packaging)`, `packagingDiff: diff.items` when `diff.changed === true`.
   - *Backward compatibility check:* Simple HTML fixtures in `tests/core.test.ts` (e.g. `<title>Pricing</title><h1>Simple</h1><p>$10/mo</p>` → `<p>$20/mo</p>`) have identical `packaging` states (`tiers: []`, `freeTier: absent`, `enterpriseGate: absent`, `billingUnits: []`, `primaryCta: null`) so `diffPackaging` returns `changed: false` and emits **zero** unexpected changes!

---

### Upgrade 2 — Side-by-Side Category Battle / Competitor Compare (`server/compare.ts`, `shared/battle.ts`)

1. **HTTP API (`GET /api/compare?urls=url1,url2[,url3]`):**
   - Also accepts repeated `?url=a&url=b` if `urls` is absent.
   - Validation (before any I/O):
     - Split `urls` by `,`, trim, filter empty.
     - `< 2` → `400 { error: 'Pass 2 or 3 comma-separated URLs to compare, e.g. ?urls=basecamp.com/pricing,linear.app/pricing' }`.
     - `> 3` → `400 { error: 'Compare at most 3 pages at once' }`.
     - Normalise each via `normaliseTarget`. Duplicate normalised URLs → `400 { error: 'Pass distinct pages to compare' }`.
   - Rate limit scope `'compare'` (`compareRateLimit = 3`/min per client).
   - Cache key: `compare:${sortedNormalizedHrefs.join('|')}` in `sourceCache` (TTL `sourceCacheTtlMs`, only cached when every target returned `status: 'ok'`).
   - Execution: runs each target in parallel (`Promise.all`) inside `server/compare.ts`:
     - Uses existing `resolveTimeline` (passed as callback from `server/api.ts` so timeline cache is shared!), `buildSiteInfo`, `buildSources`, `buildFeedSignals`, `buildReleasesSignal`.
     - Computes `GrowthTimeline`, `CoverageAssessment`, `latestPackaging` (newest capture's `packaging ?? null`), `latestMonthlyRange`, `latestHeadline`.
     - If a target throws `TimelineError` (e.g. 404 or 504), captures it cleanly as `{ status: 'error', slot, input, target, error: err.message, httpStatus: err.status }`. If ALL targets fail, responds with the first target's `httpStatus` and error message; if >= 1 succeeds, responds `200` with partial-failure caveat.
   - Added to root `/api` index endpoints list (`{ method: 'GET', path: '/api/compare?urls=', purpose: 'side-by-side comparison of 2–3 public timelines' }`).
2. **Pure Battle Derivation (`shared/battle.ts`):**
   - `buildCategoryBattle(targets)`:
     - Interleaves events from all `status === 'ok'` targets newest-first with `slot` (`'a' | 'b' | 'c'`) and `competitor` (`target`).
     - Computes `markers` across every calendar month from earliest to latest observed event (never skipping empty months inside the window so gaps stay visible; caps span at 36 months). Marks `concurrent: true` when >= 2 slots have `count > 0` in the same `YYYY-MM`.
     - Computes `firstMovers` across 5 comparable dimensions (`price-change`, `packaging-shift`, `enterprise-gate`, `free-tier`, `release`), ONLY emitting a row when >= 2 competitors have readable observations for that dimension, ordered chronologically by earliest observed date, always citing exact `url`s.
     - Caveats explicitly state: *"Earliest observed in sampled captures; unsampled gaps may precede these dates. Events in the same calendar month are co-occurrences, not proof one company reacted to another."*

---

### Upgrade 3 — Verifiable Product Velocity Lane (`server/releases.ts`) + Multi-Page Context

1. **Dedicated Module `server/releases.ts`:**
   - Reuses `server/signal-http.ts` (`budget`, `publicPage`, `requestPublic`, `htmlLinks`, `webUrl`) and `parseFeed` from `server/feeds.ts` — full DNS pinning, private-IP blocking, byte caps, and `robots.txt` compliance!
   - **Two keyless, public, verifiable sources:**
     1. **GitHub Releases Atom (`discoverGitHubRepo(html, base)`):**
        - Scans homepage `<a>` links for `https://github.com/<owner>/<repo>` (strict host check `hostname === 'github.com'`, 2 path segments matching `/^[a-z0-9_.-]{1,100}$/i`, excluding reserved non-repo segments like `topics`, `sponsors`, `features`, `pricing`, `login`, `signup`, `orgs`, `marketplace`, `explore`, `about`, `settings`, `issues`, `pulls`, `blog`).
        - Fetches `https://github.com/<owner>/<repo>/releases.atom` via `requestPublic` (public Atom feed; avoids GitHub REST API's 60/hr unauthenticated rate limit!).
        - Parses with `parseFeed`, extracting version tag from URL suffix (`/releases/tag/<tag>`) or title prefix (`v\d+\.\d+...`), setting `provider: 'GitHub Releases'`.
     2. **Public Changelog RSS/Atom (`discoverChangelogFeeds(html, base)`):**
        - Checks `<link rel="alternate" type="application/(rss|atom)+xml">` whose `href` or `title` mentions `changelog|release|update`, AND probes bounded same-origin changelog feed paths (`/changelog.xml`, `/changelog/rss.xml`, `/changelog/feed`, `/releases.xml`, `/releases/feed` — capped at 3 probes, obeying `robots.txt`).
        - Parses with `parseFeed`, setting `provider: 'Changelog feed'`.
   - **Strict Epistemic States:**
     - Both unavailable/errored → `{ status: 'unavailable', ..., note: 'Could not read GitHub releases or a public changelog feed. This lane is unread, not zero.' }`
     - Homepage read cleanly, no GitHub repo & no changelog feed found (404s) → `{ status: 'empty', ..., note: 'No linked GitHub repository or public changelog feed was detected; this does not mean nothing shipped.' }`
     - At least one source read with entries → `{ status: 'read', entries (capped at 30, newest-first, deduped by URL), ... }`.
2. **Multi-Page Context Integration:**
   - `buildReleasesSignal` reads `new URL('/', target.origin)` when the target is a subpath (e.g. `linear.app/pricing` still discovers `github.com/linear/...` and `/changelog` linked from `linear.app/`).
   - `SourceContextPanel.tsx` displays the new **Product velocity (Releases)** card (distinguishing GitHub Releases tag chips vs Changelog feed entries, with `read` / `no rows` / `unread` badge) AND adds clickable **Related pages** quick-jump pills from `SiteGraph` (`Pricing`, `Changelog`, `Compare`, `Docs`) that load `?url=<pageUrl>` into Growth Documentary with 1 click.

---

### Upgrade 4 — Elevated Editorial UI + 1-Click Shareable Teardown Receipt Export

All UI work preserves and sharpens `docs/DESIGN.md` ("Field Receipt": Fraunces + Instrument Sans + JetBrains Mono, opaque stock, 1px hairline borders, dashed receipt dividers, Day/Paper/Night skins, zero gradients/blur/AI-slop, 0 axe-core WCAG 2.1 A/AA violations).

1. **Packaging Shift UI (`src/components/PackagingCard.tsx`):**
   - **`PackagingSnapshotStrip`** (rendered inside `GrowthBrief.tsx` when `brief.packaging.latest` exists):
     - Compact 5-column (2-col on mobile) editorial hairline ledger: `Tiers`, `Free tier`, `Enterprise gate`, `Billing units`, `Primary CTA`.
     - Each cell displays its concise factual value (`Present` / `Not observed` / `Unknown` — never fake zero) plus an accessible `<details>` or expandable receipt button showing the verbatim DOM quote + Wayback capture link.
   - **`PackagingDiffBlock`** (rendered inside `GrowthTimeline.tsx`, `LiveReport.tsx`, and `CompareCaptures.tsx` for `packaging` changes):
     - Structured before → after shift rows with dimension badge (`Tiers`, `Free tier`, `Enterprise gate`, `Billing`, `Primary CTA`), factual summary, verbatim quoted receipts (`"Contact sales"`), and direct Wayback capture links.
2. **Category Battle UI (`src/components/CategoryBattle.tsx` + `src/App.tsx`):**
   - Route handling in `App.tsx`:
     - Reads `?compare=url1,url2[,url3]` on mount and updates URL via `history.replaceState` when launching a comparison.
     - Landing form gains a crisp pill mode toggle: **`Single company`** | **`Compare 2–3`**. In Compare mode, shows 2 URL inputs + `+ Add 3rd competitor` button + sample preset link (`Compare Basecamp vs Linear`).
     - Single-company report header gains a subtle **`Compare with rival`** secondary action that pre-fills slot A with the current target.
   - Visual palette for 3 competitors (CSS variables in `src/index.css`, WCAG AA contrast across Day, Paper, Night):
     - `--battle-a`: Ink (`#151210` / `#fafaf9` night)
     - `--battle-b`: Editorial Terracotta (`#9a3412` / `#fb923c` night)
     - `--battle-c`: Archive Forest (`#166534` / `#4ade80` night)
   - Sections in `CategoryBattle.tsx`:
     1. **Competitor Matrix:** 2–3 column comparison cards with accent top border, coverage gate badge, sampled/listed bar, latest H1, monthly price range, and packaging ledger rows (or honest error card if a target failed).
     2. **Synchronized Timeline Rail:** Compact horizontal month strip marking activity dots per competitor slot; months with concurrent moves highlighted with an editorial hairline bracket (`Concurrent month — not proof of reaction`). Clicking a month filters the stream below.
     3. **First Observed in Sample Ledger:** Clean two-column receipt table showing chronological first-movers per dimension with Wayback links and gap disclaimer.
     4. **Unified Head-to-Head Stream:** Filterable by competitor slot and event type, with `Copy battle Markdown` and `Export battle JSON`.
3. **1-Click Shareable Teardown Receipt Card (`src/lib/receiptCard.ts` + `src/components/ReceiptExportPanel.tsx`):**
   - `buildReceiptSvg(input, options)`:
     - Pure function returning a standalone, valid, XML-escaped `<svg>` string (zero external font/image dependencies; uses clean Georgia/serif + system sans + monospace stack so it rasterizes crisply offline on every OS).
     - Presets: `'16:9'` (`1200×675`, slides/X/LinkedIn link card) and `'4:5'` (`1080×1350`, carousel cover/receipt slide).
     - Respects active skin (`day` | `paper` | `night`) with dark masthead header, dashed receipt rules, target domain, period + coverage fraction, headline shift, monthly price delta, packaging badges, top 3 dated receipt rows, and footer provenance (`Source: web.archive.org · sampled X/Y · gaps unread · no revenue/causal claim`).
   - `renderReceiptPng(svg, width, height)`: renders SVG Blob onto an offscreen 2× `<canvas>` and returns a PNG `Blob`.
   - `ReceiptExportPanel.tsx` (wired into `ReportActions.tsx` under a crisp **`Teardown card`** button / disclosure):
     - Shows scaled live SVG preview, `16:9` / `4:5` aspect toggle, **Download PNG**, **Download SVG**, **Copy PNG** (graceful toast fallback if `ClipboardItem` unsupported), and **Export Storyboard JSON**.
4. **Documentary Storyboard JSON Export (`src/lib/storyboard.ts`):**
   - Pure function `buildStoryboard(report: Timeline, growth: GrowthTimeline, documentary: GrowthDocumentary): StoryboardExport`:
     - Schema: `{ schema: 'growth-documentary.storyboard.v1', exportedAt, target, period, coverage, slides: StoryboardSlide[], caveats }`
     - Each `StoryboardSlide` has `{ index, kind: 'cover' | 'opening' | 'packaging' | 'shift' | 'velocity' | 'closing' | 'limits', title, subtitle, dateLabel, quote?, before?, after?, receipts: Array<{ label, excerpt?, url }>, evidence }`.
     - Zero invented prose — every slide maps directly to `report`, `growth`, and `documentary` fields.
5. **Editorial Polish Pass (`src/index.css` & existing components):**
   - Sticky desktop `.report-nav` (`position: sticky; top: 0; z-index: 20; background: var(--background); border-bottom: 1px solid var(--border)` — opaque stock, zero backdrop blur).
   - Clear `Packaging` filter option in `LiveReport.tsx` (`<option value="packaging">Packaging & positioning</option>`) and updated `fieldLabel` maps in `LiveReport.tsx` and `Documentary.tsx` to include `'packaging'`.
   - Add `packaging` filter pill in `GrowthTimeline.tsx` (or surface packaging shifts distinctly with a subtle hairline badge inside Page Changes + dedicated Packaging filter pill).
   - Clean up the 2 `oxlint` `react(only-export-components)` warnings by moving `buttonVariants` / `badgeVariants` into `src/components/ui/variants.ts` (so `pnpm lint` hits **0 errors, 0 warnings**).

---

### Upgrade 5 — Agent-Ready CLI + Thin 2-Tool MCP / Watch Diff Mode

Zero new runtime dependencies. Built via `tsconfig.server.json` → `dist-server/`.

1. **Build & Packaging (`tsconfig.server.json`, `package.json`, `.gitignore`):**
   - `tsconfig.server.json`:
     ```json
     {
       "extends": "./tsconfig.node.json",
       "compilerOptions": {
         "noEmit": false,
         "allowImportingTsExtensions": false,
         "outDir": "./dist-server",
         "rootDir": "."
       },
       "include": ["server/**/*.ts", "shared/**/*.ts"],
       "exclude": ["server/**/*.test.ts", "server/plugin.ts"]
     }
     ```
   - `package.json`:
     - Bump `"version": "1.0.0"` (and align `VERSION = '1.0.0'` in `server/api.ts`, `USER_AGENT` in `server/archive.ts`, and `tests/api.test.ts`).
     - Update `"build": "tsc -b && tsc -p tsconfig.server.json && vite build"`.
     - Add `"bin": { "gd": "./scripts/gd-cli.mjs", "gd-mcp": "./scripts/gd-mcp.mjs" }`.
   - `.gitignore`: add `dist-server`.

2. **Agent-Ready CLI (`server/cli.ts` + `scripts/gd-cli.mjs`):**
   - Exported testable function:
     ```ts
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
     export async function runCli(argv: string[], deps?: CliDeps): Promise<number>
     ```
   - Subcommands:
     - `gd timeline <url> [--json | --markdown] [--max-captures <n>]`
       - Builds merged `GrowthTimeline` (including packaging + releases) and prints Markdown (default) or JSON. Exit `0` on success, `1` on error.
     - `gd compare <url1> <url2> [url3] [--json | --markdown]`
       - Runs `buildCompareReport`, prints `battleMarkdown` (default) or JSON. Exit `0` on success, `1` on error.
     - `gd diff <url> [--json] [--snapshot <path>] [--save-snapshot <path>]`
       - **Watch Diff Mode:** Runs `fetchLive(url)` (robots-compliant, DNS-pinned, with `packaging`) and compares it against either:
         - `--snapshot <path>` (a previously saved `LiveCheck` JSON file, if provided and readable), OR
         - Latest Wayback capture from `buildTimeline(url, { maxCaptures: 4 })`.
       - Computes `fields = compareSnapshot(baseline, live)` and `packagingDiff = diffPackaging(baseline.packaging, live.packaging)`.
       - If `--save-snapshot <path>` is passed, atomically writes current `LiveCheck` JSON for subsequent scheduled checks.
       - Output includes explicit note: *"Live vs archive/snapshot comparison; not a dated archive change."*
       - Exit codes: **`0`** (no comparable diff), **`2`** (diff detected — ideal for cron/CI watch alerts), **`1`** (error / robots 403 / invalid URL).
     - `gd --help` / `gd --version` → prints concise usage or `1.0.0`, exit `0`.

3. **Ultra-Thin 2-Tool Stdio MCP (`server/mcp.ts` + `scripts/gd-mcp.mjs`):**
   - Pure JSON-RPC 2.0 over newline-delimited stdio (no SDK bloat). Never logs to `stdout`.
   - Exported testable handler:
     ```ts
     export type McpDeps = {
       buildTimeline?: typeof buildTimeline
       buildSiteInfo?: typeof buildSiteInfo
       buildSources?: typeof buildSources
       buildFeedSignals?: typeof buildFeedSignals
       buildReleasesSignal?: typeof buildReleasesSignal
       fetchLive?: typeof fetchLive
     }
     export async function handleMcpMessage(
       raw: unknown,
       deps?: McpDeps,
     ): Promise<Record<string, unknown> | null>
     ```
   - Supported methods: `initialize`, `notifications/initialized` (returns `null`, no reply), `ping`, `tools/list`, `tools/call`.
   - **Exactly 2 tools (zero bloat):**
     1. **`growth_timeline`**
        - `inputSchema`: `{ type: 'object', required: ['url'], properties: { url: { type: 'string' }, format: { type: 'string', enum: ['json', 'markdown'] }, max_captures: { type: 'integer', minimum: 2, maximum: 24 } } }`
        - Returns `{ content: [{ type: 'text', text: ... }], structuredContent: { timeline, growth, coverage, brief } }` (or `isError: true` with clear message on failure).
     2. **`growth_check_live`**
        - `inputSchema`: `{ type: 'object', required: ['url'], properties: { url: { type: 'string' }, compare_latest_archive: { type: 'boolean' } } }`
        - Runs `fetchLive(url)` (robots-checked, includes `packaging`). When `compare_latest_archive` is `true` (default), fetches the latest Wayback capture and computes `changedFields` + `packagingDiff`. Never claims the diff is a dated archive change.

---

## 5. Verification & Acceptance Checklist

Both builders must pass all unit tests in their slice; after merging Slice A + Slice B, the combined repo must pass:

1. **Automated Suite (`pnpm check`):**
   - `pnpm lint` → **0 errors, 0 warnings**
   - `pnpm test` → All baseline 248 tests + new v1.0 tests pass:
     - `tests/packaging.test.ts` (tiers, freeTier vs freeTrial disambiguation, enterpriseGate, billingUnits, primaryCta, exact DOM excerpts, unknown-is-gap guard, `diffPackaging` symmetry)
     - `tests/releases.test.ts` (GitHub repo discovery + Atom parsing + tag extraction, changelog RSS/Atom discovery, empty vs unavailable states, off-host/private-IP rejection)
     - `tests/battle.test.ts` (`GET /api/compare` validation 400s, caching, partial-failure resilience, concurrent month markers, first-mover ledger gap caveat, `isCompareResponse`)
     - `tests/cli.test.ts` (`gd timeline`, `gd compare`, `gd diff` exit codes 0 / 2 / 1, `--snapshot` / `--save-snapshot`)
     - `tests/mcp.test.ts` (`initialize`, `tools/list` returns exactly 2 tools, `growth_timeline`, `growth_check_live`, error handling, malformed JSON-RPC)
     - `tests/receiptCard.test.ts` (SVG generation for `16:9` and `4:5`, XML escaping, skin tokens, provenance footer present)
     - `tests/storyboard.test.ts` (`growth-documentary.storyboard.v1` schema, zero invented claims, all slides linked)
   - `pnpm build` → `tsc -b && tsc -p tsconfig.server.json && vite build` succeeds cleanly.
2. **CLI & MCP Smoke Test (against built `dist-server/`):**
   - `node scripts/gd-cli.mjs --version` → prints `1.0.0`
   - `node scripts/gd-cli.mjs --help` → prints all 3 subcommands
   - Piped `initialize` + `tools/list` JSON-RPC into `node scripts/gd-mcp.mjs` → returns valid JSON-RPC with exactly `growth_timeline` and `growth_check_live`.
3. **Browser & Accessibility Gate (after merge):**
   - Render desktop (1440px) and mobile (390px) across Day/Paper/Night skins, verifying single-company report (with Packaging Snapshot Strip, Packaging Diff Cards, Releases lane, Teardown Receipt Card preview) and Category Battle (`/?compare=...`).
   - `node scripts/a11y.mjs` → **0 axe-core WCAG 2.1 A/AA violations**.
