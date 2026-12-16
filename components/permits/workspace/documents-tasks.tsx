'use client'

/** Documents and Tasks tabs of the permit workspace. */

import React, { useState } from 'react'
import { Button } from '@/components/ui/button'
import { BlueprintFrame, Tag } from '@/components/ui/blueprint'
import { formatStatus } from '@/lib/utils'
import {
  formatBytes,
  shortDate,
  type WorkspaceDocument,
  type WorkspaceTask,
} from '@/lib/permit-workspace'
import { WorkspaceDialog } from './workspace-dialog'

// Must match the DocumentCategory enum in prisma/schema.prisma
const CATEGORIES = [
  'Application',
  'Plans',
  'Specifications',
  'Engineering',
  'Photos',
  'Correspondence',
  'Inspection',
  'Certificate',
  'Other',
]

export function DocumentsTab({
  documents,
  canUpload,
  downloading,
  onDownloadAll,
  onUpload,
  onSaveNotes,
}: {
  documents: WorkspaceDocument[]
  canUpload: boolean
  downloading: boolean
  onDownloadAll: () => void
  onUpload: (form: { file: File; category: string; notes: string; isRequired: boolean }) => Promise<string | null>
  onSaveNotes: (doc: WorkspaceDocument, notes: string) => Promise<string | null>
}) {
  const [uploadOpen, setUploadOpen] = useState(false)
  const [notesFor, setNotesFor] = useState<WorkspaceDocument | null>(null)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-[25px] font-semibold text-ink">Documents · {documents.length}</h2>
        <div className="flex gap-2">
          {documents.length > 0 && (
            <Button variant="outline" onClick={onDownloadAll} disabled={downloading}>
              {downloading ? 'Creating ZIP…' : 'Download all as ZIP'}
            </Button>
          )}
          {canUpload && <Button onClick={() => setUploadOpen(true)}>Upload</Button>}
        </div>
      </div>
      <BlueprintFrame className="overflow-x-auto px-3 py-1.5">
        {documents.length === 0 ? (
          <p className="px-2 py-3 text-[15px] text-muted">No documents uploaded yet.</p>
        ) : (
          <table className="w-full border-collapse text-[14px]">
            <thead>
              <tr>
                {['File', 'Checklist item', 'Added', 'Size'].map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className="border-b border-border p-[7px] text-left text-[11px] font-normal uppercase tracking-[0.08em] text-muted"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {documents.map((d) => (
                <tr key={d.id} className="hover:bg-surface-inset">
                  <td className="max-w-[320px] border-b border-border p-[7px] align-top">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="flex min-w-0 items-center gap-2">
                        <a
                          href={`/api/documents/${d.id}/download`}
                          className="truncate font-semibold text-steel-700 no-underline hover:text-steel-800"
                        >
                          {d.fileName}
                        </a>
                        {d.versionTag && <Tag tone="neutral">{d.versionTag}</Tag>}
                        {d.status !== 'Pending' && (
                          <Tag tone={d.status === 'Verified' ? 'accent' : 'solid'}>{d.status}</Tag>
                        )}
                      </span>
                      <span className="text-[12px] text-muted">
                        {d.category} · {d.uploadedByName}
                        {d.notes ? ` · ${d.notes}` : ''}
                      </span>
                      {canUpload && (
                        <button
                          type="button"
                          onClick={() => setNotesFor(d)}
                          className="self-start font-heading text-[12px] font-semibold text-accent hover:bg-steel-100"
                        >
                          {d.notes ? 'Edit notes' : 'Add notes'}
                        </button>
                      )}
                    </div>
                  </td>
                  <td className={`border-b border-border p-[7px] align-top ${d.linkedItem ? 'text-ink' : 'text-muted'}`}>
                    {d.linkedItem ?? 'Unlinked'}
                  </td>
                  <td className="whitespace-nowrap border-b border-border p-[7px] align-top text-muted">
                    {shortDate(d.uploadedAt)}
                  </td>
                  <td className="whitespace-nowrap border-b border-border p-[7px] align-top text-muted">
                    {formatBytes(d.fileSize)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </BlueprintFrame>
      {uploadOpen && <UploadDialog onClose={() => setUploadOpen(false)} onUpload={onUpload} />}
      {notesFor && (
        <NotesDialog doc={notesFor} onClose={() => setNotesFor(null)} onSave={onSaveNotes} />
      )}
    </div>
  )
}

function UploadDialog({
  onClose,
  onUpload,
}: {
  onClose: () => void
  onUpload: (form: { file: File; category: string; notes: string; isRequired: boolean }) => Promise<string | null>
}) {
  const [file, setFile] = useState<File | null>(null)
  const [category, setCategory] = useState('Application')
  const [notes, setNotes] = useState('')
  const [isRequired, setIsRequired] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!file) return
    setBusy(true)
    setError(null)
    const failure = await onUpload({ file, category, notes, isRequired })
    setBusy(false)
    if (failure) setError(failure)
    else onClose()
  }

  return (
    <WorkspaceDialog
      title="Upload document"
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} data-dialog-close>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!file || busy}>
            {busy ? 'Uploading…' : 'Upload'}
          </Button>
        </>
      }
    >
      <label className="flex flex-col gap-1 text-[12px] text-muted">
        File
        <input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="pp-input" />
      </label>
      <label className="flex flex-col gap-1 text-[12px] text-muted">
        Category
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="pp-input">
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[12px] text-muted">
        Notes / labels
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="pp-input" />
      </label>
      <label className="flex items-center gap-2 text-[14px] text-ink">
        <input type="checkbox" checked={isRequired} onChange={(e) => setIsRequired(e.target.checked)} />
        Required document
      </label>
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-destructive">
          {error}
        </p>
      )}
    </WorkspaceDialog>
  )
}

