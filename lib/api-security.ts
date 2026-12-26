/**
 * Shared API security utilities — centralized error handling, upload validation,
 * pagination bounds, and Content-Disposition sanitization.
 */

import { NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { Prisma } from '@prisma/client'
import path from 'path'
import type { Session } from 'next-auth'
import { ForbiddenError, UnauthorizedError, enforce, normalizeRole } from '@/lib/permissions'
import type { Action, Resource } from '@/lib/permissions'

// Keep in step with experimental.proxyClientMaxBodySize in next.config.mjs,
// which must leave room for multipart overhead, and below Cloud Run's 32 MiB
// request cap on App Hosting.
export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024 // 30MB
export const MAX_PAGE_LIMIT = 100

const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.txt',
])

/**
 * Require that the session's role may perform `action` on `resource`.
 * Throws ForbiddenError when denied.
 */
export function requirePermission(
  session: Session,
  action: Action,
  resource: Resource
): void {
  enforce(normalizeRole(session.user?.role), action, resource)
}

/**
 * Map thrown errors to consistent JSON API responses.
 */
export function handleApiError(
  error: unknown,
  fallbackMessage: string,
  options?: { notFoundMessage?: string }
): NextResponse {
  if (error instanceof UnauthorizedError) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (error instanceof ForbiddenError) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: 'Validation error', details: error.flatten() },
      { status: 400 }
    )
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
    return NextResponse.json(
      { error: options?.notFoundMessage ?? 'Not found' },
      { status: 404 }
    )
  }
  console.error(fallbackMessage, error)
  return NextResponse.json({ error: fallbackMessage }, { status: 500 })
}

/**
 * Validate an uploaded file's size, extension, and filename safety.
 */
export function validateUploadedFile(
  file: File
): { ok: true } | { ok: false; error: string } {
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: `File size exceeds maximum of ${MAX_UPLOAD_BYTES / 1024 / 1024}MB` }
  }

  const baseName = path.basename(file.name)
  if (baseName !== file.name || baseName.includes('..')) {
    return { ok: false, error: 'Invalid file name' }
  }

  const ext = path.extname(file.name).toLowerCase()
  if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    return { ok: false, error: 'File type not allowed' }
  }

  return { ok: true }
}

const startsWith = (buf: Uint8Array, sig: number[]) => sig.every((b, i) => buf[i] === b)
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
const ZIP = [0x50, 0x4b, 0x03, 0x04] // .docx/.xlsx are ZIP containers
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] // legacy .doc/.xls

const SIGNATURES: Record<string, number[][]> = {
  '.jpg': [[0xff, 0xd8, 0xff]],
  '.jpeg': [[0xff, 0xd8, 0xff]],
  '.png': [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  '.gif': [ascii('GIF87a'), ascii('GIF89a')],
  '.docx': [ZIP],
  '.xlsx': [ZIP],
  '.doc': [OLE],
  '.xls': [OLE],
}

/**
 * Check that a file's leading bytes match its extension, so a renamed file
 * (an HTML page saved as .pdf, say) is refused. Plain text has no signature;
 * it is accepted when its first 8 KB contain no NUL bytes. A PDF header
 * may sit anywhere in the first 1 KB.
 */
export function fileContentMatchesExtension(buffer: Uint8Array, fileName: string): boolean {
  const ext = path.extname(fileName).toLowerCase()
  if (ext === '.txt') return !buffer.subarray(0, 8192).includes(0)
  // PDF readers accept up to 1 KB of leading junk before the header.
  if (ext === '.pdf') return Buffer.from(buffer.subarray(0, 1024)).includes('%PDF-')
  const signatures = SIGNATURES[ext]
  return !!signatures && signatures.some((sig) => startsWith(buffer, sig))
}

/**
 * Parse an upload request's multipart body. Returns null when the body can't
 * be parsed, which almost always means it went past the proxy's body limit
 * and arrived cut off; the caller answers 413 instead of a generic 500.
 */
export async function readUploadForm(request: Request): Promise<FormData | null> {
  try {
    return await request.formData()
  } catch {
    return null
  }
}

/** Response for an upload whose body was too large to read. */
export function uploadTooLargeResponse(): NextResponse {
  return NextResponse.json(
    { error: `File size exceeds maximum of ${MAX_UPLOAD_BYTES / 1024 / 1024}MB` },
    { status: 413 }
  )
}

/**
 * Bound pagination query params to prevent unbounded result sets.
 */
export function parsePagination(
  searchParams: URLSearchParams,
  defaultLimit = 50
): { page: number; limit: number; skip: number } {
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
  const rawLimit = parseInt(searchParams.get('limit') || String(defaultLimit), 10) || defaultLimit
  const limit = Math.min(MAX_PAGE_LIMIT, Math.max(1, rawLimit))
  const skip = (page - 1) * limit
  return { page, limit, skip }
}

/**
 * Sanitize a filename for use in Content-Disposition headers.
 */
export function sanitizeContentDispositionFilename(fileName: string): string {
  return fileName.replace(/["\r\n\\]/g, '_').slice(0, 255)
}
