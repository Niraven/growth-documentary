import { useMemo, useState } from 'react'
import { Check, Copy, Download, FileJson, Image as ImageIcon, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { assessCoverage } from '../../shared/coverage'
import { growthDocumentary } from '../../shared/documentary'
import type { GrowthTimeline } from '../../shared/growth'
import { buildGrowthBrief } from '../../shared/growthBrief'
import type { Timeline } from '../../shared/timeline'
import { Button } from '@/components/ui/button'
import { downloadBlob, downloadFile, reportSlug } from '@/lib/export'
import {
  buildReceiptSvg,
  RECEIPT_DIMENSIONS,
  renderReceiptPng,
  type ReceiptAspect,
  type ReceiptSkin,
} from '@/lib/receiptCard'
import { storyboardJson } from '@/lib/storyboard'

type Props = {
  report: Timeline
  growth: GrowthTimeline
  skin: ReceiptSkin
}

const SKIN_LABEL: Record<ReceiptSkin, string> = {
  day: 'Day',
  paper: 'Paper',
  night: 'Night',
}

export function ReceiptExportPanel({ report, growth, skin }: Props) {
  const [aspect, setAspect] = useState<ReceiptAspect>('16:9')
  const [busy, setBusy] = useState<'png' | 'copy' | null>(null)
  const [copied, setCopied] = useState(false)

  const slug = reportSlug(report)
  const brief = useMemo(() => buildGrowthBrief(report, growth), [report, growth])
  const coverage = useMemo(
    () =>
      assessCoverage({
        pageHistory: growth.sources.page,
        siteMap: growth.sources.site,
        publicSignals: growth.sources.publicSignals,
        feeds: growth.sources.feeds,
        releases: growth.sources.releases,
        sampled: growth.coverage.sampled,
        listed: growth.coverage.listed,
      }),
    [growth],
  )

  const svg = useMemo(
    () => buildReceiptSvg({ report, brief, growth, coverage }, { aspect, skin }),
    [report, brief, growth, coverage, aspect, skin],
  )

  const previewSrc = useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    [svg],
  )

  const dims = RECEIPT_DIMENSIONS[aspect]
  const aspectTag = aspect === '16:9' ? '16x9' : '4x5'

  const handleDownloadSvg = () => {
    downloadFile(`${slug}-receipt-${aspectTag}.svg`, 'image/svg+xml', svg)
    toast.success('SVG teardown card downloaded')
  }

  const handleDownloadPng = async () => {
    setBusy('png')
    try {
      const png = await renderReceiptPng(svg, dims.width, dims.height)
      downloadBlob(`${slug}-receipt-${aspectTag}.png`, png)
      toast.success('PNG teardown card downloaded', {
        description: `${dims.width * 2}×${dims.height * 2}px retina export (${aspect})`,
      })
    } catch (caught) {
      toast.error('Could not export PNG', {
        description: caught instanceof Error ? caught.message : 'Download the SVG instead.',
      })
    } finally {
      setBusy(null)
    }
  }

  const handleCopyPng = async () => {
    setBusy('copy')
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('Clipboard image copy is not supported in this browser.')
      }
      const png = await renderReceiptPng(svg, dims.width, dims.height)
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      setCopied(true)
      toast.success('PNG receipt copied to clipboard')
      window.setTimeout(() => setCopied(false), 2000)
    } catch (caught) {
      toast.error('Could not copy PNG to clipboard', {
        description:
          caught instanceof Error
            ? `${caught.message} Use Download PNG instead.`
            : 'Use Download PNG instead.',
      })
    } finally {
      setBusy(null)
    }
  }

  const handleDownloadStoryboard = () => {
    const documentary = growthDocumentary(report)
    const json = storyboardJson(report, growth, documentary)
    downloadFile(`${slug}-storyboard.v1.json`, 'application/json', json)
    toast.success('Storyboard JSON downloaded', {
      description: 'Schema growth-documentary.storyboard.v1 ready for video pipelines.',
    })
  }

  return (
    <div className="receipt-export-panel" data-testid="receipt-export-panel">
      <div className="receipt-export-bar">
        <div className="receipt-aspect-toggle" role="group" aria-label="Receipt card aspect ratio">
          <button
            type="button"
            aria-pressed={aspect === '16:9'}
            onClick={() => setAspect('16:9')}
          >
            16:9 Card (1200×675)
          </button>
          <button
            type="button"
            aria-pressed={aspect === '4:5'}
            onClick={() => setAspect('4:5')}
          >
            4:5 Carousel (1080×1350)
          </button>
        </div>
        <span className="metadata">Theme: {SKIN_LABEL[skin]} · 0 external deps</span>
      </div>

      <div className={`receipt-preview-frame ${aspect === '4:5' ? 'is-portrait' : 'is-landscape'}`}>
        <img
          src={previewSrc}
          alt={`Preview of ${aspect} teardown receipt card for ${report.domain}${report.path}`}
          width={dims.width}
          height={dims.height}
        />
      </div>

      <div className="receipt-export-actions">
        <Button variant="default" size="sm" onClick={() => void handleDownloadPng()} disabled={busy !== null}>
          {busy === 'png' ? <Loader2 className="animate-spin" /> : <ImageIcon />}
          Download PNG
        </Button>
        <Button variant="outline" size="sm" onClick={handleDownloadSvg} disabled={busy !== null}>
          <Download />
          Download SVG
        </Button>
        <Button variant="outline" size="sm" onClick={() => void handleCopyPng()} disabled={busy !== null}>
          {busy === 'copy' ? (
            <Loader2 className="animate-spin" />
          ) : copied ? (
            <Check />
          ) : (
            <Copy />
          )}
          {copied ? 'Copied PNG' : 'Copy PNG'}
        </Button>
        <Button variant="outline" size="sm" onClick={handleDownloadStoryboard}>
          <FileJson />
          Export Storyboard JSON
        </Button>
      </div>
    </div>
  )
}
