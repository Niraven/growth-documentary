import { useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { isSiteGraph, type SiteGraph } from '../../shared/sitegraph'
import { isSignalsReport, type SignalsReport } from '../../shared/signals'

type ContextState = {
  graph: SiteGraph | null
  signals: SignalsReport | null
  graphFailed: boolean
  signalsFailed: boolean
}

const TYPE_LABEL: Record<string, string> = {
  pricing: 'Pricing',
  product: 'Product',
  compare: 'Compare',
  integrations: 'Integrations',
  changelog: 'Changelog',
  careers: 'Careers',
  docs: 'Docs',
  blog: 'Blog',
  other: 'Other',
}

const RELATED_TYPES = ['pricing', 'changelog', 'compare', 'docs'] as const

const formatShortDate = (iso: string | null): string => {
  if (!iso) return ''
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return iso.slice(0, 10)
  return new Date(parsed).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function SourceContextPanel({
  domain,
  path,
  onSelectUrl,
}: {
  domain: string
  path: string
  onSelectUrl?: (url: string) => void
}) {
  const [state, setState] = useState<ContextState>({
    graph: null,
    signals: null,
    graphFailed: false,
    signalsFailed: false,
  })
  const target = `${domain}${path}`

  useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      const [graphResponse, signalsResponse] = await Promise.allSettled([
        fetch(`/api/sitegraph?url=${encodeURIComponent(target)}`, { signal: controller.signal }),
        fetch(`/api/signals?url=${encodeURIComponent(target)}`, { signal: controller.signal }),
      ])
      if (graphResponse.status === 'fulfilled') {
        try {
          const payload: unknown = await graphResponse.value.json()
          if (graphResponse.value.ok && isSiteGraph(payload)) {
            setState((current) => ({ ...current, graph: payload }))
          } else setState((current) => ({ ...current, graphFailed: true }))
        } catch {
          setState((current) => ({ ...current, graphFailed: true }))
        }
      } else setState((current) => ({ ...current, graphFailed: true }))
      if (signalsResponse.status === 'fulfilled') {
        try {
          const payload: unknown = await signalsResponse.value.json()
          if (signalsResponse.value.ok && isSignalsReport(payload)) {
            setState((current) => ({ ...current, signals: payload }))
          } else setState((current) => ({ ...current, signalsFailed: true }))
        } catch {
          setState((current) => ({ ...current, signalsFailed: true }))
        }
      } else setState((current) => ({ ...current, signalsFailed: true }))
    }
    void load()
    return () => controller.abort()
  }, [target])

  const { graph, signals } = state
  const pageTypes = graph
    ? Object.entries(graph.pageTypes)
        .filter(([, count]) => count > 0)
        .sort(([, a], [, b]) => b - a)
    : []

  // Pick up to one representative related page per key surface type for 1-click multi-page jump
  const relatedPages = graph
    ? RELATED_TYPES.map((type) => {
        const match = graph.pages.find((page) => page.type === type)
        if (!match) return null
        return { type, label: TYPE_LABEL[type] ?? type, url: match.url }
      }).filter((item): item is { type: (typeof RELATED_TYPES)[number]; label: string; url: string } => item !== null)
    : []

  const jobs = signals?.jobs
  const jobsLabel = !jobs
    ? state.signalsFailed
      ? 'unread'
      : 'reading'
    : jobs.status === 'read'
      ? `${jobs.openRoles ?? 0} open`
      : jobs.status === 'empty'
        ? 'not detected'
        : 'unread'

  const releases = signals?.releases
  const releasesBadge: { label: string; variant: 'good' | 'outline' | 'warn' } = !releases
    ? state.signalsFailed
      ? { label: 'unread', variant: 'warn' }
      : { label: 'reading', variant: 'outline' }
    : releases.status === 'read'
      ? { label: `read · ${releases.entries.length}`, variant: 'good' }
      : releases.status === 'empty'
        ? { label: 'no rows', variant: 'outline' }
        : { label: 'unread', variant: 'warn' }

  const feedLabel = !signals?.feeds
    ? state.signalsFailed
      ? 'unread'
      : 'reading'
    : signals.feeds.status === 'read'
      ? `${signals.feeds.entries.length} entries`
      : signals.feeds.status === 'empty'
        ? 'empty'
        : 'unavailable — not zero'

  return (
    <section id="context" tabIndex={-1} aria-labelledby="context-title" className="report-section">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="metadata">Public surface &amp; current signals</span>
          <h2 id="context-title">More context, still sourced</h2>
        </div>
        <Badge variant="outline">current snapshot</Badge>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {/* 1. Site Surface + 1-click Related Pages */}
        <article className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[13px] font-medium">Site surface</h3>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
              {graph ? `${graph.fetched} pages read` : state.graphFailed ? 'unread' : 'reading'}
            </span>
          </div>
          {!graph ? (
            <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
              {state.graphFailed
                ? 'The same-origin page graph could not be read. No page types are inferred.'
                : 'Reading public pages and sitemap discovery.'}
            </p>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {pageTypes.map(([type, count]) => (
                  <Badge key={type} variant="secondary">
                    {TYPE_LABEL[type] ?? type} {count}
                  </Badge>
                ))}
              </div>
              <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
                {graph.discovered} URLs discovered · {graph.fetched} pages read. Same-origin public
                pages only.
              </p>
              {graph.notes.length > 0 && (
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  {graph.notes[0]}
                </p>
              )}

              {relatedPages.length > 0 && (
                <div className="mt-3 border-t border-dashed border-border pt-2.5">
                  <span className="block font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
                    Jump to related page timeline
                  </span>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {relatedPages.map((page) => (
                      <a
                        key={page.type}
                        href={`?url=${encodeURIComponent(page.url)}`}
                        onClick={(event) => {
                          if (!onSelectUrl) return
                          event.preventDefault()
                          onSelectUrl(page.url)
                        }}
                        className="related-page-pill"
                      >
                        {page.label}
                        <ArrowUpRight className="size-3" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-2 flex flex-wrap gap-3">
                {graph.sitemapUrl && (
                  <a
                    href={graph.sitemapUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 items-center gap-1 text-[11px] text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                  >
                    Sitemap <ArrowUpRight className="size-3" />
                  </a>
                )}
                {graph.pages[0] && (
                  <a
                    href={graph.pages[0].url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 items-center gap-1 text-[11px] text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                  >
                    First page <ArrowUpRight className="size-3" />
                  </a>
                )}
              </div>
            </>
          )}
        </article>

        {/* 2. Product Velocity (GitHub Releases + Changelog Feed) */}
        <article className="rounded-xl border border-border bg-card p-4" data-testid="releases-card">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[13px] font-medium">Product velocity (Releases)</h3>
            <Badge variant={releasesBadge.variant}>{releasesBadge.label}</Badge>
          </div>
          {!releases ? (
            <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
              {state.signalsFailed
                ? 'Could not read GitHub releases or a public changelog feed. This lane is unread, not zero.'
                : 'Checking public GitHub Releases Atom and changelog feeds.'}
            </p>
          ) : releases.status !== 'read' ? (
            <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">{releases.note}</p>
          ) : (
            <>
              <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
                {releases.provider === 'mixed'
                  ? 'GitHub Releases + Changelog feed'
                  : releases.provider ?? 'Public release feed'}{' '}
                · {releases.entries.length} observed release
                {releases.entries.length === 1 ? '' : 's'}.
              </p>
              <ul className="mt-3 space-y-2">
                {releases.entries.slice(0, 5).map((entry) => (
                  <li key={entry.url} className="border-t border-dashed border-border/80 pt-2 first:border-0 first:pt-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {entry.tag ? (
                        <Badge variant="secondary">{entry.tag}</Badge>
                      ) : (
                        <Badge variant="outline">{entry.provider}</Badge>
                      )}
                      {entry.publishedAt && (
                        <time className="font-mono text-[10px] text-muted-foreground">
                          {formatShortDate(entry.publishedAt)}
                        </time>
                      )}
                    </div>
                    <a
                      href={entry.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex min-h-11 items-center gap-1 text-[12px] leading-snug text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
                    >
                      {entry.title}
                      <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
              {(releases.repoUrl || releases.feedUrl) && (
                <div className="mt-2 flex flex-wrap gap-3 border-t border-border pt-2">
                  {releases.repoUrl && (
                    <a
                      href={releases.repoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 text-[11px] text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                    >
                      GitHub repo <ArrowUpRight className="size-3" />
                    </a>
                  )}
                  {releases.feedUrl && (
                    <a
                      href={releases.feedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 text-[11px] text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                    >
                      Release feed <ArrowUpRight className="size-3" />
                    </a>
                  )}
                </div>
              )}
            </>
          )}
        </article>

        {/* 3. Hiring Snapshot */}
        <article className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[13px] font-medium">Hiring snapshot</h3>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
              {jobsLabel}
            </span>
          </div>
          {!jobs ? (
            <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
              {state.signalsFailed
                ? 'The public jobs lane could not be read. No hiring claim is made.'
                : 'Reading public ATS boards.'}
            </p>
          ) : jobs.status !== 'read' ? (
            <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">{jobs.note}</p>
          ) : (
            <>
              <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
                {jobs.provider ?? 'Public ATS'} · {jobs.openRoles ?? 0} open role
                {jobs.openRoles === 1 ? '' : 's'} in this snapshot.
              </p>
              {jobs.roles.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {jobs.roles.slice(0, 4).map((role) => (
                    <li key={role.url}>
                      <a
                        href={role.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-11 items-center gap-2 text-[12px] text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                      >
                        {role.title}
                        {role.location && <span className="text-[10px]">· {role.location}</span>}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {signals?.feeds && (
            <p className="mt-3 border-t border-border pt-2 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
              Blog / RSS feed: {feedLabel}
            </p>
          )}
        </article>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        The site graph is a bounded same-origin read, not a full crawl. Product velocity reads
        linked public GitHub Releases Atom or changelog feeds only. The hiring card is a current
        public snapshot, not a historical series. None is a growth metric.
      </p>
    </section>
  )
}