function NotesDialog({
  doc,
  onClose,
  onSave,
}: {
  doc: WorkspaceDocument
  onClose: () => void
  onSave: (doc: WorkspaceDocument, notes: string) => Promise<string | null>
}) {
  const [notes, setNotes] = useState(doc.notes ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <WorkspaceDialog
      title="Document notes"
      body={doc.fileName}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} data-dialog-close>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              const failure = await onSave(doc, notes)
              setBusy(false)
              if (failure) setError(failure)
              else onClose()
            }}
          >
            {busy ? 'Saving…' : 'Save notes'}
          </Button>
        </>
      }
    >
      <textarea
        aria-label="Notes"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={3}
        className="pp-input"
      />
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-destructive">
          {error}
        </p>
      )}
    </WorkspaceDialog>
  )
}

export function TasksTab({
  tasks,
  canEdit,
  onCreate,
  onStatus,
}: {
  tasks: WorkspaceTask[]
  canEdit: boolean
  onCreate: (task: {
    name: string
    description: string
    assignedTo: string
    dueDate: string
    priority: string
  }) => Promise<string | null>
  onStatus: (task: WorkspaceTask, status: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ name: '', description: '', assignedTo: '', dueDate: '', priority: 'medium' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const openCount = tasks.filter((t) => t.status !== 'Completed').length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-[25px] font-semibold text-ink">Tasks · {openCount} open</h2>
        {canEdit && <Button onClick={() => setOpen(true)}>Add task</Button>}
      </div>
      <BlueprintFrame>
        {tasks.length === 0 ? (
          <p className="px-[22px] py-[18px] text-[15px] text-muted">No tasks.</p>
        ) : (
          <ul>
            {tasks.map((t) => (
              <li
                key={t.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 border-b border-border px-4 py-3.5 last:border-b-0 min-[900px]:px-[22px]"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-[15px] font-semibold text-ink">{t.name}</span>
                  {t.description && <span className="text-[14px] text-muted">{t.description}</span>}
                  <span className="text-[13px] text-muted">
                    {[
                      t.assignedTo && `Assigned to ${t.assignedTo}`,
                      t.dueDate && `Due ${shortDate(t.dueDate)}`,
                      t.priority && `${t.priority} priority`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
                {canEdit ? (
                  <select
                    aria-label={`Status of ${t.name}`}
                    value={t.status}
                    onChange={(e) => onStatus(t, e.target.value)}
                    className="border border-border bg-transparent px-2 py-1 text-[13px] text-ink"
                  >
                    {['NotStarted', 'InProgress', 'Waiting', 'Completed'].map((s) => (
                      <option key={s} value={s}>
                        {formatStatus(s)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Tag tone="neutral">{formatStatus(t.status)}</Tag>
                )}
              </li>
            ))}
          </ul>
        )}
      </BlueprintFrame>
      {open && (
        <WorkspaceDialog
          title="Add task"
          onClose={() => setOpen(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setOpen(false)} data-dialog-close>
                Cancel
              </Button>
              <Button
                disabled={!form.name.trim() || busy}
                onClick={async () => {
                  setBusy(true)
                  setError(null)
                  const failure = await onCreate(form)
                  setBusy(false)
                  if (failure) setError(failure)
                  else {
                    setOpen(false)
                    setForm({ name: '', description: '', assignedTo: '', dueDate: '', priority: 'medium' })
                  }
                }}
              >
                {busy ? 'Creating…' : 'Create task'}
              </Button>
            </>
          }
        >
          <label className="flex flex-col gap-1 text-[12px] text-muted">
            Task name
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="pp-input" />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-muted">
            Description
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={2}
              className="pp-input"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[12px] text-muted">
              Assigned to
              <input
                value={form.assignedTo}
                onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}
                className="pp-input"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-muted">
              Due date
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="pp-input"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-[12px] text-muted">
            Priority
            <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="pp-input">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
          {error && (
            <p role="alert" className="text-[13px] font-semibold text-destructive">
              {error}
            </p>
          )}
        </WorkspaceDialog>
      )}
    </div>
  )
}
