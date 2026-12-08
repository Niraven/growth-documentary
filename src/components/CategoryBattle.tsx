import { useMemo, useState } from 'react'
import { ArrowUpRight, Check, Copy, Download, ExternalLink, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  battleMarkdown,
  type BattleEvent,
  type BattleSlot,
  type CompareResponse,
  type CompareTargetResult,
} from '../../shared/battle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PackagingDiffBlock, PackagingSnapshotStrip } from '@/components/PackagingCard'
import { PriceDiff } from '@/components/PriceDiff'
import { battleSlug, downloadFile } from '@/lib/export'

type EventFilter = 'all' | 'page' | 'packaging' | 'site' | 'launch' | 'release'

const EVENT_FILTER_LABEL: Record<EventFilter, string> = {
  all: 'All signals',
  page: 'Page changes',
  packaging: 'Packaging',
  site: 'Site expansion',
  launch: 'Public signals',
  release: 'Releases',
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const formatPeriodTs = (ts: string): string => {
  if (/^\d{6}/.test(ts)) {
    const year = ts.slice(0, 4)
    const month = Number(ts.slice(4, 6))
    if (month >= 1 && month <= 12) return `${MONTHS[month - 1]} ${year}`
  }
  return ts.slice(0, 10)
}

const SLOT_LABEL: Record<BattleSlot, string> = {
  a: 'A',
  b: 'B',
  c: 'C',
}

const TYPE_LABEL: Record<BattleEvent['type'], string> = {
  'page change': 'Page change',
  'site expansion': 'Site expansion',
  'public signal': 'Public signal',
  release: 'Release',
}

function matchesEventFilter(event: BattleEvent, filter: EventFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'packaging') return event.type === 'page change' && event.field === 'packaging'
  if (filter === 'page') return event.type === 'page change'
  if (filter === 'site') return event.type === 'site expansion'
  if (filter === 'launch') return event.type === 'public signal'
  if (filter === 'release') return event.type === 'release'
  return true
}

export function BattleLoading({ urls }: { urls: string[] }) {
  return (
    <Card className="my-8" role="status" aria-live="polite">
      <CardContent className="flex items-start gap-3 py-6">
        <Loader2 className="mt-0.5 size-4 animate-spin text-muted-foreground" />
        <div>
          <p className="text-[13px] font-medium">
            Comparing {urls.length} public timelines in parallel
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
            Reading Wayback captures, packaging receipts, sitemaps, and public release lanes for{' '}
            {urls.join(' vs ')}. Usually 25–50 seconds.
          </p>
        </div>
      </CardContent>
    </Card>
  )
}

