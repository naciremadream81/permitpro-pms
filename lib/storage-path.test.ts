/**
 * Storage path containment regressions.
 * Run: npx tsx --test lib/storage-path.test.ts
 */

import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { LocalStorageAdapter, GcsStorageAdapter, normalizeObjectKey, resolveGcsBucket, type GcsBucketLike } from './storage'

describe('LocalStorageAdapter path containment', () => {
  let root: string
  let sibling: string
  let storage: LocalStorageAdapter

  before(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'permitpro-storage-'))
    sibling = `${root}-evil`
    await fs.mkdir(sibling, { recursive: true })
    await fs.writeFile(path.join(sibling, 'secret.txt'), 'leaked')
    await fs.mkdir(path.join(root, 'permits', 'pkg1'), { recursive: true })
    await fs.writeFile(path.join(root, 'permits', 'pkg1', 'ok.pdf'), 'safe')
    storage = new LocalStorageAdapter(root)
  })

  after(async () => {
    await fs.rm(root, { recursive: true, force: true })
    await fs.rm(sibling, { recursive: true, force: true })
  })

  it('allows reads under the storage root', async () => {
    const buf = await storage.get('permits/pkg1/ok.pdf')
    assert.equal(buf.toString(), 'safe')
    assert.equal(await storage.exists('permits/pkg1/ok.pdf'), true)
  })

  it('rejects prefix-sibling traversal via get/exists/delete', async () => {
    const escape = `../${path.basename(sibling)}/secret.txt`
    await assert.rejects(() => storage.get(escape), /outside storage root/)
    assert.equal(await storage.exists(escape), false)
    await assert.rejects(() => storage.delete(escape), /outside storage root/)
  })

  it('saves contractor files under contractors/{id}/ and reads them back', async () => {
    const key = await storage.save(Buffer.from('license'), 'license.pdf', 'ctr1', 'contractors')
    assert.match(key, /^contractors\/ctr1\/license_\d+_[0-9a-f]{8}\.pdf$/)
    assert.equal((await storage.get(key)).toString(), 'license')
  })

  it('rejects multi-segment owner ids, like the GCS backend', async () => {
    for (const id of ['a/b', 'contractors/ctr1', '..', '']) {
      await assert.rejects(() => storage.save(Buffer.from('x'), 'f.pdf', id), /Invalid permit identifier/, id)
    }
  })
})

function fakeBucket() {
  const objects = new Map<string, Buffer>()
  const saves: Array<{ key: string; options?: Record<string, unknown> }> = []
  const bucket: GcsBucketLike = {
    file: (key) => ({
      async save(data, options) { saves.push({ key, options }); objects.set(key, data) },
      async download() {
        const d = objects.get(key)
        if (!d) throw Object.assign(new Error('No such object'), { code: 404 })
        return [d] as [Buffer]
      },
      async delete() { objects.delete(key) },
      async exists() { return [objects.has(key)] as [boolean] },
    }),
  }
  return { bucket, objects, saves }
}

describe('GcsStorageAdapter', () => {
  it('round-trips files under permits/{id}/ with a content type and no-overwrite precondition', async () => {
    const { bucket, saves } = fakeBucket()
    const gcs = new GcsStorageAdapter(bucket)
    const key = await gcs.save(Buffer.from('pdf-bytes'), 'site plan.pdf', 'pkg1')
    assert.match(key, /^permits\/pkg1\/site plan_\d+_[0-9a-f]{8}\.pdf$/)
    assert.equal((await gcs.get(key)).toString(), 'pdf-bytes')
    assert.equal(await gcs.exists(key), true)
    assert.equal(saves[0].options?.contentType, 'application/pdf')
    assert.deepEqual(saves[0].options?.preconditionOpts, { ifGenerationMatch: 0 })
    await gcs.delete(key)
    assert.equal(await gcs.exists(key), false)
  })

  it('saves contractor files under contractors/{id}/ (regression: uploads were rejected)', async () => {
    const gcs = new GcsStorageAdapter(fakeBucket().bucket)
    const key = await gcs.save(Buffer.from('license'), 'license.pdf', 'ctr1', 'contractors')
    assert.match(key, /^contractors\/ctr1\/license_\d+_[0-9a-f]{8}\.pdf$/)
    assert.equal((await gcs.get(key)).toString(), 'license')
  })

  it('rejects traversal in keys and permit ids', async () => {
    const gcs = new GcsStorageAdapter(fakeBucket().bucket)
    for (const bad of ['../secret.txt', 'permits/../../x', '/etc/passwd', 'a\\b', '']) {
      await assert.rejects(() => gcs.get(bad), /outside storage root/, bad)
      assert.equal(await gcs.exists(bad), false)
    }
    for (const id of ['..', '.', 'a/b', 'a\\b', '']) {
      await assert.rejects(() => gcs.save(Buffer.from('x'), 'f.pdf', id), /Invalid permit identifier/, id)
    }
    assert.equal(normalizeObjectKey('permits/a/./b.pdf'), 'permits/a/b.pdf')
  })
})

describe('resolveGcsBucket', () => {
  it('prefers GCS_BUCKET, then FIREBASE_CONFIG.storageBucket, else local disk', () => {
    const fb = JSON.stringify({ projectId: 'p', storageBucket: 'p.firebasestorage.app' })
    assert.equal(resolveGcsBucket({ GCS_BUCKET: 'mine', FIREBASE_CONFIG: fb }), 'mine')
    assert.equal(resolveGcsBucket({ FIREBASE_CONFIG: fb }), 'p.firebasestorage.app')
    assert.equal(resolveGcsBucket({ FIREBASE_CONFIG: '{"projectId":"p"}' }), undefined)
    assert.equal(resolveGcsBucket({ FIREBASE_CONFIG: 'not json' }), undefined)
    assert.equal(resolveGcsBucket({}), undefined)
  })
})
