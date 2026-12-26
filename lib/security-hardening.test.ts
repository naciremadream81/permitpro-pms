/**
 * Input validation, role checks and upload content checks from the security review.
 * Run: npx tsx --test lib/security-hardening.test.ts
 */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { fileContentMatchesExtension, readUploadForm, uploadTooLargeResponse } from './api-security'
import { isAdminRole } from './permissions'
import {
  userSchema,
  userUpdateSchema,
  permitTypeCreateSchema,
  permitTypeUpdateSchema,
  requirementSnapshotSchema,
} from './validations'

const bytes = (...b: number[]) => Buffer.from(b)

describe('fileContentMatchesExtension', () => {
  it('accepts files whose leading bytes match their extension', () => {
    assert.ok(fileContentMatchesExtension(Buffer.from('%PDF-1.7\n'), 'plan.pdf'))
    assert.ok(fileContentMatchesExtension(Buffer.from('\r\n%PDF-1.4'), 'scan.PDF'))
    assert.ok(fileContentMatchesExtension(bytes(0xff, 0xd8, 0xff, 0xe0), 'site.jpg'))
    assert.ok(fileContentMatchesExtension(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), 'a.png'))
    assert.ok(fileContentMatchesExtension(Buffer.from('GIF89a...'), 'a.gif'))
    assert.ok(fileContentMatchesExtension(bytes(0x50, 0x4b, 0x03, 0x04, 0x14), 'spec.docx'))
    assert.ok(fileContentMatchesExtension(bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1), 'old.xls'))
    assert.ok(fileContentMatchesExtension(Buffer.from('notes\n'), 'notes.txt'))
  })

  it('refuses renamed or mismatched files', () => {
    assert.equal(fileContentMatchesExtension(Buffer.from('<html><script>'), 'evil.pdf'), false)
    assert.equal(fileContentMatchesExtension(Buffer.from('%PDF-1.7'), 'fake.png'), false)
    assert.equal(fileContentMatchesExtension(bytes(0x4d, 0x5a, 0x90, 0x00), 'tool.docx'), false)
    assert.equal(fileContentMatchesExtension(bytes(0x41, 0x00, 0x42), 'binary.txt'), false)
    assert.equal(fileContentMatchesExtension(Buffer.alloc(0), 'empty.pdf'), false)
    assert.equal(fileContentMatchesExtension(Buffer.from('%PDF-'), 'script.exe'), false)
  })

  it('only finds a PDF header within the first 1 KB', () => {
    const late = Buffer.concat([Buffer.alloc(1100, 0x20), Buffer.from('%PDF-1.4')])
    assert.equal(fileContentMatchesExtension(late, 'late.pdf'), false)
  })
})

describe('readUploadForm', () => {
  it('returns null for a cut-off multipart body, answered with 413', async () => {
    const req = new Request('http://localhost/upload', {
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=x' },
      body: '--x\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\n\r\n%PDF-1.4',
    })
    assert.equal(await readUploadForm(req), null)
    assert.equal(uploadTooLargeResponse().status, 413)
  })

  it('parses a complete body', async () => {
    const body = new FormData()
    body.set('file', new File(['%PDF-1.4'], 'a.pdf'))
    const form = await readUploadForm(new Request('http://localhost/upload', { method: 'POST', body }))
    assert.ok(form?.get('file') instanceof File)
  })
})

describe('isAdminRole', () => {
  it('is true only for admin and never throws', () => {
    assert.equal(isAdminRole('admin'), true)
    for (const role of ['coordinator', 'reviewer', 'user', 'Admin', 'superuser', '', null, undefined]) {
      assert.equal(isAdminRole(role), false, String(role))
    }
  })
})

describe('password rules', () => {
  const base = { email: 'a@b.co', name: 'A' }

  it('requires 12 characters for new and changed passwords', () => {
    assert.equal(userSchema.safeParse({ ...base, password: 'short-pass1' }).success, false)
    assert.equal(userSchema.safeParse({ ...base, password: 'twelve-chars' }).success, true)
    assert.equal(userUpdateSchema.safeParse({ password: 'admin123' }).success, false)
    assert.equal(userUpdateSchema.safeParse({}).success, true)
  })

  it('refuses passwords bcrypt would silently truncate', () => {
    assert.equal(userSchema.safeParse({ ...base, password: 'x'.repeat(72) }).success, true)
    assert.equal(userSchema.safeParse({ ...base, password: 'x'.repeat(73) }).success, false)
    // 25 three-byte characters = 75 bytes
    assert.equal(userSchema.safeParse({ ...base, password: '€'.repeat(25) }).success, false)
  })
})

describe('permit type schemas', () => {
  it('slugifies the code and trims fields', () => {
    const parsed = permitTypeCreateSchema.parse({ code: ' Pool Fence! ', label: ' Pool fence ' })
    assert.equal(parsed.code, 'Pool_Fence')
    assert.equal(parsed.label, 'Pool fence')
  })

  it('refuses missing, empty or non-string fields', () => {
    assert.equal(permitTypeCreateSchema.safeParse({ code: 'x' }).success, false)
    assert.equal(permitTypeCreateSchema.safeParse({ code: '!!!', label: 'X' }).success, false)
    assert.equal(permitTypeCreateSchema.safeParse({ code: { $gt: '' }, label: 'X' }).success, false)
  })

  it('updates only the editable fields', () => {
    assert.equal(permitTypeUpdateSchema.safeParse({ isActive: false }).success, true)
    assert.equal(permitTypeUpdateSchema.safeParse({ isActive: 'no' }).success, false)
    assert.equal(permitTypeUpdateSchema.safeParse({ isBuiltIn: false }).success, false)
    assert.equal(permitTypeUpdateSchema.safeParse({ code: 'Building' }).success, false)
  })
})

describe('requirement snapshot schema', () => {
  const snapshot = {
    documentName: 'Site plan',
    documentCategory: 'Plans',
    permitTypes: '*',
    isRequired: true,
    isMandatoryForSubmission: false,
    description: null,
    helpText: null,
    order: 2,
    isActive: true,
  }

  it('keeps only editable fields', () => {
    const parsed = requirementSnapshotSchema.parse({
      ...snapshot, id: 'other', jurisdictionId: 'j2', createdAt: '2020-01-01',
    })
    assert.deepEqual(Object.keys(parsed).sort(), Object.keys(snapshot).sort())
  })

  it('accepts an older snapshot missing later fields', () => {
    const { isMandatoryForSubmission: _omit, ...older } = snapshot
    void _omit
    const parsed = requirementSnapshotSchema.parse(older)
    assert.equal('isMandatoryForSubmission' in parsed, false)
  })

  it('refuses a snapshot with the wrong types', () => {
    assert.equal(requirementSnapshotSchema.safeParse({ ...snapshot, documentCategory: 'Bogus' }).success, false)
    assert.equal(requirementSnapshotSchema.safeParse({ ...snapshot, order: '2' }).success, false)
  })
})