function TargetMatrixCard({
  item,
  onInspectSingle,
}: {
  item: CompareTargetResult
  onInspectSingle?: (target: string) => void
}) {
  if (item.status === 'error') {
    return (
      <article className="battle-card is-error" data-slot={item.slot}>
        <div className="battle-card-head">
          <span className="battle-slot-chip" data-slot={item.slot}>
            Slot {SLOT_LABEL[item.slot]}
          </span>
          <Badge variant="warn">Unread ({item.httpStatus})</Badge>
        </div>
        <h3 className="battle-card-title">{item.target || item.input}</h3>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{item.error}</p>
        <p className="mt-3 font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">
          Target could not be read; never treated as zero changes.
        </p>
      </article>
    )
  }

  const sampled = item.timeline.coverage.sampled
  const listed = item.timeline.coverage.available
  const percent = listed > 0 ? Math.round((sampled / listed) * 100) : 0
  const barWidth = Math.max(2, Math.min(100, percent))

  return (
    <article className="battle-card" data-slot={item.slot}>
      <div className="battle-card-head">
        <span className="battle-slot-chip" data-slot={item.slot}>
          Slot {SLOT_LABEL[item.slot]}
        </span>
        <span className={`brief-level brief-level-${item.coverage.level}`}>
          {item.coverage.level.replace('-', ' ')}
        </span>
      </div>

      <h3 className="battle-card-title">{item.target}</h3>

      <div className="mt-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            Sample coverage
          </span>
          <span className="font-mono text-[12px] font-medium">
            {sampled} / {listed} ({percent}%)
          </span>
        </div>
        <div className="sample-bar" aria-hidden="true">
          <span style={{ width: `${barWidth}%` }} />
        </div>
      </div>

      <dl className="battle-card-facts">
        <div>
          <dt>Latest headline</dt>
          <dd>{item.latestHeadline ? `“${item.latestHeadline}”` : 'Unreadable in latest capture'}</dd>
        </div>
        <div>
          <dt>Monthly price range</dt>
          <dd>{item.latestMonthlyRange ?? 'No monthly price string read'}</dd>
        </div>
        <div>
          <dt>Observed events</dt>
          <dd>
            {item.growth.events.length} total · {item.growth.counts.pageChanges} page edits ·{' '}
            {item.growth.counts.releases} releases
          </dd>
        </div>
      </dl>

      {item.latestPackaging && (
        <div className="mt-3 border-t border-dashed border-border pt-3">
          <PackagingSnapshotStrip packaging={item.latestPackaging} compact />
        </div>
      )}

      {onInspectSingle && (
        <div className="mt-4 border-t border-border pt-3">
          <button
            type="button"
            onClick={() => onInspectSingle(item.target)}
            className="inline-flex min-h-11 items-center gap-1.5 text-[12px] font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
          >
            Open full single-company documentary <ExternalLink className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </article>
  )
}

export function CategoryBattleView({
  data,
  onInspectSingle,
}: {
  data: CompareResponse
  onInspectSingle?: (target: string) => void
}) {
  const [slotFilter, setSlotFilter] = useState<'all' | BattleSlot>('all')
  const [eventFilter, setEventFilter] = useState<EventFilter>('all')
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null)
  const [copiedMd, setCopiedMd] = useState(false)

  const okTargets = useMemo(
    () => data.targets.filter((target): target is Extract<CompareTargetResult, { status: 'ok' }> => target.status === 'ok'),
    [data.targets],
  )

  const visibleEvents = useMemo(() => {
    return data.battle.events.filter((event) => {
      if (slotFilter !== 'all' && event.slot !== slotFilter) return false
      if (!matchesEventFilter(event, eventFilter)) return false
      if (selectedMonth && !event.date.startsWith(selectedMonth)) return false
      return true
    })
  }, [data.battle.events, slotFilter, eventFilter, selectedMonth])

  const concurrentCount = useMemo(
    () => data.battle.markers.filter((m) => m.concurrent).length,
    [data.battle.markers],
  )

  const copyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(battleMarkdown(data))
      setCopiedMd(true)
      toast.success('Category battle Markdown copied')
      window.setTimeout(() => setCopiedMd(false), 2000)
    } catch {
      toast.error('Could not copy battle Markdown')
    }
  }

  const exportJson = () => {
    const slug = battleSlug(data.targets.map((t) => t.target || t.input))
    downloadFile(`${slug}.json`, 'application/json', JSON.stringify(data, null, 2))
    toast.success('Battle JSON downloaded')
  }

  return (
    <div className="battle-view" data-testid="category-battle">
      <header className="report-heading">
        <div>
          <span className="metadata">Category battle · side-by-side public record</span>
          <h1>{data.targets.map((t) => t.target || t.input).join(' vs ')}</h1>
          <p>
            Checked {data.checkedAt.slice(0, 10)} UTC
            {data.battle.period
              ? ` · ${formatPeriodTs(data.battle.period.from)} → ${formatPeriodTs(data.battle.period.to)} (${data.battle.period.months} months)`
              : ''}
            {' · '}
            {okTargets.length} of {data.targets.length} targets readable
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void copyMarkdown()}>
            {copiedMd ? <Check /> : <Copy />}
            {copiedMd ? 'Copied Markdown' : 'Copy battle Markdown'}
          </Button>
          <Button variant="outline" size="sm" onClick={exportJson}>
            <Download /> Export battle JSON
          </Button>
        </div>
      </header>

      {/* 1. Competitor Matrix */}
      <section aria-labelledby="battle-matrix-title" className="report-section">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <span className="metadata">Competitor matrix</span>
            <h2 id="battle-matrix-title">Latest observed surface &amp; coverage</h2>
          </div>
          <span className="metadata">Gaps are unread, never zero</span>
        </div>

        <div
          className="battle-matrix"
          data-columns={data.targets.length}
        >
          {data.targets.map((item) => (
            <TargetMatrixCard
              key={`${item.slot}-${item.input}`}
              item={item}
              onInspectSingle={onInspectSingle}
            />
          ))}
        </div>
      </section>

      {/* 2. Synchronized Timeline Rail */}
      {data.battle.markers.length > 0 && (
        <section aria-labelledby="battle-rail-title" className="report-section">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="metadata">Synchronized timeline rail</span>
              <h2 id="battle-rail-title">Monthly cadence across competitors</h2>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[12px]">
              {okTargets.map((t) => (
                <span key={t.slot} className="battle-legend-item">
                  <i className="battle-dot" data-slot={t.slot} aria-hidden="true" />
                  <span>{t.target}</span>
                </span>
              ))}
              {concurrentCount > 0 && (
                <Badge variant="outline">
                  {concurrentCount} concurrent month{concurrentCount === 1 ? '' : 's'} — not proof of reaction
                </Badge>
              )}
            </div>
          </div>

          <div className="battle-rail-scroll" role="region" aria-label="Monthly activity rail">
            <div className="battle-rail">
              {data.battle.markers.map((marker) => {
                const active = selectedMonth === marker.month
                return (
                  <button
                    key={marker.month}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedMonth(active ? null : marker.month)}
                    className={`battle-rail-cell${marker.concurrent ? ' is-concurrent' : ''}${active ? ' is-selected' : ''}`}
                    title={
                      marker.concurrent
                        ? `${marker.label}: concurrent month — not proof of reaction`
                        : `${marker.label}: ${marker.total} observed event${marker.total === 1 ? '' : 's'}`
                    }
                  >
                    <span className="battle-rail-dots" aria-hidden="true">
                      {(['a', 'b', 'c'] as BattleSlot[]).map((slot) => {
                        const count = marker.bySlot[slot] ?? 0
                        const targetExists = data.targets.some((t) => t.slot === slot)
                        if (!targetExists) return null
                        return (
                          <span
                            key={slot}
                            className={`battle-rail-dot${count > 0 ? ' is-active' : ''}`}
                            data-slot={slot}
                          >
                            {count > 0 ? count : ''}
                          </span>
                        )
                      })}
                    </span>
                    <span className="battle-rail-month">{marker.label}</span>
                    {marker.concurrent && (
                      <span className="battle-rail-bracket" aria-label="Concurrent month">
                        Co-occurred
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
          <p className="mt-2 text-[12px] text-muted-foreground">
            Click any month to filter the head-to-head stream below. Empty months inside the window
            are kept visible because unsampled gaps are unread, not unchanged.
          </p>
        </section>
      )}

      {/* 3. First Observed in Sample Ledger */}
      <section aria-labelledby="battle-first-movers-title" className="report-section">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <span className="metadata">First observed in sample</span>
            <h2 id="battle-first-movers-title">Chronological first-mover ledger</h2>
          </div>
          <span className="metadata">Sampled record only · gaps may precede dates</span>
        </div>

        {data.battle.firstMovers.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
            Fewer than two competitors had comparable dated observations on the same dimension
            (price change, packaging shift, enterprise gate, free tier, or release) within this
            sample. No first-mover order is inferred.
          </p>
        ) : (
          <div className="battle-ledger-wrap">
            <table className="battle-ledger">
              <thead>
                <tr>
                  <th scope="col">Dimension</th>
                  <th scope="col">Earliest observed in sample</th>
                  <th scope="col">Chronological observations</th>
                </tr>
              </thead>
              <tbody>
                {data.battle.firstMovers.map((row) => (
                  <tr key={row.dimension}>
                    <th scope="row">{row.label}</th>
                    <td>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="battle-slot-chip" data-slot={row.firstSlot}>
                          {SLOT_LABEL[row.firstSlot]}
                        </span>
                        <strong>{row.firstCompetitor}</strong>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {row.firstLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-[12.5px] text-muted-foreground">{row.firstSummary}</p>
                      <a
                        href={row.firstUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex min-h-11 items-center gap-1 font-mono text-[11px] underline decoration-border underline-offset-4 hover:decoration-foreground"
                      >
                        Verify snapshot <ArrowUpRight className="size-3" aria-hidden="true" />
                      </a>
                    </td>
                    <td>
                      <ol className="space-y-2">
                        {row.observations.map((obs, idx) => (
                          <li key={`${obs.slot}-${obs.date}-${idx}`} className="text-[12.5px]">
                            <span className="battle-dot-inline" data-slot={obs.slot} aria-hidden="true" />
                            <span className="font-medium">{obs.competitor}</span>{' '}
                            <span className="font-mono text-[11px] text-muted-foreground">
                              ({obs.label})
                            </span>{' '}
                            — {obs.summary}{' '}
                            <a
                              href={obs.url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono text-[11px] text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                            >
                              Receipt ↗
                            </a>
                          </li>
                        ))}
                      </ol>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
          Earliest observed in sampled captures; unsampled gaps may precede these dates. Order of
          observation is not proof of imitation or causal reaction.
        </p>
      </section>

      {/* 4. Unified Head-to-Head Stream */}
      <section aria-labelledby="battle-stream-title" className="report-section">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="metadata">Unified head-to-head stream</span>
            <h2 id="battle-stream-title">Interleaved dated observations</h2>
          </div>
          <span className="metadata">
            Showing {visibleEvents.length} of {data.battle.events.length} events
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Filter by competitor">
          <button
            type="button"
            aria-pressed={slotFilter === 'all'}
            onClick={() => setSlotFilter('all')}
            className={`min-h-11 rounded-full border px-3 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors ${
              slotFilter === 'all'
                ? 'border-foreground bg-foreground text-background'
                : 'border-border text-muted-foreground hover:border-foreground/50 hover:text-foreground'
            }`}
          >
            All competitors
          </button>
          {okTargets.map((target) => (
            <button
              key={target.slot}
              type="button"
              aria-pressed={slotFilter === target.slot}
              onClick={() => setSlotFilter(target.slot)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-3 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors ${
                slotFilter === target.slot
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border text-muted-foreground hover:border-foreground/50 hover:text-foreground'
              }`}
            >
              <i className="battle-dot" data-slot={target.slot} aria-hidden="true" />
              {target.target}
            </button>
          ))}
          {selectedMonth && (
            <button
              type="button"
              onClick={() => setSelectedMonth(null)}
              className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-secondary px-3 font-mono text-[10px] uppercase tracking-[0.12em] text-foreground"
            >
              Month: {selectedMonth} <X className="size-3" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2" aria-label="Filter by signal type">
          {(Object.keys(EVENT_FILTER_LABEL) as EventFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={eventFilter === key}
              onClick={() => setEventFilter(key)}
              className={`min-h-11 rounded-full border px-3 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors ${
                eventFilter === key
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border text-muted-foreground hover:border-foreground/50 hover:text-foreground'
              }`}
            >
              {EVENT_FILTER_LABEL[key]}
            </button>
          ))}
        </div>

        {visibleEvents.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-3 text-[13px] text-muted-foreground">
            No dated observations match the current filter. That is not proof nothing happened.
          </p>
        ) : (
          <ol className="mt-4 divide-y divide-border/70 border-t border-border">
            {visibleEvents.map((event) => {
              const isPackaging = event.type === 'page change' && event.field === 'packaging'
              const isPrice =
                event.type === 'page change' &&
                event.title === 'Price strings changed' &&
                event.before &&
                event.after
              return (
                <li
                  key={`${event.slot}-${event.id}`}
                  className="battle-stream-row"
                  data-slot={event.slot}
                >
                  <div>
                    <time className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
                      {event.label}
                    </time>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="battle-slot-chip" data-slot={event.slot}>
                        {SLOT_LABEL[event.slot]}
                      </span>
                      <Badge variant="secondary">
                        {isPackaging ? 'Packaging' : TYPE_LABEL[event.type]}
                      </Badge>
                    </div>
                    <p className="mt-1.5 font-mono text-[10.5px] text-muted-foreground break-all">
                      {event.competitor}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[14px] font-medium leading-snug">{event.title}</h3>
                        {event.tag && <Badge variant="outline">{event.tag}</Badge>}
                      </div>
                      <a
                        href={event.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-11 shrink-0 items-center gap-1 text-[12px] font-medium text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground hover:decoration-foreground"
                      >
                        {event.source}
                        <ArrowUpRight className="size-3" aria-hidden="true" />
                      </a>
                    </div>

                    {isPackaging && event.packagingDiff && event.packagingDiff.length > 0 ? (
                      <div className="mt-2">
                        <PackagingDiffBlock items={event.packagingDiff} compact />
                      </div>
                    ) : isPrice ? (
                      <div className="mt-2">
                        <PriceDiff before={event.before!} after={event.after!} />
                      </div>
                    ) : event.before !== undefined && event.after !== undefined ? (
                      <div className="mt-2 space-y-1 text-[13px] leading-relaxed">
                        <div className="flex gap-3">
                          <span className="mt-0.5 w-12 shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                            Before
                          </span>
                          <span className="min-w-0 break-words text-muted-foreground line-through decoration-border">
                            {event.before || '—'}
                          </span>
                        </div>
                        <div className="flex gap-3">
                          <span className="mt-0.5 w-12 shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                            After
                          </span>
                          <span className="min-w-0 break-words font-medium">{event.after || '—'}</span>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1.5 max-w-[70ch] break-words text-[13px] leading-relaxed text-muted-foreground">
                        {event.detail}
                      </p>
                    )}

                    <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                      {event.evidence} · {event.note}
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </section>

      {/* Caveats */}
      {data.battle.caveats.length > 0 && (
        <details className="mt-6 border-t border-border pt-3" open>
          <summary className="cursor-pointer text-[12px] font-medium text-muted-foreground">
            What this category comparison cannot prove
          </summary>
          <ul className="mt-3 space-y-1.5 text-[12px] leading-relaxed text-muted-foreground">
            {data.battle.caveats.map((caveat) => (
              <li key={caveat}>· {caveat}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
