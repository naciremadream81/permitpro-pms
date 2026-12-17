/**
 * Guards against committing runtime data (customer uploads, local databases).
 * `storage/` is gitignored, but `git add -f` or an old commit can still track
 * files there, so check what git actually tracks.
 * Run: npx tsx --test lib/repo-hygiene.test.ts
 */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'child_process'

function trackedFiles(): string[] | null {
  try {
    return execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
      .split('\0')
      .filter(Boolean)
  } catch {
    return null // not a git checkout (e.g. a source tarball)
  }
}

describe('repository hygiene', () => {
  const files = trackedFiles()

  it('tracks no uploaded documents under storage/', (t) => {
    if (!files) return t.skip('not a git checkout')
    const uploads = files.filter((f) => f.startsWith('storage/'))
    assert.deepEqual(uploads, [], 'customer uploads must not be committed')
  })

  it('tracks no local database files', (t) => {
    if (!files) return t.skip('not a git checkout')
    const dbs = files.filter((f) => /\.(db|sqlite3?)(-journal|-wal|-shm)?$/i.test(f))
    assert.deepEqual(dbs, [], 'database files must not be committed')
  })
})
