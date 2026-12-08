import { ArrowUpRight } from 'lucide-react'
import type {
  PackagingDimension,
  PackagingDiffItem,
  PackagingFlag,
  PackagingReceipt,
  PackagingSignals,
} from '../../shared/packaging'
import { Badge } from '@/components/ui/badge'

const DIMENSION_LABEL: Record<PackagingDimension, string> = {
  tiers: 'Tiers',
  freeTier: 'Free tier',
  freeTrial: 'Free trial',
  enterpriseGate: 'Enterprise gate',
  billingUnits: 'Billing',
  primaryCta: 'Primary CTA',
}

const BILLING_LABEL: Record<string, string> = {
  'per-seat': 'Per seat',
  'flat-monthly': 'Flat monthly',
  annual: 'Annual',
  usage: 'Usage-based',
  credits: 'Credits',
  'one-time': 'One-time',
  custom: 'Custom',
}

function flagValue(flag: PackagingFlag): { label: string; tone: 'present' | 'absent' | 'unknown' } {
  if (flag.state === 'present') return { label: 'Present', tone: 'present' }
  if (flag.state === 'absent') return { label: 'Not observed', tone: 'absent' }
  return { label: 'Unknown (gap)', tone: 'unknown' }
}

function ReceiptDisclosure({
  receipts,
  label = 'DOM receipt',
}: {
  receipts: PackagingReceipt[]
  label?: string
}) {
  if (receipts.length === 0) return null
  return (
    <details className="packaging-receipt-details">
      <summary>{receipts.length === 1 ? label : `${receipts.length} receipts`}</summary>
      <ul className="packaging-receipt-list">
        {receipts.map((receipt, index) => (
          <li key={`${receipt.value}-${receipt.tag}-${index}`}>
            <blockquote className="packaging-quote">“{receipt.excerpt}”</blockquote>
            <div className="packaging-receipt-meta">
              <span>&lt;{receipt.tag}&gt;</span>
              <a href={receipt.url} target="_blank" rel="noreferrer">
                Snapshot <ArrowUpRight className="size-3" aria-hidden="true" />
              </a>
            </div>
          </li>
        ))}
      </ul>
    </details>
  )
}

/**
 * Compact 5-column (2-col on mobile) editorial hairline ledger for the latest
 * structured packaging snapshot. Every extracted claim links to its verbatim
 * DOM quote and Wayback capture URL; 'unknown' is shown honestly as a gap.
 */
