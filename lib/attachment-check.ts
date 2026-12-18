import type { WorkspaceChecklistItem, WorkspaceDocument } from './permit-workspace'

export function acceptsFile(item: WorkspaceChecklistItem) {
  return item.status !== 'WAIVED' && item.status !== 'NOT_APPLICABLE'
}

// Suggest only a unique name match. Never infer approval or replace a file.
export function suggestItem(file: string, items: WorkspaceChecklistItem[]) {
  const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const name = ' ' + words(file.replace(/\.[^.]+$/, '')) + ' '
  const matches = items.filter(item => !item.document && acceptsFile(item) &&
    name.includes(' ' + words(item.requirement.documentName) + ' '))
  return matches.length === 1 ? matches[0] : undefined
}

export function checkAttachments(items: WorkspaceChecklistItem[], documents: WorkspaceDocument[]) {
  const byId = new Map(documents.map(d => [d.id, d]))
  const rows = items.map(item => {
    const doc = item.document && byId.get(item.document.id)
    const required = item.requirement.isRequired || item.requirement.isMandatoryForSubmission
    const issue = !acceptsFile(item) ? 'Exempt'
      : !doc ? 'Missing'
      : doc.status === 'Rejected' ? 'Rejected'
      : doc.category !== item.requirement.documentCategory ? 'Wrong category'
      : !doc.fileSize ? 'Empty file'
      : doc.isVerified && doc.status === 'Verified' && item.status === 'VERIFIED' ? 'Verified'
      : 'Awaiting review'
    return { item, doc, required, issue, attached: issue === 'Verified' || issue === 'Awaiting review' }
  })
  const required = rows.filter(r => r.required && r.issue !== 'Exempt')
  return {
    rows,
    required: required.length,
    missing: required.filter(r => !r.attached).length,
    unlinked: documents.filter(d => !d.linkedItem && d.category !== 'Inspection'),
  }
}
