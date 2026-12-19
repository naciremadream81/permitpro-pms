'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { WorkspaceData } from '@/lib/permit-workspace'
import { checkAttachments } from '@/lib/attachment-check'

type Availability = { enabled: boolean; available: Record<string, boolean | null> }
type Result = { assessment: 'likely_match' | 'uncertain' | 'likely_mismatch'; explanation: string; checks: string[] }
const labels = { likely_match: 'Likely match', uncertain: 'Uncertain', likely_mismatch: 'Possible mismatch' }

export function PermitValidator({ data, openChecklist }: { data: WorkspaceData; openChecklist: () => void }) {
  const { permit, documents, checklist, readiness } = data
  const audit = checkAttachments(checklist, documents)
  const [availability, setAvailability] = useState<Availability | null>(null)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/ai/validate?permitId=' + encodeURIComponent(permit.id), { signal: controller.signal, cache: 'no-store' })
      .then(async res => {
        if (!res.ok) throw new Error()
        const payload = await res.json()
        if (!controller.signal.aborted) setAvailability(payload)
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [permit.id, version])

  const choices = audit.rows.filter(r => r.attached && r.doc && availability?.available[r.doc.id] &&
    /\.(pdf|png|jpe?g)$/i.test(r.doc.fileName) && r.doc.fileSize <= 10 * 1024 * 1024)
  const choice = choices.find(r => r.item.id === selected)
  const available = audit.rows.filter(r => r.attached && r.required && r.doc && availability?.available[r.doc.id]).length
  const catalogIssues = readiness.blockers.filter(b =>
    b.type === 'MISSING_JURISDICTION' || b.type === 'NO_CHECKLIST_ITEMS' ||
    (b.type === 'MISSING_REQUIRED_DOCUMENT' && !b.checklistItemId))

  async function review() {
    if (!choice?.doc || !consent || busy) return
    setBusy(true)
    setError('')
    setResult(null)
    setConsent(false)
    try {
      const res = await fetch('/api/ai/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          permitId: permit.id, documentId: choice.doc.id, itemId: choice.item.id,
          permitType: permit.permitType, requirementName: choice.item.requirement.documentName, consent: true,
        }),
      })
      const body = await res.json()
      if (res.ok) setResult(body)
      else setError(body.error || 'Review unavailable.')
    } catch {
      setError('Review interrupted. No verification status was changed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-2xl font-semibold">Attachment check</h2>
          <Button variant="outline" disabled={busy} onClick={() => {
            setFailed(false)
            setAvailability(null)
            setVersion(v => v + 1)
            setSelected('')
            setConsent(false)
            setResult(null)
          }}>Recheck storage</Button>
        </div>
        <p role="status" className="my-2 text-sm">
          {failed ? 'Storage check failed. File availability is unknown.' : !availability ? 'Checking stored files…'
            : !audit.required ? 'No active required items to check.'
            : `${available} of ${audit.required} required attachments found in storage. Human verification is separate.`}
        </p>
        {catalogIssues.map(b => <p className="text-destructive" key={b.key}>{b.message}</p>)}
        <ul className="divide-y divide-border text-sm">
          {audit.rows.map(({ item, doc, issue, attached, required }) => {
            const found = doc && availability?.available[doc.id]
            const state = attached && availability && !found
              ? found === false ? 'File missing in storage' : 'Storage unconfirmed'
              : issue
            return (
              <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <div className="min-w-0 break-words">
                  <strong>{item.requirement.documentName}</strong>{!required && ' · Optional'}
                  {doc && <p className="text-muted">{doc.fileName}</p>}
                  {item.override && <p>Readiness override recorded</p>}
                </div>
                <span className={required && issue !== 'Exempt' && (!attached || (availability && !found)) ? 'text-destructive' : 'text-muted'}>
                  {state}
                </span>
              </li>
            )
          })}
        </ul>
        {audit.unlinked.length > 0 && (
          <p className="my-3 break-words text-sm">Unlinked files · {audit.unlinked.map(d => d.fileName).join(', ')}. Use Link doc on the matching checklist row.</p>
        )}
        <Button variant="outline" onClick={openChecklist}>Open checklist</Button>
      </section>
      <section className="space-y-3 rounded border border-border bg-surface p-4 text-sm">
        <h2 className="font-heading text-2xl font-semibold">AI document review</h2>
        {data.viewer.role !== 'admin' ? <p>Only an administrator can send a file for review.</p>
          : !availability?.enabled ? <p>Content review unavailable. No files sent.</p>
          : !choices.length ? <p>Link a PDF, PNG or JPEG up to 10 MB to a checklist item first.</p>
          : (
            <>
              <label className="block">Attachment to review
                <select className="pp-input mt-1 w-full" value={selected} disabled={busy} onChange={e => {
                  setSelected(e.target.value)
                  setConsent(false)
                  setResult(null)
                  setError('')
                }}>
                  <option value="">Choose one attachment</option>
                  {choices.map(r => <option key={r.item.id} value={r.item.id}>{r.item.requirement.documentName} · {r.doc?.fileName}</option>)}
                </select>
              </label>
              {choice?.doc && (
                <label className="flex items-start gap-2 break-words">
                  <input className="mt-1" type="checkbox" checked={consent} disabled={busy} onChange={e => setConsent(e.target.checked)} />
                  Send the full contents of {choice.doc.fileName}, the requirement “{choice.item.requirement.documentName}” and permit type {permit.permitType} to Google Vertex AI (Gemini) for this paid review. Global processing may occur outside the US.
                </label>
              )}
              <Button disabled={busy || !choice || !consent} onClick={review}>{busy ? 'Reviewing…' : 'Send to Gemini'}</Button>
            </>
          )}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {result && (
          <div role="status" className="space-y-2 break-words">
            <strong>{labels[result.assessment]}</strong>
            <p>{result.explanation}</p>
            <ul className="ml-5 list-disc">{result.checks.map((line, i) => <li key={i}>{line}</li>)}</ul>
          </div>
        )}
        <p className="text-xs text-muted">AI suggestions can be wrong. Review the original before verifying. This check never approves documents or changes submission readiness.</p>
      </section>
    </div>
  )
}
