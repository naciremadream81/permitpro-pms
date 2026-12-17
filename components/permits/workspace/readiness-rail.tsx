'use client'

/**
 * Readiness rail (desktop ≥ 900px) and its mobile counterparts: the summary
 * strip under the title and the pinned bottom action bar.
 */

import React from 'react'
import { ChevronDown } from 'lucide-react'
import { BlueprintFrame, Corners, ProgressBar } from '@/components/ui/blueprint'
import { cn } from '@/lib/utils'
import type { CheckLine, RailAction, RailModel, WorkspaceInspection } from '@/lib/permit-workspace'
import { inspectionWhen, nextOpenInspection, shortDate } from '@/lib/permit-workspace'

const ICON_PATH: Record<CheckLine['icon'], string> = {
  x: 'M18 6 6 18M6 6l12 12',
  warn: 'M12 8v5M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  ok: 'M20 6 9 17l-5-5',
}

const TONE_CLASS: Record<CheckLine['tone'], string> = {
  urgent: 'text-urgent',
  warning: 'text-steel-600',
  muted: 'text-muted',
  ok: 'text-ink',
}

const ICON_LABEL: Record<CheckLine['icon'], string> = {
  x: 'Blocker: ',
  warn: 'Warning: ',
  ok: 'Done: ',
}

function CheckIcon({ icon }: { icon: CheckLine['icon'] }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="mt-0.5 flex-none"
    >
      <path d={ICON_PATH[icon]} />
    </svg>
  )
}

export interface InspectionProgress {
  passed: number
  total: number
  inspections: WorkspaceInspection[]
  lapsesAt: string | null
  permitLifeDays: number
}

function RailButtons({
  rail,
  busy,
  onAction,
  layout,
}: {
  rail: RailModel
  busy: RailAction | null
  onAction: (a: RailAction) => void
  layout: 'stack' | 'row'
}) {
  return (
    <>
      {rail.secondary && (
        <button
          type="button"
          onClick={() => onAction(rail.secondary!.action)}
          disabled={busy !== null}
          className={cn(
            'border border-border font-heading text-[14px] font-semibold text-ink transition-colors hover:bg-[var(--band-hover)] disabled:cursor-not-allowed disabled:opacity-45',
            layout === 'stack' ? 'min-h-[42px] w-full' : 'min-h-12 flex-1'
          )}
        >
          {busy === rail.secondary.action ? 'Working…' : rail.secondary.label}
        </button>
      )}
      {rail.primary && (
        <button
          type="button"
          onClick={() => rail.primary!.enabled && onAction(rail.primary!.action)}
          disabled={!rail.primary.enabled || busy !== null}
          aria-disabled={!rail.primary.enabled || busy !== null}
          className={cn(
            'pp-blueprint relative border-accent bg-accent font-heading text-[14px] font-semibold text-accent-foreground transition-colors hover:bg-steel-600 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-accent',
            layout === 'stack' ? 'min-h-[42px] w-full' : 'min-h-12 flex-[1.4]'
          )}
        >
          <Corners />
          {busy === rail.primary.action ? 'Working…' : rail.primary.label}
        </button>
      )}
    </>
  )
}