export function PackagingSnapshotStrip({
  packaging,
  shifts = 0,
  compact = false,
}: {
  packaging: PackagingSignals
  shifts?: number
  compact?: boolean
}) {
  const freeTier = flagValue(packaging.freeTier)
  const enterpriseGate = flagValue(packaging.enterpriseGate)
  const freeTrialPresent = packaging.freeTrial.state === 'present'

  const cells: Array<{
    key: string
    label: string
    value: string
    subnote?: string
    tone: 'present' | 'absent' | 'unknown'
    receipts: PackagingReceipt[]
  }> = [
    {
      key: 'tiers',
      label: 'Tiers',
      value:
        packaging.tiers.length > 0
          ? packaging.tiers.map((tier) => tier.value).join(' · ')
          : 'Unread / none read',
      tone: packaging.tiers.length > 0 ? 'present' : 'unknown',
      receipts: packaging.tiers,
    },
    {
      key: 'freeTier',
      label: 'Free tier',
      value: freeTier.label,
      subnote:
        freeTrialPresent && packaging.freeTier.state !== 'present'
          ? 'Free trial observed'
          : undefined,
      tone: freeTier.tone,
      receipts: [
        ...(packaging.freeTier.receipt ? [packaging.freeTier.receipt] : []),
        ...(freeTrialPresent && packaging.freeTrial.receipt ? [packaging.freeTrial.receipt] : []),
      ],
    },
    {
      key: 'enterpriseGate',
      label: 'Enterprise gate',
      value: enterpriseGate.label,
      tone: enterpriseGate.tone,
      receipts: packaging.enterpriseGate.receipt ? [packaging.enterpriseGate.receipt] : [],
    },
    {
      key: 'billingUnits',
      label: 'Billing units',
      value:
        packaging.billingUnits.length > 0
          ? packaging.billingUnits
              .map((unit) => BILLING_LABEL[unit.value] ?? unit.value)
              .join(' · ')
          : 'Unknown (gap)',
      tone: packaging.billingUnits.length > 0 ? 'present' : 'unknown',
      receipts: packaging.billingUnits,
    },
    {
      key: 'primaryCta',
      label: 'Primary CTA',
      value: packaging.primaryCta ? `“${packaging.primaryCta.excerpt}”` : 'Unknown (gap)',
      tone: packaging.primaryCta ? 'present' : 'unknown',
      receipts: packaging.primaryCta ? [packaging.primaryCta] : [],
    },
  ]

  return (
    <div
      className={`packaging-strip${compact ? ' is-compact' : ''}`}
      data-testid="packaging-snapshot"
      aria-label="Latest packaging and positioning snapshot"
    >
      <div className="packaging-strip-head">
        <span className="metadata">Latest packaging snapshot · DOM-quoted</span>
        {shifts > 0 && (
          <span className="packaging-shift-count">
            {shifts} packaging shift{shifts === 1 ? '' : 's'} in sample
          </span>
        )}
      </div>
      <dl className="packaging-ledger">
        {cells.map((cell) => (
          <div key={cell.key} className="packaging-cell" data-tone={cell.tone}>
            <dt>{cell.label}</dt>
            <dd>
              <span className="packaging-cell-value">{cell.value}</span>
              {cell.subnote && <span className="packaging-cell-subnote">{cell.subnote}</span>}
              <ReceiptDisclosure receipts={cell.receipts} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/**
 * Structured before -> after packaging shift rows with dimension badge,
 * factual summary, verbatim DOM quotes, and direct archive snapshot links.
 */
export function PackagingDiffBlock({
  items,
  compact = false,
}: {
  items: PackagingDiffItem[]
  compact?: boolean
}) {
  if (items.length === 0) return null

  return (
    <ul className={`packaging-diff-list${compact ? ' is-compact' : ''}`} data-testid="packaging-diff">
      {items.map((item, idx) => (
        <li key={`${item.dimension}-${idx}`} className="packaging-diff-item">
          <div className="packaging-diff-top">
            <Badge variant="outline">{DIMENSION_LABEL[item.dimension] ?? item.dimension}</Badge>
            <span className="packaging-diff-summary">{item.summary}</span>
          </div>

          <div className="packaging-diff-pair">
            <div className="packaging-diff-side">
              <span className="packaging-diff-tag">Before</span>
              <span className="packaging-diff-before">{item.before || '—'}</span>
            </div>
            <div className="packaging-diff-side">
              <span className="packaging-diff-tag">After</span>
              <span className="packaging-diff-after">{item.after || '—'}</span>
            </div>
          </div>

          {(item.beforeReceipt || item.afterReceipt) && (
            <div className="packaging-diff-receipts">
              {item.beforeReceipt && (
                <a
                  href={item.beforeReceipt.url}
                  target="_blank"
                  rel="noreferrer"
                  className="packaging-receipt-link"
                >
                  <span>
                    Before receipt: “{item.beforeReceipt.excerpt}” (&lt;{item.beforeReceipt.tag}&gt;)
                  </span>
                  <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
                </a>
              )}
              {item.afterReceipt && (
                <a
                  href={item.afterReceipt.url}
                  target="_blank"
                  rel="noreferrer"
                  className="packaging-receipt-link"
                >
                  <span>
                    After receipt: “{item.afterReceipt.excerpt}” (&lt;{item.afterReceipt.tag}&gt;)
                  </span>
                  <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
