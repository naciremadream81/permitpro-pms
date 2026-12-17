/**
 * Dependency-PR guard: fails when a dependency-update PR changes anything other than
 * dependency versions. Stops "make CI green" from being satisfied by loosening the
 * checks themselves (test list, lint/TS config, Dependabot ignores, test files).
 *
 * Usage: tsx scripts/ci/check-dependency-diff.ts <base-ref> [head-ref]
 */
import { execFileSync } from 'node:child_process'

export type FileChange = {
  path: string
  /** Content at base; null when the file is new. */
  before: string | null
  /** Content at head; null when the file was deleted. */
  after: string | null
  /** Changed lines from a zero-context diff, without the leading +/-. */
  changedLines: string[]
}

const PACKAGE_DEP_KEYS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
  'overrides',
] as const

const WORKFLOW_USES = /^\s*(-\s*)?uses:\s*\S+/
const DOCKER_FROM = /^\s*FROM\s+\S+/i
const POM_VERSION = /^\s*<(version|[\w.-]+\.version)>[^<]*<\/\1>\s*$/

function stripDeps(json: string): string {
  const parsed = JSON.parse(json) as Record<string, unknown>
  for (const key of PACKAGE_DEP_KEYS) delete parsed[key]
  return JSON.stringify(parsed)
}

function everyLine(lines: string[], pattern: RegExp): boolean {
  return lines.every((line) => line.trim() === '' || pattern.test(line))
}

/** Returns null when the change is allowed, or the reason it is not. */
export function checkChange(change: FileChange): string | null {
  const { path, before, after, changedLines } = change
  if (before === null) return 'new file (dependency PRs may only modify existing files)'
  if (after === null) return 'file deleted'

  if (path === 'package-lock.json') return null

  if (path === 'package.json') {
    try {
      return stripDeps(before) === stripDeps(after)
        ? null
        : 'changes outside dependency fields (scripts, config or metadata)'
    } catch {
      return 'package.json does not parse'
    }
  }

  if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(path)) {
    return everyLine(changedLines, WORKFLOW_USES) ? null : 'workflow change beyond `uses:` version lines'
  }

  if (/^(.*\/)?Dockerfile[^/]*$/.test(path)) {
    return everyLine(changedLines, DOCKER_FROM) ? null : 'Dockerfile change beyond `FROM` lines'
  }

  if (/^guacamole\/guacamole-client-[^/]+\/(.+\/)?pom\.xml$/.test(path)) {
    return everyLine(changedLines, POM_VERSION) ? null : 'pom.xml change beyond version lines'
  }

  return 'file is outside the dependency allowlist'
}

function git(args: string[], quiet = false): string {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', quiet ? 'ignore' : 'inherit'],
  })
}

function readAt(ref: string, path: string): string | null {
  try {
    return git(['show', `${ref}:${path}`], true)
  } catch {
    return null
  }
}

function main(): void {
  const [base, head = 'HEAD'] = process.argv.slice(2)
  if (!base) {
    console.error('usage: check-dependency-diff <base-ref> [head-ref]')
    process.exit(2)
  }
  const mergeBase = git(['merge-base', base, head]).trim()
  const paths = git(['diff', '--name-only', '--no-renames', mergeBase, head]).split('\n').filter(Boolean)

  const failures: string[] = []
  for (const path of paths) {
    const changedLines = git(['diff', '-U0', '--no-renames', mergeBase, head, '--', path])
      .split('\n')
      .filter((l) => (l.startsWith('+') || l.startsWith('-')) && !l.startsWith('+++') && !l.startsWith('---'))
      .map((l) => l.slice(1))
    const reason = checkChange({
      path,
      before: readAt(mergeBase, path),
      after: readAt(head, path),
      changedLines,
    })
    if (reason) failures.push(`${path}: ${reason}`)
  }

  if (failures.length > 0) {
    console.error('Dependency PR touches files or fields it must not change:')
    for (const f of failures) console.error(`  - ${f}`)
    console.error('Move these changes to a separate, non-dependency PR.')
    process.exit(1)
  }
  console.log(`Dependency diff OK (${paths.length} file(s) checked).`)
}

if (process.argv[1] && /check-dependency-diff\.ts$/.test(process.argv[1])) main()
