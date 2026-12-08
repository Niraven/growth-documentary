import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowUpRight, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { GrowthBriefPanel } from '@/components/GrowthBrief'
import { PackagingDiffBlock } from '@/components/PackagingCard'
import { PriceDiff } from '@/components/PriceDiff'
import {
  buildGrowthTimeline,
  growthMarkdown,
  isGrowthTimeline,
  type GrowthEvent,
  type GrowthTimeline,
} from '../../shared/growth'
import { buildGrowthBrief } from '../../shared/growthBrief'
import { chapterize, missingMonths } from '../../shared/chapters'
import { assessCoverage } from '../../shared/coverage'
import type { Timeline } from '../../shared/timeline'

type Filter = 'all' | 'page' | 'packaging' | 'site' | 'launch' | 'release'

const filterLabel: Record<Filter, string> = {
  all: 'All signals',
  page: 'Page changes',
  packaging: 'Packaging',
  site: 'Site expansion',
  launch: 'Public signals',
  release: 'Releases',
}

const typeLabel: Record<GrowthEvent['type'], string> = {
  'page change': 'Page change',
  'site expansion': 'Site expansion',
  'public signal': 'Public signal',
  release: 'Release',
}

function matchesFilter(event: GrowthEvent, filter: Filter): boolean {
  if (filter === 'all') return true
  if (filter === 'packaging') return event.type === 'page change' && event.field === 'packaging'
  if (filter === 'page') return event.type === 'page change'
  if (filter === 'site') return event.type === 'site expansion'
  if (filter === 'launch') return event.type === 'public signal'
  if (filter === 'release') return event.type === 'release'
  return true
}

