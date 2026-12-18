'use client'

/**
 * Overview tab — facts grid with today's inline editing (one field at a
 * time, ghost Edit, Save/Cancel). Status goes through the gated status route
 * so issue/billing automation still runs; other fields PATCH the package.
 */

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { BlueprintFrame } from '@/components/ui/blueprint'
import { formatPermitType, formatStatus } from '@/lib/utils'
import { longDate, type WorkspaceData } from '@/lib/permit-workspace'

type Field =
  | 'permitType'
  | 'permitNumber'
  | 'status'
  | 'billingStatus'
  | 'targetIssueDate'
  | 'jurisdictionId'
  | 'jurisdictionNotes'
  | 'billingNotes'

const PERMIT_TYPES = ['Building', 'Electrical', 'Plumbing', 'Mechanical', 'Roofing', 'HVAC', 'Structural', 'MobileHome', 'Other']
const STATUSES = ['New', 'Submitted', 'InReview', 'RevisionsNeeded', 'Approved', 'Issued', 'Inspections', 'FinaledClosed', 'Canceled']
const BILLING = ['NotSent', 'SentToBilling', 'Billed', 'Paid']

function toDateInput(isoValue: string | null): string {
  if (!isoValue) return ''
  return isoValue.slice(0, 10)
}

export function OverviewTab({
  data,
  canEdit,
  onSave,
}: {
  data: WorkspaceData
  canEdit: boolean
  onSave: (field: Field, value: string) => Promise<string | null>
}) {
  const { permit } = data
  const [editing, setEditing] = useState<Field | null>(null)
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [jurisdictions, setJurisdictions] = useState<Array<{ id: string; name: string; countyCode: string }>>([])

  useEffect(() => {
    if (editing !== 'jurisdictionId' || jurisdictions.length) return
    fetch('/api/jurisdictions?state=FL&isActive=true', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((d) => setJurisdictions(d.data ?? []))
      .catch(() => {})
  }, [editing, jurisdictions.length])

  const start = (field: Field, current: string | null) => {
    setEditing(field)
    setError(null)
    setValue(field === 'targetIssueDate' ? toDateInput(current) : current ?? '')
  }
  const save = async () => {
    if (!editing) return
    setSaving(true)
    const failure = await onSave(editing, value)
    setSaving(false)
    if (failure) setError(failure)
    else setEditing(null)
  }

  const editor = (field: Field, input: React.ReactNode) => (
    <div className="mt-1 flex flex-col gap-2">
      {input}
      <div className="flex gap-2">
        <Button size="sm" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setEditing(null)}>
          Cancel
        </Button>
      </div>
      {error && editing === field && (
        <p role="alert" className="text-[13px] font-semibold text-destructive">
          {error}
        </p>
      )}
    </div>
  )

  const select = (options: string[], label: (v: string) => string) => (
    <select value={value} onChange={(e) => setValue(e.target.value)} className="pp-input" autoFocus>
      {options.map((o) => (
        <option key={o} value={o}>
          {label(o)}
        </option>
      ))}
    </select>
  )

  const fact = (
    label: string,
    field: Field | null,
    display: React.ReactNode,
    current: string | null,
    input?: () => React.ReactNode,
    wide = false
  ) => (
    <div className={wide ? 'col-span-full flex flex-col gap-1' : 'flex flex-col gap-0.5'}>
      <span className="text-[12px] text-muted">{label}</span>
      {field && editing === field && input ? (
        editor(field, input())
      ) : (
        <div className="flex items-start gap-2">
          <span className={wide ? 'max-w-[68ch] flex-1 text-[15px] text-ink' : 'text-[15px] font-semibold text-ink'}>
            {display}
          </span>
          {field && canEdit && (
            <button
              type="button"
              onClick={() => start(field, current)}
              className="px-1 font-heading text-[13px] font-semibold text-accent hover:bg-steel-100"
              aria-label={`Edit ${label}`}
            >
              Edit
            </button>
          )}
        </div>
      )}
    </div>
  )

  const muted = (text: string) => <span className="font-normal text-muted">{text}</span>

  return (
    <BlueprintFrame className="flex flex-col gap-5 p-4 min-[900px]:p-[20px]">
      <div className="grid gap-x-7 gap-y-[18px] [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        {fact(
          'Customer',
          null,
          <Link href={`/customers/${permit.customer.id}`} className="text-steel-700 hover:text-steel-800">
            {permit.customer.name}
          </Link>,
          null
        )}
        {fact(
          'Contractor',
          null,
          <Link href={`/contractors/${permit.contractor.id}`} className="text-steel-700 hover:text-steel-800">
            {permit.contractor.companyName}
          </Link>,
          null
        )}
        {fact('Permit type', 'permitType', formatPermitType(permit.permitType), permit.permitType, () =>
          select(PERMIT_TYPES, formatPermitType)
        )}
        {fact(
          'Permit number',
          'permitNumber',
          permit.permitNumber || muted('Not assigned'),
          permit.permitNumber,
          () => (
            <input type="text" value={value} onChange={(e) => setValue(e.target.value)} className="pp-input" autoFocus />
          )
        )}
        {fact(
          'County / jurisdiction',
          'jurisdictionId',
          permit.jurisdiction
            ? `${permit.jurisdiction.name} (${permit.jurisdiction.countyCode})`
            : permit.county || muted('Not set'),
          permit.jurisdictionId,
          () => (
            <select value={value} onChange={(e) => setValue(e.target.value)} className="pp-input" autoFocus>
              <option value="">Select a county…</option>
              {jurisdictions.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name} ({j.countyCode})
                </option>
              ))}
            </select>
          )
        )}
        {fact('Status', 'status', formatStatus(permit.status), permit.status, () => select(STATUSES, formatStatus))}
        {fact('Opened', null, longDate(permit.openedDate), null)}
        {fact(
          'Target issue date',
          'targetIssueDate',
          permit.targetIssueDate ? longDate(permit.targetIssueDate) : muted('Not set'),
          permit.targetIssueDate,
          () => <input type="date" value={value} onChange={(e) => setValue(e.target.value)} className="pp-input" autoFocus />
        )}
        {fact('Billing', 'billingStatus', formatStatus(permit.billingStatus), permit.billingStatus, () =>
          select(BILLING, formatStatus)
        )}
        {permit.issuedAt && fact('Issued', null, longDate(permit.issuedAt), null)}
      </div>
      {fact(
        'Jurisdiction notes',
        'jurisdictionNotes',
        permit.jurisdictionNotes || muted('No notes'),
        permit.jurisdictionNotes,
        () => <textarea value={value} onChange={(e) => setValue(e.target.value)} rows={3} className="pp-input" autoFocus />,
        true
      )}
      {fact(
        'Billing notes',
        'billingNotes',
        permit.billingNotes || muted('No notes'),
        permit.billingNotes,
        () => <textarea value={value} onChange={(e) => setValue(e.target.value)} rows={2} className="pp-input" autoFocus />,
        true
      )}
    </BlueprintFrame>
  )
}

export type OverviewField = Field
