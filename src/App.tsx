import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Documentary } from '@/components/Documentary'
import { GrowthTimelineReport } from '@/components/GrowthTimeline'
import { OutcomesPanel } from '@/components/OutcomesPanel'
import { SourceContextPanel } from '@/components/SourceContextPanel'
import { Toaster, toast } from 'sonner'
import { Bookmark, GitCompareArrows, Loader2, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { GlyphBackground } from '@/components/ui/backgrounds-glyph'
import { Separator } from '@/components/ui/separator'
import { isCompareResponse, type CompareResponse } from '../shared/battle'
import type { GrowthTimeline } from '../shared/growth'
import {
  isErrorBody,
  isSavedListBody,
  isSavedReport,
  isTimeline,
  type SavedSummary,
} from '../shared/timeline'
import HowItWorks from '@/components/HowItWorks'
import { EmptyState } from '@/components/EmptyState'
import { LiveLoading, LiveReport, type LiveData } from '@/components/LiveReport'
import { LivePanel } from '@/components/LivePanel'
import { ReportActions } from '@/components/ReportActions'
import { SavedReports } from '@/components/SavedReports'

const Gallery = lazy(() => import('@/components/Gallery'))
const CompareCaptures = lazy(() =>
  import('@/components/CompareCaptures').then((module) => ({ default: module.CompareCaptures })),
)
const ArchivePreview = lazy(() =>
  import('@/components/ArchivePreview').then((module) => ({ default: module.ArchivePreview })),
)
const CategoryBattleView = lazy(() =>
  import('@/components/CategoryBattle').then((module) => ({ default: module.CategoryBattleView })),
)

type View = 'report' | 'saved' | 'system' | 'how'
type Mode = 'single' | 'compare'

export default function App() {
  const [view, setView] = useState<View>(() => {
    const hash = window.location.hash
    if (hash === '#system') return 'system'
    if (hash === '#how') return 'how'
    if (hash === '#saved') return 'saved'
    return 'report'
  })
  const [skin, setSkin] = useState<'day' | 'paper' | 'night'>(() => {
    const param = new URLSearchParams(window.location.search).get('skin')
    if (param === 'day' || param === 'paper' || param === 'night') return param
    try {
      return (localStorage.getItem('gd-skin') as 'day' | 'paper' | 'night') || 'day'
    } catch {
      return 'day'
    }
  })

  useEffect(() => {
    document.documentElement.dataset.skin = skin
    try {
      localStorage.setItem('gd-skin', skin)
    } catch {
      /* storage blocked */
    }
  }, [skin])

  const [savedId, setSavedId] = useState<string | null>(() =>
    window.location.hash.startsWith('#report/')
      ? window.location.hash.slice('#report/'.length)
      : null,
  )
  const [savedAt, setSavedAt] = useState<string | null>(null)

  useEffect(() => {
    if (view === 'system') window.history.replaceState(null, '', '#system')
    else if (view === 'how') window.history.replaceState(null, '', '#how')
    else if (view === 'saved') window.history.replaceState(null, '', '#saved')
    else if (savedId) window.history.replaceState(null, '', `#report/${savedId}`)
    else window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }, [view, savedId])

  const [mode, setMode] = useState<Mode>(() =>
    new URLSearchParams(window.location.search).get('compare') ? 'compare' : 'single',
  )
  const [domain, setDomain] = useState('basecamp.com/pricing')
  const [compareInputs, setCompareInputs] = useState<string[]>([
    'basecamp.com/pricing',
    'linear.app/pricing',
  ])
  const [live, setLive] = useState<LiveData | null>(null)
  const [growth, setGrowth] = useState<GrowthTimeline | null>(null)
  const [battle, setBattle] = useState<CompareResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [battleLoading, setBattleLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [savedList, setSavedList] = useState<SavedSummary[]>([])
  const [savedLoading, setSavedLoading] = useState(false)
  const [savedError, setSavedError] = useState<string | null>(null)
  const [section, setSection] = useState('growth')

  const handleGrowthChange = useCallback((nextGrowth: GrowthTimeline) => {
    setGrowth(nextGrowth)
  }, [])

  const build = async (target: string) => {
    setView('report')
    setMode('single')
    setLoading(true)
    setBattleLoading(false)
    setError(null)
    setLive(null)
    setGrowth(null)
    setBattle(null)
    setSavedId(null)
    setSavedAt(null)
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 120_000)
    try {
      const response = await fetch(`/api/timeline?url=${encodeURIComponent(target)}`, {
        signal: controller.signal,
      })
      const payload: unknown = await response.json()
      if (!response.ok) {
        throw new Error(isErrorBody(payload) ? payload.error : 'Could not build the timeline')
      }
      if (!isTimeline(payload)) throw new Error('The server returned an unexpected report')
      setLive(payload)
      const share = new URLSearchParams(window.location.search)
      share.delete('compare')
      share.set('url', target)
      window.history.replaceState(null, '', `${window.location.pathname}?${share.toString()}`)
      window.scrollTo(0, 0)
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') {
        setError('That took too long. The archive may be slow — try again in a minute.')
      } else {
        setError(caught instanceof Error ? caught.message : 'Could not build the timeline')
      }
    } finally {
      window.clearTimeout(timer)
      setLoading(false)
    }
  }

  const buildCompare = async (rawUrls: string[]) => {
    const cleaned = rawUrls.map((item) => item.trim()).filter(Boolean)
    if (cleaned.length < 2) {
      setError('Enter 2 or 3 distinct public page URLs to compare.')
      return
    }
    setView('report')
    setMode('compare')
    setBattleLoading(true)
    setLoading(false)
    setError(null)
    setLive(null)
    setGrowth(null)
    setBattle(null)
    setSavedId(null)
    setSavedAt(null)
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 150_000)
    try {
      const joined = cleaned.slice(0, 3).join(',')
      const response = await fetch(`/api/compare?urls=${encodeURIComponent(joined)}`, {
        signal: controller.signal,
      })
      const payload: unknown = await response.json()
      if (!response.ok) {
        throw new Error(isErrorBody(payload) ? payload.error : 'Could not compare those timelines')
      }
      if (!isCompareResponse(payload)) {
        throw new Error('The server returned an unexpected comparison response')
      }
      setBattle(payload)
      const share = new URLSearchParams(window.location.search)
      share.delete('url')
      share.set('compare', joined)
      window.history.replaceState(null, '', `${window.location.pathname}?${share.toString()}`)
      window.scrollTo(0, 0)
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') {
        setError('That comparison took too long. The archive may be slow — try again in a minute.')
      } else {
        setError(caught instanceof Error ? caught.message : 'Could not compare those timelines')
      }
    } finally {
      window.clearTimeout(timer)
      setBattleLoading(false)
    }
  }

  const run = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const target = domain.trim()
    if (target) void build(target)
  }

  const runCompare = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void buildCompare(compareInputs)
  }

  const startCompareWithRival = () => {
    if (!live) return
    const currentTarget = `${live.domain}${live.path}`
    setCompareInputs([currentTarget, ''])
    setMode('compare')
    setLive(null)
    setGrowth(null)
    setBattle(null)
    setError(null)
    const share = new URLSearchParams(window.location.search)
    share.delete('url')
    share.delete('compare')
    const query = share.toString()
    window.history.replaceState(null, '', query ? `${window.location.pathname}?${query}` : window.location.pathname)
    window.scrollTo(0, 0)
  }

  const refreshSaved = async () => {
    setSavedLoading(true)
    setSavedError(null)
    try {
      const response = await fetch('/api/reports')
      const payload: unknown = await response.json()
      if (!response.ok) {
        throw new Error(isErrorBody(payload) ? payload.error : 'Could not load saved reports')
      }
      if (!isSavedListBody(payload)) throw new Error('The server returned an unexpected list')
      setSavedList(payload.reports)
    } catch (caught) {
      setSavedError(caught instanceof Error ? caught.message : 'Could not load saved reports')
    } finally {
      setSavedLoading(false)
    }
  }

  const openSaved = async (id: string) => {
    setLoading(true)
    setError(null)
    setLive(null)
    setGrowth(null)
    setBattle(null)
    setMode('single')
    try {
      const response = await fetch(`/api/reports/${encodeURIComponent(id)}`)
      const payload: unknown = await response.json()
      if (!response.ok) {
        throw new Error(isErrorBody(payload) ? payload.error : 'Could not open that saved report')
      }
      if (!isSavedReport(payload)) throw new Error('The server returned an unexpected saved report')
      setLive(payload.report)
      setSavedId(payload.id)
      setSavedAt(payload.savedAt)
      setDomain(`${payload.report.domain}${payload.report.path}`)
      setView('report')
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}#report/${payload.id}`,
      )
      window.scrollTo(0, 0)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not open that saved report')
    } finally {
      setLoading(false)
    }
  }

  const save = async () => {
    if (!live || savedAt || saving) return
    setSaving(true)
    try {
      const response = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: `${live.domain}${live.path}` }),
      })
      const payload: unknown = await response.json()
      if (!response.ok) {
        throw new Error(isErrorBody(payload) ? payload.error : 'Could not save the report')
      }
      const id = (payload as { id?: unknown }).id
      const at = (payload as { savedAt?: unknown }).savedAt
      if (typeof id !== 'string' || typeof at !== 'string') {
        throw new Error('The server did not return a saved id')
      }
      setSavedId(id)
      setSavedAt(at)
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}#report/${id}`,
      )
      await refreshSaved()
      toast.success('Report saved', {
        description: 'A frozen copy on this machine. The link reopens it.',
        action: {
          label: 'Copy link',
          onClick: () => {
            const url = `${window.location.origin}${window.location.pathname}${window.location.search}#report/${id}`
            void navigator.clipboard.writeText(url)
          },
        },
      })
    } catch (caught) {
      toast.error('Could not save the report', {
        description: caught instanceof Error ? caught.message : 'Try again.',
      })
    } finally {
      setSaving(false)
    }
  }

  const deleteSaved = async (id: string) => {
    try {
      const response = await fetch(`/api/reports/${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null)
        throw new Error(isErrorBody(payload) ? payload.error : 'Could not delete that report')
      }
      if (savedId === id) {
        setLive(null)
        setGrowth(null)
        setSavedId(null)
        setSavedAt(null)
      }
      await refreshSaved()
      toast.success('Saved report deleted')
    } catch (caught) {
      toast.error('Could not delete the report', {
        description: caught instanceof Error ? caught.message : 'Try again.',
      })
    }
  }

  useEffect(() => {
    void refreshSaved()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!live) return
    const ids = ['growth', 'context', 'documentary', 'compare', 'evidence', 'changes']
    const onScroll = () => {
      let current = ids[0]!
      for (const id of ids) {
        const element = document.getElementById(id)
        if (element && element.getBoundingClientRect().top <= 140) current = id
      }
      setSection(current)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [live])

  useEffect(() => {
    const hash = window.location.hash
    if (hash.startsWith('#report/')) {
      void openSaved(hash.slice('#report/'.length))
      return
    }
    if (hash === '#saved') return
    const params = new URLSearchParams(window.location.search)
    const compareParam = params.get('compare')
    if (compareParam) {
      const parsed = compareParam
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 3)
      if (parsed.length >= 2) {
        setCompareInputs(parsed)
        setMode('compare')
        void buildCompare(parsed)
        return
      }
    }
    const preset = params.get('url')
    if (!preset) return
    setDomain(preset)
    void build(preset)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const targetForm = (
    <form onSubmit={run} className="mt-4 max-w-xl">
      <label
        htmlFor="domain"
        className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground"
      >
        Company domain or public page
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="domain"
          name="domain"
          value={domain}
          onChange={(event) => setDomain(event.target.value)}
          placeholder="https://basecamp.com/pricing"
          autoComplete="off"
          spellCheck={false}
          className="h-11 w-full rounded-xl border border-border bg-card px-3.5 text-sm shadow-xs outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring/40"
        />
        <Button type="submit" disabled={loading || domain.trim().length === 0}>
          {loading ? 'Reading archive…' : 'Build growth timeline'}
        </Button>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        The page record, packaging receipts, archived site footprint and public context. Usually
        20–40 seconds.
      </p>
    </form>
  )

  const compareForm = (
    <form onSubmit={runCompare} className="mt-4 max-w-xl space-y-3">
      <div className="space-y-2.5">
        {compareInputs.map((value, index) => {
          const slot = (['a', 'b', 'c'] as const)[index] ?? 'c'
          const slotLabel = ['Competitor A', 'Competitor B', 'Competitor C'][index] ?? `Competitor ${index + 1}`
          return (
            <div key={slot} className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor={`compare-url-${slot}`}
                  className="mb-1 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground"
                >
                  <i className="battle-dot" data-slot={slot} aria-hidden="true" />
                  {slotLabel}
                </label>
                <input
                  id={`compare-url-${slot}`}
                  name={`compare-${slot}`}
                  value={value}
                  onChange={(event) => {
                    const next = [...compareInputs]
                    next[index] = event.target.value
                    setCompareInputs(next)
                  }}
                  placeholder={
                    index === 0
                      ? 'basecamp.com/pricing'
                      : index === 1
                        ? 'linear.app/pricing'
                        : 'notion.so/pricing'
                  }
                  autoComplete="off"
                  spellCheck={false}
                  className="h-11 w-full rounded-xl border border-border bg-card px-3.5 text-sm shadow-xs outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring/40"
                />
              </div>
              {index === 2 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remove third competitor"
                  onClick={() => setCompareInputs((prev) => prev.slice(0, 2))}
                >
                  <X className="size-4" />
                </Button>
              )}
            </div>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          disabled={
            battleLoading || compareInputs.filter((u) => u.trim().length > 0).length < 2
          }
        >
          {battleLoading ? 'Comparing archives…' : 'Compare timelines'}
        </Button>
        {compareInputs.length < 3 && (
          <Button
            type="button"
            variant="outline"
            onClick={() => setCompareInputs((prev) => [...prev, ''])}
          >
            <Plus className="size-4" /> Add 3rd competitor
          </Button>
        )}
      </div>

      <p className="text-sm text-muted-foreground">
        Side-by-side dated record with shared month rail and gap-caveated first-mover ledger.{' '}
        <button
          type="button"
          className="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
          onClick={() => {
            const preset = ['basecamp.com/pricing', 'linear.app/pricing']
            setCompareInputs(preset)
            void buildCompare(preset)
          }}
        >
          Compare Basecamp vs Linear
        </button>
      </p>
    </form>
  )

  const modeToggle = (
    <div className="mode-toggle" role="group" aria-label="Research mode">
      <button
        type="button"
        aria-pressed={mode === 'single'}
        onClick={() => {
          setMode('single')
          setError(null)
        }}
      >
        Single company
      </button>
      <button
        type="button"
        aria-pressed={mode === 'compare'}
        onClick={() => {
          setMode('compare')
          setError(null)
        }}
      >
        Compare 2–3
      </button>
    </div>
  )

  const hasResult = Boolean(live || battle)

  return (
    <>
      <Toaster
        position="bottom-right"
        theme={skin === 'night' ? 'dark' : 'light'}
        toastOptions={{ style: { fontFamily: 'inherit' } }}
      />
      <div className="min-h-screen">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
        >
          Skip to content
        </a>

        <header className="border-b border-border bg-card">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 md:px-8">
            <button
              onClick={() => setView('report')}
              className="flex items-center gap-2.5 rounded-lg py-1 pr-2 text-left"
            >
              <img
                src={`${import.meta.env.BASE_URL}icon.svg`}
                width={28}
                height={28}
                alt=""
                className="rounded-[6px]"
              />
              <span className="font-display text-[15px] tracking-[-0.01em]">
                Growth Timeline
              </span>
            </button>

            <nav aria-label="Primary" className="flex items-center gap-2">
              <select
                aria-label="Colour theme"
                value={skin}
                onChange={(e) => setSkin(e.target.value as typeof skin)}
                className="theme-select"
              >
                <option value="day">Day</option>
                <option value="paper">Paper</option>
                <option value="night">Night</option>
              </select>
              <Button
                variant="ghost"
                size="sm"
                className="inline-flex"
                onClick={() => {
                  setView('saved')
                  void refreshSaved()
                }}
              >
                <Bookmark />
                Saved
                {savedList.length > 0 && (
                  <span className="ml-1 rounded-full bg-muted px-1.5 font-mono text-[10px] text-muted-foreground">
                    {savedList.length}
                  </span>
                )}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="hidden sm:inline-flex"
                onClick={() => setView('how')}
              >
                How it works
              </Button>
            </nav>
          </div>
        </header>

        {view === 'saved' ? (
          <SavedReports
            reports={savedList}
            loading={savedLoading}
            error={savedError}
            onOpen={(id) => void openSaved(id)}
            onDelete={(id) => void deleteSaved(id)}
            onRefresh={() => void refreshSaved()}
            onBack={() => setView('report')}
          />
        ) : view === 'system' ? (
          <Suspense
            fallback={
              <div className="mx-auto max-w-6xl px-5 py-12 text-sm text-muted-foreground md:px-8">
                Loading the design system…
              </div>
            }
          >
            <Gallery onBack={() => setView('report')} />
          </Suspense>
        ) : view === 'how' ? (
          <HowItWorks onBack={() => setView('report')} />
        ) : (
          <main id="main" className="mx-auto max-w-6xl px-5 pb-20 md:px-8">
            {live ? (
              <div className="report-heading">
                <div>
                  <span className="metadata">
                    {savedAt ? 'Saved' : 'Live'} public growth timeline
                  </span>
                  <h1>
                    {live.domain}
                    <wbr />
                    {live.path}
                  </h1>
                  <p>
                    Checked {live.checkedAt.slice(0, 10)} UTC ·{' '}
                    {savedAt ? 'frozen from the archive' : 'live archive read'}
                  </p>
                </div>
                <Button variant="outline" size="sm" className="shrink-0" onClick={startCompareWithRival}>
                  <GitCompareArrows /> Compare with rival
                </Button>
              </div>
            ) : !battle ? (
              <GlyphBackground className="isolate h-auto [&_canvas]:opacity-20">
                <section className="landing relative z-10">
                  <div>
                    <span className="metadata">Open-source growth tool</span>
                    <h1>Reconstruct a company’s public growth.</h1>
                    <p className="intro">
                      Build a dated, sourced growth timeline: what changed on the offer page,
                      structured packaging shifts, when the site expanded, and public release
                      velocity. Or compare 2–3 competitors side by side.
                    </p>
                    <div className="mt-7">{modeToggle}</div>
                    {mode === 'compare' ? compareForm : targetForm}
                  </div>
                  {!loading && !battleLoading && <EmptyState />}
                </section>
              </GlyphBackground>
            ) : null}

            {loading && <LiveLoading domain={domain} />}
            {battleLoading && (
              <Card className="my-8" role="status" aria-live="polite">
                <CardContent className="flex items-start gap-3 py-6">
                  <Loader2 className="mt-0.5 size-4 animate-spin text-muted-foreground" />
                  <div>
                    <p className="text-[13px] font-medium">
                      Comparing {compareInputs.map((u) => u.trim()).filter(Boolean).length} public
                      timelines in parallel
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                      Reading Wayback captures, packaging receipts, sitemaps, and public release
                      lanes for {compareInputs.map((u) => u.trim()).filter(Boolean).join(' vs ')}.
                      Usually 25–50 seconds.
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}

            {error && (
              <div
                role="alert"
                className="mt-8 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-foreground"
              >
                <span className="font-medium">
                  {mode === 'compare'
                    ? 'Could not compare those timelines.'
                    : 'Could not build that timeline.'}
                </span>{' '}
                {error}
              </div>
            )}

            {battle && (
              <>
                <Suspense fallback={null}>
                  <CategoryBattleView
                    data={battle}
                    onInspectSingle={(target) => {
                      setDomain(target)
                      void build(target)
                    }}
                  />
                </Suspense>
                <details className="target mt-6">
                  <summary>Compare other URLs or research a single page</summary>
                  <div className="mt-3">{modeToggle}</div>
                  {mode === 'compare' ? compareForm : targetForm}
                </details>
              </>
            )}

            {live && (
              <>
                <nav className="report-nav" aria-label="Jump to a report section">
                  <span className="report-nav-label">Jump to</span>
                  {[
                    ['Summary', 'growth'],
                    ['Context', 'context'],
                    ['Narrative', 'documentary'],
                    ['Compare', 'compare'],
                    ['Evidence', 'evidence'],
                    ['Raw log', 'changes'],
                  ].map(([label, target]) => (
                    <button
                      key={label}
                      className={section === target ? 'is-active' : undefined}
                      aria-current={section === target ? 'location' : undefined}
                      onClick={() => {
                        setSection(target)
                        const el = document.getElementById(target)
                        el?.focus({ preventScroll: true })
                        el?.scrollIntoView()
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </nav>
                <GrowthTimelineReport
                  key={`${live.domain}${live.path}`}
                  report={live}
                  onGrowthChange={handleGrowthChange}
                  actions={
                    <div className="mt-4">
                      <ReportActions
                        report={live}
                        growth={growth}
                        skin={skin}
                        savedId={savedId}
                        savedAt={savedAt}
                        saving={saving}
                        onSave={() => void save()}
                      />
                      <details className="target mt-3">
                        <summary>Research another URL</summary>
                        <div className="mt-3">{modeToggle}</div>
                        {mode === 'compare' ? compareForm : targetForm}
                      </details>
                    </div>
                  }
                />
                <SourceContextPanel
                  domain={live.domain}
                  path={live.path}
                  onSelectUrl={(nextUrl) => {
                    setDomain(nextUrl)
                    void build(nextUrl)
                  }}
                />
                <Documentary report={live} />
                <OutcomesPanel />
                <div className="receipts-boundary">
                  <span className="metadata">Receipts</span>
                  <h2>The evidence behind the story</h2>
                  <p>
                    Compare a chosen pair, inspect the sampled captures, and read the dated changes
                    and public-source lanes. The story above does not depend on these counts.
                  </p>
                </div>
                <div id="compare" tabIndex={-1}>
                  <Suspense fallback={null}>
                    <CompareCaptures captures={live.captures} />
                  </Suspense>
                </div>
                <LiveReport data={live} />
                <details className="inspect">
                  <summary>Inspect archived HTML or check the current page</summary>
                  <Suspense fallback={null}>
                    <ArchivePreview captures={live.captures} />
                  </Suspense>
                  <LivePanel report={live} />
                </details>
              </>
            )}
          </main>
        )}

        <footer className="border-t border-border">
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-6 text-[11.5px] text-muted-foreground md:flex-row md:items-center md:justify-between md:px-8">
            <span>
              {live
                ? `Sources: Internet Archive Wayback Machine · ${live.coverage.sampled} of ${live.coverage.available} captures of ${live.domain}${live.path}`
                : battle
                  ? `Sources: Internet Archive Wayback Machine · side-by-side public comparison of ${battle.targets.length} pages`
                  : hasResult
                    ? 'Sources: Internet Archive Wayback Machine'
                    : 'Sources: Internet Archive Wayback Machine · live check is opt-in and never counted as a change'}
            </span>
            <div className="flex items-center gap-4">
              <button onClick={() => setView('saved')} className="hover:text-foreground">
                Saved reports
              </button>
              <Separator orientation="vertical" className="h-3" />
              <button onClick={() => setView('how')} className="hover:text-foreground">
                How it works
              </button>
              <Separator orientation="vertical" className="h-3" />
              <button onClick={() => setView('system')} className="hover:text-foreground">
                Design system
              </button>
              <Separator orientation="vertical" className="h-3" />
              <a
                href="https://github.com/Niraven/growth-documentary"
                target="_blank"
                rel="noreferrer"
                className="hover:text-foreground"
              >
                Source · MIT
              </a>
            </div>
          </div>
        </footer>
      </div>
    </>
  )
}