export function ReadinessRail({
  rail,
  pct,
  done,
  total,
  lines,
  inspections,
  busy,
  onAction,
  onOverride,
}: {
  rail: RailModel
  pct: number
  done: number
  total: number
  lines: CheckLine[]
  inspections: InspectionProgress
  busy: RailAction | null
  onAction: (a: RailAction) => void
  onOverride: (target: string) => void
}) {
  return (
    <BlueprintFrame
      as="aside"
      aria-label="Readiness"
      className="sticky top-4 flex flex-col gap-4 p-[20px]"
    >
      <div className="flex flex-col gap-1">
        <span className="pp-kicker">{rail.title}</span>
        <div className="text-[15px] text-ink">{rail.sub}</div>
      </div>

      {rail.showReadiness && (
        <div className="flex flex-col gap-2.5 border-t border-border pt-3.5">
          <span className="text-[12px] text-muted">Readiness to submit</span>
          <div className="flex items-baseline gap-2.5">
            <span className="font-heading text-[44px] font-semibold leading-none tracking-[-0.03em] text-ink">
              {pct}%
            </span>
            <span className="text-[13px] text-muted">
              {done}/{total} required items
            </span>
          </div>
          <ProgressBar pct={pct} label="Readiness to submit" />
          <ul className="mt-1 flex flex-col gap-2">
            {lines.map((line) => (
              <li
                key={line.key}
                className={cn('flex items-start gap-2 text-[14px] leading-[1.4]', TONE_CLASS[line.tone])}
              >
                <CheckIcon icon={line.icon} />
                <span className="flex-1">
                  <span className="sr-only">{ICON_LABEL[line.icon]}</span>
                  {line.text}
                </span>
                {line.overrideTarget && (
                  <button
                    type="button"
                    onClick={() => onOverride(line.overrideTarget!)}
                    className="px-1.5 font-heading text-[12px] font-semibold text-accent hover:bg-steel-100"
                  >
                    Override
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {rail.showInspections && <InspectionRailBlock {...inspections} />}

      {(rail.primary || rail.secondary || rail.hint) && (
        <div className="flex flex-col gap-2 border-t border-border pt-3.5">
          <RailButtons rail={rail} busy={busy} onAction={onAction} layout="stack" />
          {rail.hint && <span className="text-[13px] leading-[1.45] text-muted">{rail.hint}</span>}
        </div>
      )}
    </BlueprintFrame>
  )
}

function InspectionRailBlock({ passed, total, inspections, lapsesAt, permitLifeDays }: InspectionProgress) {
  const next = nextOpenInspection(inspections)
  return (
    <div className="flex flex-col gap-2.5 border-t border-border pt-3.5">
      <span className="text-[12px] text-muted">Progress</span>
      {total === 0 ? (
        <span className="text-[14px] text-muted">No inspections on this permit yet.</span>
      ) : (
        <>
          <div className="flex items-baseline gap-2.5">
            <span className="font-heading text-[44px] font-semibold leading-none tracking-[-0.03em] text-ink">
              {passed} / {total}
            </span>
            <span className="text-[13px] text-muted">passed</span>
          </div>
          <ProgressBar pct={total ? (passed / total) * 100 : 0} label="Inspections passed" />
          <span className="text-[14px] text-ink">
            {next ? `Next: ${next.type} · ${next.scheduledAt ? inspectionWhen(next) : 'not scheduled'}` : 'All inspections logged.'}
          </span>
        </>
      )}
      {lapsesAt && (
        <div className="flex flex-col gap-0.5 border border-border px-3 py-2.5">
          <span className="text-[13px] font-semibold text-ink">
            Permit lapses {shortDate(lapsesAt)} unless {passed ? 'another' : 'an'} inspection passes
          </span>
          <span className="text-[12px] text-muted">
            {permitLifeDays} days after issue or the last passed inspection. The clock restarts at every pass.
          </span>
        </div>
      )}
    </div>
  )
}

/** Mobile summary strip: `{pct}%` + `N blockers`, expands to the check list. */
export function SummaryStrip({
  big,
  sub,
  urgent,
  pct,
  open,
  onToggle,
  lines,
  onLine,
  onOverride,
}: {
  big: string
  sub: string
  urgent: boolean
  pct: number
  open: boolean
  onToggle: () => void
  lines: CheckLine[]
  onLine: (line: CheckLine) => void
  onOverride: (target: string) => void
}) {
  return (
    <BlueprintFrame className="min-[900px]:hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center gap-2.5 px-[18px] py-2.5 text-left"
      >
        <span className="font-heading text-[22px] font-semibold leading-none text-ink">{big}</span>
        <span className={cn('flex-1 text-[14px]', urgent ? 'text-urgent' : 'text-steel-700')}>{sub}</span>
        <ChevronDown
          aria-hidden
          strokeWidth={1.5}
          className={cn('h-5 w-5 transition-transform', open && 'rotate-180')}
        />
      </button>
      <ProgressBar pct={pct} label="Progress" className="mx-[18px] mb-3 h-1.5" />
      {open && lines.length > 0 && (
        <ul className="flex flex-col border-t border-border">
          {lines.map((line) => (
            <li
              key={line.key}
              className={cn('flex min-h-12 items-center gap-1.5 border-b border-border pl-[18px] pr-2.5', TONE_CLASS[line.tone])}
            >
              <CheckIcon icon={line.icon} />
              <button
                type="button"
                onClick={() => onLine(line)}
                disabled={!line.checklistItemId && !line.goReview}
                className="min-h-12 flex-1 px-1 text-left text-[14px] disabled:cursor-default"
              >
                <span className="sr-only">{ICON_LABEL[line.icon]}</span>
                {line.text}
              </button>
              {line.overrideTarget && (
                <button
                  type="button"
                  onClick={() => onOverride(line.overrideTarget!)}
                  className="min-h-11 px-2 font-heading text-[13px] font-semibold text-accent"
                >
                  Override
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </BlueprintFrame>
  )
}

/** Mobile pinned bottom bar: hint, then secondary + primary side by side. */
export function MobileActionBar({
  rail,
  busy,
  onAction,
}: {
  rail: RailModel
  busy: RailAction | null
  onAction: (a: RailAction) => void
}) {
  if (!rail.primary && !rail.secondary && !rail.hint) return null
  return (
    <div
      data-mobile-action-bar
      className="fixed inset-x-0 bottom-0 z-40 flex flex-col gap-2 border-t border-border bg-canvas px-5 pb-6 pt-3 min-[900px]:hidden"
    >
      {rail.hint && <span className="text-[13px] leading-[1.4] text-muted">{rail.hint}</span>}
      {(rail.primary || rail.secondary) && (
        <div className="flex gap-2">
          <RailButtons rail={rail} busy={busy} onAction={onAction} layout="row" />
        </div>
      )}
    </div>
  )
}
