'use client'

/** Review, Inspections and Activity tabs of the permit workspace. */

import React from 'react'
import { Button } from '@/components/ui/button'
import { BlueprintFrame, Tag } from '@/components/ui/blueprint'
import {
  inspectionResult,
  inspectionWhen,
  shortDate,
  type WorkspaceActivity,
  type WorkspaceAssignment,
  type WorkspaceComment,
  type WorkspaceInspection,
} from '@/lib/permit-workspace'

export function ReviewTab({
  comments,
  latest,
  canResolve,
  busyComment,
  commentsOverride,
  onResolve,
}: {
  comments: WorkspaceComment[]
  latest: WorkspaceAssignment | null
  canResolve: boolean
  busyComment: string | null
  commentsOverride: { reason: string; byName: string } | null
  onResolve: (c: WorkspaceComment) => void
}) {
  const open = comments.filter((c) => !c.isResolved)
  const resolved = comments.filter((c) => c.isResolved)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-heading text-[25px] font-semibold text-ink">Open comments · {open.length}</h2>
        <span className="text-[13px] text-muted">
          {latest
            ? `Reviewer: ${latest.reviewer.name} · assigned ${shortDate(latest.assignedAt)}`
            : 'Not sent to review yet'}
        </span>
      </div>
      <BlueprintFrame>
        {open.length === 0 ? (
          <div className="px-[22px] py-[18px] text-[15px] text-muted">No open comments.</div>
        ) : (
          <ul>
            {open.map((c) => (
              <li
                key={c.id}
                className="flex flex-col gap-3 border-b border-border px-4 py-4 last:border-b-0 min-[900px]:grid min-[900px]:grid-cols-[minmax(0,1fr)_auto] min-[900px]:items-start min-[900px]:gap-4 min-[900px]:px-[22px]"
              >
                <div className="flex flex-col gap-1">
                  <span className="whitespace-pre-wrap text-[15px] text-ink">{c.body}</span>
                  <span className="text-[13px] text-muted">
                    {c.authorName} · {shortDate(c.createdAt)} · on {c.onItem ?? 'Package'}
                  </span>
                </div>
                {canResolve && (
                  <Button
                    variant="outline"
                    className="self-start max-[899px]:min-h-11"
                    disabled={busyComment === c.id}
                    onClick={() => onResolve(c)}
                  >
                    {busyComment === c.id ? 'Resolving…' : 'Resolve'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </BlueprintFrame>
      {commentsOverride && (
        <span className="text-[13px] italic text-muted">
          Open comments overridden by {commentsOverride.byName}: “{commentsOverride.reason}”
        </span>
      )}
      {resolved.length > 0 && (
        <>
          <h3 className="font-heading text-[16px] font-semibold text-muted">Resolved · {resolved.length}</h3>
          <ul className="flex flex-col">
            {resolved.map((c) => (
              <li key={c.id} className="flex gap-3 border-b border-border px-1 py-2.5 text-[14px] text-muted">
                <span className="flex-1 line-through">{c.body}</span>
                <span>{c.authorName}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

export function InspectionsTab({
  inspections,
  canSeed,
  canLog,
  seeding,
  onSeed,
  onLog,
}: {
  inspections: WorkspaceInspection[]
  canSeed: boolean
  canLog: boolean
  seeding: boolean
  onSeed: () => void
  onLog: (inspection: WorkspaceInspection) => void
}) {
  const passed = inspections.filter((i) => i.result === 'PASS').length
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-heading text-[25px] font-semibold text-ink">Inspections</h2>
        {inspections.length > 0 && (
          <span className="text-[14px] text-muted">
            {passed} of {inspections.length} passed
          </span>
        )}
      </div>
      {inspections.length === 0 ? (
        <BlueprintFrame className="flex flex-col items-start gap-3 px-[22px] py-[18px]">
          <p className="text-[15px] text-muted">
            No inspections yet. They come from the jurisdiction’s required inspection list.
          </p>
          {canSeed && (
            <Button variant="outline" onClick={onSeed} disabled={seeding}>
              {seeding ? 'Adding…' : 'Add required inspections'}
            </Button>
          )}
        </BlueprintFrame>
      ) : (
        <BlueprintFrame>
          <ul>
            {inspections.map((n) => {
              const result = inspectionResult(n)
              return (
                <li
                  key={n.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 border-b border-border px-4 py-3.5 last:border-b-0 min-[900px]:px-[22px]"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="text-[15px] font-semibold text-ink">{n.type}</span>
                    <span className="text-[13px] text-muted">{inspectionWhen(n)}</span>
                    {n.notes && <span className="whitespace-pre-wrap text-[14px] text-ink">{n.notes}</span>}
                    {n.photoCount > 0 && (
                      <span className="text-[13px] text-steel-700">
                        {n.photoCount} photo{n.photoCount === 1 ? '' : 's'} · in Documents
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <Tag tone={result.tone}>{result.label}</Tag>
                    {canLog && n.result !== 'PASS' && (
                      <button
                        type="button"
                        onClick={() => onLog(n)}
                        className="px-1 font-heading text-[13px] font-semibold text-accent hover:bg-steel-100 max-[899px]:min-h-11"
                      >
                        {n.result === 'FAIL' || n.result === 'PARTIAL' ? 'Log reinspection' : 'Log result'}
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </BlueprintFrame>
      )}
    </div>
  )
}

export function ActivityTab({ activity, total }: { activity: WorkspaceActivity[]; total: number }) {
  return (
    <div className="flex flex-col gap-3">
      <BlueprintFrame>
        {activity.length === 0 ? (
          <div className="px-[22px] py-[18px] text-[15px] text-muted">No activity yet.</div>
        ) : (
          <ul>
            {activity.map((a) => (
              <li
                key={a.id}
                className="flex flex-col gap-0.5 border-b border-border px-4 py-3 text-[14px] last:border-b-0 min-[900px]:grid min-[900px]:grid-cols-[120px_minmax(0,1fr)] min-[900px]:gap-4 min-[900px]:px-[22px]"
              >
                <span suppressHydrationWarning className="text-[12px] text-muted min-[900px]:text-[14px]">
                  {new Date(a.createdAt).toLocaleString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </span>
                <span className="text-ink">
                  <b className="font-semibold">{a.actorName}</b> {a.description}
                </span>
              </li>
            ))}
          </ul>
        )}
      </BlueprintFrame>
      {total > activity.length && (
        <span className="text-[13px] text-muted">
          Showing the latest {activity.length} of {total} entries.
        </span>
      )}
    </div>
  )
}
