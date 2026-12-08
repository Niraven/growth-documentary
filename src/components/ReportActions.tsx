import { Suspense, lazy, useState } from 'react'
import { Bookmark, Check, Download, Image as ImageIcon, Link2, Loader2, Quote } from 'lucide-react'
import { toast } from 'sonner'
import { buildGrowthTimeline, type GrowthTimeline } from '../../shared/growth'
import type { Timeline } from '../../shared/timeline'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { downloadFile, reportCsv, reportJson, reportSlug } from '@/lib/export'
import { citationFor } from '@/lib/citation'
import type { ReceiptSkin } from '@/lib/receiptCard'

const ReceiptExportPanel = lazy(() =>
  import('@/components/ReceiptExportPanel').then((module) => ({
    default: module.ReceiptExportPanel,
  })),
)

type Props = {
  report: Timeline
  growth?: GrowthTimeline | null
  skin?: ReceiptSkin
  savedId: string | null
  savedAt: string | null
  saving: boolean
  onSave: () => void
}

const savedLabel = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })

export function ReportActions({
  report,
  growth,
  skin = 'day',
  savedId,
  savedAt,
  saving,
  onSave,
}: Props) {
  const [showCard, setShowCard] = useState(false)
  const slug = reportSlug(report)
  const activeGrowth = growth ?? buildGrowthTimeline(report)

  const copyLink = async () => {
    const url = window.location.href
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Report link copied')
    } catch {
      toast.error('Could not copy the link', { description: url })
    }
  }

  const cite = async () => {
    const base = `${window.location.origin}${window.location.pathname}${window.location.search}`
    const link = savedId ? `${base}#report/${savedId}` : base
    const citation = citationFor(report, { link })
    try {
      await navigator.clipboard.writeText(citation)
      toast.success('Citation copied', {
        description: 'Coverage window, sample size, field changes and source link.',
      })
    } catch {
      toast.error('Could not copy the citation', { description: citation })
    }
  }

  return (
    <div className="space-y-3">
      <div className="report-actions flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={copyLink}>
          <Link2 /> Copy link
        </Button>
        {savedAt ? (
          <Badge variant="good">
            <Check /> Saved {savedLabel(savedAt)}
          </Badge>
        ) : (
          <Button variant="outline" size="sm" onClick={onSave} disabled={saving}>
            {saving ? <Loader2 className="animate-spin" /> : <Bookmark />}
            {saving ? 'Saving…' : 'Save report'}
          </Button>
        )}

        <Button
          variant={showCard ? 'default' : 'outline'}
          size="sm"
          aria-expanded={showCard}
          onClick={() => setShowCard((open) => !open)}
        >
          <ImageIcon /> Teardown card
        </Button>

        <details className="exports">
          <summary>Export or cite</summary>
          <div className="flex flex-wrap items-center gap-2 py-2">
            <Button variant="outline" size="sm" onClick={cite}>
              <Quote /> Copy citation
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => downloadFile(`${slug}.csv`, 'text/csv', reportCsv(report))}
            >
              <Download /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => downloadFile(`${slug}.json`, 'application/json', reportJson(report))}
            >
              <Download /> Export JSON
            </Button>
          </div>
        </details>
      </div>

      {showCard && (
        <Suspense fallback={null}>
          <ReceiptExportPanel report={report} growth={activeGrowth} skin={skin} />
        </Suspense>
      )}
    </div>
  )
}