function EventRow({ event }: { event: GrowthEvent }) {
  const isPackaging = event.type === 'page change' && event.field === 'packaging'
  const packagingDiff =
    isPackaging && event.packagingDiff && event.packagingDiff.length > 0 ? (
      <PackagingDiffBlock items={event.packagingDiff} />
    ) : null
  const priceDiff =
    event.type === 'page change' && event.title === 'Price strings changed' && event.before && event.after ? (
      <PriceDiff before={event.before} after={event.after} />
    ) : null
  return (
    <li className="grid gap-2 border-b border-border/70 py-4 last:border-0 sm:grid-cols-[124px_minmax(0,1fr)] sm:gap-5">
      <div>
        <time className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
          {event.label}
        </time>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge variant="secondary">{typeLabel[event.type]}</Badge>
          {isPackaging && <Badge variant="outline">Packaging</Badge>}
          {event.tag && <Badge variant="outline">{event.tag}</Badge>}
        </div>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="max-w-[62ch] text-[14px] font-medium leading-snug">{event.title}</h3>
          <a
            href={event.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 shrink-0 items-center gap-1 text-[12px] font-medium text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground hover:decoration-foreground"
          >
            {event.source}
            <ArrowUpRight className="size-3" />
          </a>
        </div>
        {packagingDiff ? (
          <div className="mt-2">
            {packagingDiff}
            <div className="flex flex-wrap gap-3 pt-1">
              {event.beforeUrl && (
                <a
                  href={event.beforeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center text-[11px] text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                >
                  Before capture
                </a>
              )}
              {event.afterUrl && (
                <a
                  href={event.afterUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center text-[11px] text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                >
                  After capture
                </a>
              )}
            </div>
          </div>
        ) : event.before !== undefined && event.after !== undefined ? (
          <div className="mt-2 space-y-1 text-[13px] leading-relaxed">
            {priceDiff ?? (
              <>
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
              </>
            )}
            <div className="flex flex-wrap gap-3 pt-1">
              {event.beforeUrl && (
                <a
                  href={event.beforeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center text-[11px] text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                >
                  Before capture
                </a>
              )}
              {event.afterUrl && (
                <a
                  href={event.afterUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center text-[11px] text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                >
                  After capture
                </a>
              )}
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
}

export function GrowthTimelineReport({
  report,
  actions,
  nav,
  onGrowthChange,
}: {
  report: Timeline
  actions?: ReactNode
  nav?: ReactNode
  onGrowthChange?: (growth: GrowthTimeline) => void
}) {
  const [growth, setGrowth] = useState<GrowthTimeline | null>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [copying, setCopying] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const target = `${report.domain}${report.path}`
    const load = async () => {
      try {
        const response = await fetch(`/api/growth?url=${encodeURIComponent(target)}`, {
          signal: controller.signal,
        })
        const payload: unknown = await response.json()
        if (!response.ok || !isGrowthTimeline(payload)) {
          throw new Error('The growth timeline could not be read')
        }
        setGrowth(payload)
        onGrowthChange?.(payload)
      } catch (error) {
        if ((error as Error)?.name !== 'AbortError') setFailed(true)
      }
    }
    void load()
    return () => controller.abort()
  }, [report.domain, report.path, onGrowthChange])

  const current = growth ?? buildGrowthTimeline(report)
  const visible = current.events.filter((event) => matchesFilter(event, filter))
  const chapters = chapterize(visible)
  const coverage = assessCoverage({
    pageHistory: current.sources.page,
    siteMap: current.sources.site,
    publicSignals: current.sources.publicSignals,
    feeds: current.sources.feeds,
    releases: current.sources.releases,
    sampled: current.coverage.sampled,
    listed: current.coverage.listed,
  })
  const caveats = [...new Set([...current.caveats, ...coverage.caveats])]
  const brief = buildGrowthBrief(report, current)
  const missing = growth ? missingMonths(growth.events, growth.period.from, growth.period.to) : []

  const copy = async () => {
    setCopying(true)
    try {
      await navigator.clipboard.writeText(growthMarkdown(current))
      toast.success('Timeline Markdown copied')
    } catch {
      toast.error('Could not copy the timeline')
    } finally {
      setCopying(false)
    }
  }

  return (
    <section id="growth" tabIndex={-1} aria-labelledby="growth-brief-title" className="report-section">
      <GrowthBriefPanel
        brief={brief}
        coverage={coverage.level}
        pending={!growth && !failed}
        failed={failed}
        onCopy={() => void copy()}
        copying={copying}
        canCopy={Boolean(growth)}
      />

      {actions}
      {nav}

      <div id="growth-events" className="mt-5 flex flex-wrap items-center gap-2" aria-label="Filter dated events">
        {(Object.keys(filterLabel) as Filter[]).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={`min-h-11 rounded-full border px-3 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors ${
              filter === value
                ? 'border-foreground bg-foreground text-background'
                : 'border-border text-muted-foreground hover:border-foreground/50 hover:text-foreground'
            }`}
          >
            {filterLabel[value]}
          </button>
        ))}
        {!growth && !failed && (
          <span
            className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"
            role="status"
          >
            <Loader2 className="size-3 animate-spin" /> reading site and public lanes
          </span>
        )}
        {failed && (
          <span className="text-[11px] text-muted-foreground">
            Public lanes are unread; page changes still shown.
          </span>
        )}
      </div>

      <div data-testid="growth-events" className="mt-2">
        {visible.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
            No {filter === 'all' ? 'dated' : filterLabel[filter].toLowerCase()} signal in this
            sample. That is not proof nothing happened.
          </p>
        ) : (
          chapters.map((chapter) => (
            <section key={chapter.id} className="mt-4">
              <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
                <h3 className="font-display text-[19px] tracking-[-0.02em]">{chapter.label}</h3>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                  {chapter.title} · {chapter.events.length}
                </span>
              </div>
              <ol>
                {chapter.events.map((event) => (
                  <EventRow key={event.id} event={event} />
                ))}
              </ol>
            </section>
          ))
        )}
      </div>

      {missing.length > 0 && (
        <p className="mt-4 rounded-lg border border-dashed border-border px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
          No dated event in {missing.slice(0, 8).join(', ')}
          {missing.length > 8 ? ` and ${missing.length - 8} more month${missing.length - 8 === 1 ? '' : 's'}` : ''}. Gaps are unread, not unchanged.
        </p>
      )}

      <details className="mt-5 border-t border-border pt-3">
        <summary className="cursor-pointer text-[12px] font-medium text-muted-foreground">
          What this timeline does not prove
        </summary>
        <ul className="mt-3 space-y-1.5 text-[12px] leading-relaxed text-muted-foreground">
          {caveats.map((caveat) => (
            <li key={caveat}>· {caveat}</li>
          ))}
        </ul>
      </details>
    </section>
  )
}
