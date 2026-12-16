'use client'

/**
 * Jurisdiction settings — list rail on the left (flags "No reviewer" /
 * "List stale"), the selected jurisdiction on the right: default + backup
 * reviewer, required inspections (add / remove / reorder, new types go in
 * before Final), source link and "Mark verified today".
 */

import React, { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { BlueprintFrame, Tag } from '@/components/ui/blueprint'
import { cn } from '@/lib/utils'
import type { JurisdictionSettingsRow, ReviewerOption } from '@/lib/jurisdiction-settings'

const STALE_DAYS = 60
const DAY_MS = 24 * 60 * 60 * 1000

function warnLabel(j: JurisdictionSettingsRow): string | null {
  if (j.flags.noReviewer) return 'No reviewer'
  if (j.flags.listStale) return 'List stale'
  return null
}

export function JurisdictionSettingsClient({
  jurisdictions,
  reviewers,
  activeByJurisdiction,
  now,
}: {
  jurisdictions: JurisdictionSettingsRow[]
  reviewers: ReviewerOption[]
  activeByJurisdiction: Record<string, number>
  now: string
}) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [selectedId, setSelectedId] = useState(jurisdictions[0]?.id ?? '')
  const [filter, setFilter] = useState('')
  const [draftTypes, setDraftTypes] = useState<Record<string, string[] | undefined>>({})
  const [newType, setNewType] = useState('')
  const [sourceDraft, setSourceDraft] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return q
      ? jurisdictions.filter((j) => j.name.toLowerCase().includes(q) || j.countyCode.toLowerCase().includes(q))
      : jurisdictions
  }, [filter, jurisdictions])
  const cur = jurisdictions.find((j) => j.id === selectedId) ?? null
  const types = cur ? draftTypes[cur.id] ?? cur.inspectionTypes.map((t) => t.name) : []
  const typesDirty = cur ? JSON.stringify(types) !== JSON.stringify(cur.inspectionTypes.map((t) => t.name)) : false
  const reviewerName = (id: string | null) => reviewers.find((r) => r.id === id)?.name ?? null
  const defaultReviewer = reviewers.find((r) => r.id === cur?.defaultReviewerId) ?? null

  const send = async (key: string, url: string, method: string, body: unknown, ok: string) => {
    setBusy(key)
    setMessage(null)
    try {
      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        setMessage({ tone: 'error', text: j.error ?? 'Save failed' })
        return false
      }
      setMessage({ tone: 'ok', text: ok })
      startTransition(() => router.refresh())
      return true
    } catch {
      setMessage({ tone: 'error', text: 'Save failed' })
      return false
    } finally {
      setBusy(null)
    }
  }

  const saveSettings = (patch: Record<string, unknown>, ok = 'Saved') =>
    cur && send('settings', `/api/jurisdictions/${cur.id}/settings`, 'PATCH', patch, ok)

  const setTypes = (next: string[]) => cur && setDraftTypes((d) => ({ ...d, [cur.id]: next }))
  const move = (index: number, delta: number) => {
    const next = [...types]
    const [item] = next.splice(index, 1)
    next.splice(index + delta, 0, item)
    setTypes(next)
  }
  const addType = () => {
    const name = newType.trim()
    if (!name || types.some((t) => t.toLowerCase() === name.toLowerCase())) return
    const finalIndex = types.findIndex((t) => /^final\b/i.test(t))
    const next = [...types]
    next.splice(finalIndex >= 0 ? finalIndex : next.length, 0, name)
    setTypes(next)
    setNewType('')
  }

  const verifiedLine = () => {
    if (!cur?.inspectionListVerifiedAt) return { text: 'Never verified against the published list.', stale: true }
    const days = Math.floor((new Date(now).getTime() - new Date(cur.inspectionListVerifiedAt).getTime()) / DAY_MS)
    const date = new Date(cur.inspectionListVerifiedAt).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    })
    return days > STALE_DAYS
      ? { text: `Last verified ${date} · ${days} days ago. List stale.`, stale: true }
      : { text: `Last verified ${date} · ${days} day${days === 1 ? '' : 's'} ago.`, stale: false }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-[22px] pb-12">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-[32px] text-ink min-[900px]:text-[40px]">Jurisdictions</h1>
        <p className="max-w-[80ch] text-[14px] text-muted">
          Who reviews each jurisdiction’s permits and which inspections they need. Inspection lists are copied from
          the county BOCC website or the city building department.
        </p>
      </div>

      {message && (
        <div
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'border px-4 py-2.5 text-[14px]',
            message.tone === 'error' ? 'border-destructive font-semibold text-destructive' : 'border-border text-ink'
          )}
        >
          {message.text}
        </div>
      )}

      {jurisdictions.length === 0 ? (
        <p className="text-[15px] text-muted">No active jurisdictions. Add one under Admin → Jurisdictions.</p>
      ) : (
        <div className="grid items-start gap-8 min-[900px]:grid-cols-[340px_minmax(0,1fr)]">
          <div className="flex flex-col gap-3">
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter jurisdictions"
              aria-label="Filter jurisdictions"
              className="pp-input"
            />
            <BlueprintFrame className="max-h-[70vh] overflow-y-auto">
              <ul>
                {visible.map((j) => {
                  const warn = warnLabel(j)
                  return (
                    <li key={j.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(j.id)
                          setNewType('')
                          setMessage(null)
                        }}
                        aria-current={j.id === selectedId ? 'true' : undefined}
                        className={cn(
                          'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 border-b border-border px-4 py-3 text-left',
                          j.id === selectedId ? 'bg-steel-100' : 'hover:bg-surface-inset'
                        )}
                      >
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-[15px] font-semibold text-ink">{j.name}</span>
                          <span className="text-[13px] text-muted">
                            {reviewerName(j.defaultReviewerId) ?? 'No default reviewer'} · {j.inspectionTypes.length}{' '}
                            inspections
                          </span>
                        </span>
                        {warn && <Tag tone="solid">{warn}</Tag>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </BlueprintFrame>
          </div>

          {cur && (
            <div className="flex min-w-0 flex-col gap-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h2 className="text-[30px] text-ink">{cur.name}</h2>
                  <span className="text-[14px] text-muted">
                    {cur.kind === 'CITY' ? 'City building department' : 'County BOCC (unincorporated)'} ·{' '}
                    {activeByJurisdiction[cur.id] ?? 0} active permits
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-[12px] text-muted" htmlFor="kind">
                    Kind
                  </label>
                  <select
                    id="kind"
                    value={cur.kind}
                    onChange={(e) => saveSettings({ kind: e.target.value })}
                    className="border border-border bg-transparent px-2 py-1 text-[13px] text-ink"
                  >
                    <option value="COUNTY">County</option>
                    <option value="CITY">City</option>
                  </select>
                </div>
              </div>

              <BlueprintFrame as="section" aria-labelledby="reviewer-h" className="flex flex-col gap-3.5 px-[26px] py-[22px]">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 id="reviewer-h" className="text-[20px] text-ink">
                    Default reviewer
                  </h3>
                  <span className="text-[13px] text-muted">Used by Send to review</span>
                </div>
                <div className="grid gap-5 min-[700px]:grid-cols-2">
                  <label className="flex flex-col gap-1 text-[12px] text-muted">
                    Reviewer
                    <select
                      value={cur.defaultReviewerId ?? ''}
                      disabled={busy === 'settings'}
                      onChange={(e) =>
                        saveSettings(
                          {
                            defaultReviewerId: e.target.value || null,
                            ...(e.target.value && e.target.value === cur.backupReviewerId ? { backupReviewerId: null } : {}),
                          },
                          'Default reviewer saved'
                        )
                      }
                      className="pp-input"
                    >
                      <option value="">None, admin picks each time</option>
                      {reviewers.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} · {r.queueCount} in queue{r.isOut ? ' · out' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[12px] text-muted">
                    Backup when out
                    <select
                      value={cur.backupReviewerId ?? ''}
                      disabled={busy === 'settings' || !cur.defaultReviewerId}
                      onChange={(e) => saveSettings({ backupReviewerId: e.target.value || null }, 'Backup reviewer saved')}
                      className="pp-input"
                    >
                      <option value="">None</option>
                      {reviewers
                        .filter((r) => r.id !== cur.defaultReviewerId)
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} · {r.queueCount} in queue{r.isOut ? ' · out' : ''}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
                {defaultReviewer && (
                  <label className="flex items-center gap-2 text-[14px] text-ink">
                    <input
                      type="checkbox"
                      checked={defaultReviewer.isOut}
                      disabled={busy === 'out'}
                      onChange={(e) =>
                        send(
                          'out',
                          `/api/users/${defaultReviewer.id}`,
                          'PATCH',
                          { isOut: e.target.checked },
                          e.target.checked ? `${defaultReviewer.name} marked out` : `${defaultReviewer.name} is back`
                        )
                      }
                    />
                    {defaultReviewer.name} is out (applies to every jurisdiction they cover)
                  </label>
                )}
                <span className={cn('text-[14px]', cur.defaultReviewerId ? 'text-muted' : 'text-urgent')}>
                  {!cur.defaultReviewerId
                    ? 'No default reviewer: coordinators can’t send to review until an admin assigns one on the permit.'
                    : defaultReviewer?.isOut
                      ? cur.backupReviewerId
                        ? `${defaultReviewer.name} is out, so Send to review assigns ${reviewerName(cur.backupReviewerId)}.`
                        : `${defaultReviewer.name} is out and there’s no backup: an admin picks a reviewer on each permit.`
                      : `Send to review assigns ${defaultReviewer?.name}.`}
                </span>
              </BlueprintFrame>

              <BlueprintFrame as="section" aria-labelledby="insp-h" className="flex flex-col gap-3.5 px-[26px] py-[22px]">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h3 id="insp-h" className="text-[20px] text-ink">
                    Required inspections · {types.length}
                  </h3>
                  {cur.checklistSourceUrl && (
                    <a
                      href={cur.checklistSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[14px] text-steel-700 hover:text-steel-800"
                    >
                      Published list ↗
                    </a>
                  )}
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex min-w-[260px] flex-1 flex-col gap-1 text-[12px] text-muted">
                    Source page (county BOCC or city building department)
                    <input
                      type="url"
                      value={sourceDraft[cur.id] ?? cur.checklistSourceUrl ?? ''}
                      onChange={(e) => setSourceDraft((d) => ({ ...d, [cur.id]: e.target.value }))}
                      placeholder="https://"
                      className="pp-input"
                    />
                  </label>
                  <Button
                    variant="outline"
                    disabled={busy === 'settings' || (sourceDraft[cur.id] ?? cur.checklistSourceUrl ?? '') === (cur.checklistSourceUrl ?? '')}
                    onClick={() =>
                      saveSettings({ checklistSourceUrl: (sourceDraft[cur.id] ?? '').trim() || null }, 'Source saved')
                    }
                  >
                    Save source
                  </Button>
                </div>
                {(() => {
                  const v = verifiedLine()
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-3 border border-border px-3.5 py-2.5">
                      <span className={cn('text-[14px]', v.stale ? 'text-urgent' : 'text-ink')}>{v.text}</span>
                      <Button
                        variant="outline"
                        disabled={busy === 'settings' || types.length === 0}
                        onClick={() => saveSettings({ markInspectionListVerified: true }, 'Marked verified today')}
                      >
                        Mark verified today
                      </Button>
                    </div>
                  )
                })()}
                <ol className="flex flex-col">
                  {types.map((t, i) => (
                    <li
                      key={`${t}-${i}`}
                      className="grid grid-cols-[32px_minmax(0,1fr)_auto_auto_auto] items-center gap-2.5 border-t border-border py-2"
                    >
                      <span className="text-[13px] text-muted">{i + 1}</span>
                      <span className="text-[15px] text-ink">{t}</span>
                      <Button variant="ghost" size="sm" aria-label={`Move ${t} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                        ↑
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Move ${t} down`}
                        disabled={i === types.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        ↓
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setTypes(types.filter((_, k) => k !== i))}>
                        Remove
                      </Button>
                    </li>
                  ))}
                  <li className="flex gap-2 border-t border-border pt-2.5">
                    <input
                      value={newType}
                      onChange={(e) => setNewType(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          addType()
                        }
                      }}
                      placeholder="Inspection name as the jurisdiction lists it"
                      aria-label="New inspection type"
                      className="pp-input flex-1"
                    />
                    <Button variant="outline" onClick={addType} disabled={!newType.trim()}>
                      Add
                    </Button>
                  </li>
                </ol>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[13px] text-muted">
                    Edits apply only to permits issued after you save. Saving marks the list verified today.
                  </span>
                  <div className="flex gap-2">
                    {typesDirty && (
                      <Button variant="outline" onClick={() => setDraftTypes((d) => ({ ...d, [cur.id]: undefined }))}>
                        Discard
                      </Button>
                    )}
                    <Button
                      disabled={!typesDirty || busy === 'types'}
                      onClick={async () => {
                        const ok = await send(
                          'types',
                          `/api/jurisdictions/${cur.id}/inspection-types`,
                          'PUT',
                          { types: types.map((name) => ({ name })) },
                          'Inspection list saved'
                        )
                        if (ok) setDraftTypes((d) => ({ ...d, [cur.id]: undefined }))
                      }}
                    >
                      {busy === 'types' ? 'Saving…' : 'Save list'}
                    </Button>
                  </div>
                </div>
              </BlueprintFrame>

              <BlueprintFrame as="section" aria-labelledby="timing-h" className="flex flex-col gap-3.5 px-[26px] py-[22px]">
                <h3 id="timing-h" className="text-[20px] text-ink">
                  Timing
                </h3>
                <TimingFields cur={cur} busy={busy === 'settings'} onSave={(patch) => saveSettings(patch, 'Timing saved')} />
              </BlueprintFrame>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function TimingFields({
  cur,
  busy,
  onSave,
}: {
  cur: JurisdictionSettingsRow
  busy: boolean
  onSave: (patch: Record<string, number>) => void
}) {
  const [values, setValues] = useState({
    mhTargetDays: cur.mhTargetDays,
    modularTargetDays: cur.modularTargetDays,
    permitLifeDays: cur.permitLifeDays,
  })
  const [forId, setForId] = useState(cur.id)
  if (forId !== cur.id) {
    setForId(cur.id)
    setValues({ mhTargetDays: cur.mhTargetDays, modularTargetDays: cur.modularTargetDays, permitLifeDays: cur.permitLifeDays })
  }
  const dirty =
    values.mhTargetDays !== cur.mhTargetDays ||
    values.modularTargetDays !== cur.modularTargetDays ||
    values.permitLifeDays !== cur.permitLifeDays
  const field = (key: keyof typeof values, label: string) => (
    <label className="flex flex-col gap-1 text-[12px] text-muted">
      {label}
      <input
        type="number"
        min={1}
        value={values[key]}
        onChange={(e) => setValues((v) => ({ ...v, [key]: Number(e.target.value) }))}
        className="pp-input"
      />
    </label>
  )
  return (
    <>
      <div className="grid gap-4 min-[700px]:grid-cols-3">
        {field('mhTargetDays', 'Review target, mobile home (days)')}
        {field('modularTargetDays', 'Review target, modular (days)')}
        {field('permitLifeDays', 'Permit life after issue / last pass (days)')}
      </div>
      <div>
        <Button variant="outline" disabled={!dirty || busy} onClick={() => onSave(values)}>
          Save timing
        </Button>
      </div>
    </>
  )
}
