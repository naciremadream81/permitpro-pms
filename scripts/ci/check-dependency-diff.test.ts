import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkChange, type FileChange } from './check-dependency-diff'

const pkg = (extra: Record<string, unknown>) =>
  JSON.stringify({ name: 'x', scripts: { test: 'tsx --test a.test.ts b.test.ts' }, dependencies: { next: '16.0.0' }, ...extra })

const change = (c: Partial<FileChange> & { path: string }): FileChange => ({
  before: 'old',
  after: 'new',
  changedLines: [],
  ...c,
})

test('allows lockfile changes', () => {
  assert.equal(checkChange(change({ path: 'package-lock.json' })), null)
})

test('allows package.json dependency version bumps', () => {
  const before = pkg({})
  const after = pkg({ dependencies: { next: '16.1.0' }, devDependencies: { tsx: '5.0.0' } })
  assert.equal(checkChange(change({ path: 'package.json', before, after })), null)
})

test('rejects dropping a file from the test script', () => {
  const before = pkg({})
  const after = pkg({ scripts: { test: 'tsx --test a.test.ts' } })
  assert.match(checkChange(change({ path: 'package.json', before, after })) ?? '', /outside dependency fields/)
})

test('rejects test files, lint and TS config, and dependabot.yml', () => {
  for (const path of ['lib/court.test.ts', 'eslint.config.mjs', 'tsconfig.json', '.github/dependabot.yml', 'app/page.tsx']) {
    assert.match(checkChange(change({ path })) ?? '', /outside the dependency allowlist/, path)
  }
})

test('workflow: allows only uses: lines', () => {
  const path = '.github/workflows/ci.yml'
  assert.equal(checkChange(change({ path, changedLines: ['      - uses: actions/checkout@v7', '        uses: actions/checkout@v8'] })), null)
  assert.notEqual(checkChange(change({ path, changedLines: ['        run: npm test || true'] })), null)
})

test('Dockerfile: allows only FROM lines', () => {
  assert.equal(checkChange(change({ path: 'Dockerfile', changedLines: ['FROM node:24-alpine AS deps', 'FROM node:26-alpine AS deps'] })), null)
  assert.notEqual(checkChange(change({ path: 'Dockerfile', changedLines: ['RUN npm ci --ignore-scripts'] })), null)
})

test('guacamole pom: allows only version lines', () => {
  const path = 'guacamole/guacamole-client-1.6.0/pom.xml'
  assert.equal(checkChange(change({ path, changedLines: ['        <version>2.21.4</version>', '        <version>2.21.8</version>'] })), null)
  assert.equal(checkChange(change({ path, changedLines: ['    <jackson.version>2.21.8</jackson.version>'] })), null)
  assert.notEqual(checkChange(change({ path, changedLines: ['<skipTests>true</skipTests>'] })), null)
})

test('rejects new and deleted files', () => {
  assert.match(checkChange(change({ path: 'package-lock.json', before: null })) ?? '', /new file/)
  assert.match(checkChange(change({ path: 'package-lock.json', after: null })) ?? '', /deleted/)
})
