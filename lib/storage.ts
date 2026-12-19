/**
 * File Storage Abstraction Layer
 * 
 * This module provides an abstraction for file storage operations, allowing
 * easy migration from local file storage to cloud storage (e.g., S3) in the future.
 * 
 * Backends: local file system (default) and Google Cloud Storage (set
 * GCS_BUCKET; required on Firebase App Hosting, whose disk is ephemeral).
 */

import fs from 'fs/promises'
import path from 'path'
import { randomBytes } from 'crypto'
import { MAX_UPLOAD_BYTES } from './api-security'

// Storage configuration
const STORAGE_ROOT = process.env.STORAGE_ROOT || path.join(process.cwd(), 'storage')
const MAX_FILE_SIZE = MAX_UPLOAD_BYTES

/** Unique, collision-resistant file name that keeps the original's name and extension. */
function uniqueFileName(originalName: string): string {
  const ext = path.extname(originalName)
  const baseName = path.basename(originalName, ext)
  const timestamp = Date.now()
  const random = randomBytes(4).toString('hex')
  return `${baseName}_${timestamp}_${random}${ext}`
}

/**
 * Storage interface that can be implemented by different storage backends
 */
/**
 * Top-level folder a stored file belongs to. Each owner (permit package or
 * contractor) gets one folder below it: {scope}/{ownerId}/{fileName}.
 */
export type StorageScope = 'permits' | 'contractors'

export interface StorageAdapter {
  save(file: Buffer, fileName: string, ownerId: string, scope?: StorageScope): Promise<string>
  get(filePath: string): Promise<Buffer>
  delete(filePath: string): Promise<void>
  exists(filePath: string): Promise<boolean>
}

/**
 * Local File System Storage Adapter
 * 
 * Stores files in a directory structure: storage/{scope}/{ownerId}/{fileName}
 */
export class LocalStorageAdapter implements StorageAdapter {
  private rootPath: string

  constructor(rootPath: string) {
    this.rootPath = rootPath
  }

  /**
   * Ensure the storage directory exists
   */
  private async ensureDirectory(dirPath: string): Promise<void> {
    // Callers pass path.resolve()'d absolute dirs already validated to stay
    // under STORAGE_ROOT. Do not treat absolute paths as invalid (Aikido
    // autofix did that, then caught the throw and mkdir'd anyway — a noop).
    await fs.mkdir(dirPath, { recursive: true })
  }

  /**
   * Generate a unique file name to prevent collisions
   */
  private generateUniqueFileName(originalName: string): string {
    return uniqueFileName(originalName)
  }

  /**
   * Resolve a storage-relative path and reject anything outside the root.
   * Uses path.relative (not string prefix) so `/storage` cannot match `/storage-evil`.
   */
  private resolveWithinRoot(filePath: string): string {
    const base = path.resolve(this.rootPath)
    const target = path.resolve(base, filePath)
    const relative = path.relative(base, target)
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error('Invalid file path: outside storage root')
    }
    return target
  }

  /**
   * Save a file to local storage
   * @param file - File buffer to save
   * @param fileName - Original file name
   * @param ownerId - Permit package or contractor ID (one path segment)
   * @param scope - Top-level folder: 'permits' (default) or 'contractors'
   * @returns Storage path relative to root
   */
  async save(file: Buffer, fileName: string, ownerId: string, scope: StorageScope = 'permits'): Promise<string> {
    // Validate file size
    if (file.length > MAX_FILE_SIZE) {
      throw new Error(`File size exceeds maximum allowed size of ${MAX_FILE_SIZE / 1024 / 1024}MB`)
    }

    assertValidOwnerId(ownerId)

    // Create the owner's directory
    const baseDir = path.resolve(this.rootPath, scopeFolder(scope))
    const permitDir = path.resolve(baseDir, ownerId)
    const relativePermitDir = path.relative(baseDir, permitDir)
    if (relativePermitDir.startsWith('..') || path.isAbsolute(relativePermitDir)) {
      throw new Error('Invalid permit identifier')
    }
    await this.ensureDirectory(permitDir)

    // Generate unique file name
    const uniqueFileName = this.generateUniqueFileName(fileName)
    const filePath = path.resolve(permitDir, uniqueFileName)
    const relativeFilePath = path.relative(baseDir, filePath)
    if (relativeFilePath.startsWith('..') || path.isAbsolute(relativeFilePath)) {
      throw new Error('Invalid file name')
    }

    // Write file
    await fs.writeFile(filePath, file)

    // Return relative path for database storage
    return path.join(scopeFolder(scope), ownerId, uniqueFileName)
  }

  /**
   * Retrieve a file from local storage
   * @param filePath - Relative path from storage root
   * @returns File buffer
   */
  async get(filePath: string): Promise<Buffer> {
    const target = this.resolveWithinRoot(filePath)
    return await fs.readFile(target)
  }

  /**
   * Delete a file from local storage
   * @param filePath - Relative path from storage root
   */
  async delete(filePath: string): Promise<void> {
    const target = this.resolveWithinRoot(filePath)

    try {
      await fs.unlink(target)
    } catch (error) {
      // Ignore if file doesn't exist
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error
      }
    }
  }

  /**
   * Check if a file exists
   * @param filePath - Relative path from storage root
   */
  async exists(filePath: string): Promise<boolean> {
    try {
      await fs.access(this.resolveWithinRoot(filePath))
      return true
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Invalid file path')) {
        return false
      }
      return false
    }
  }
}

/** Map a scope to its folder, rejecting anything outside the allowed set. */
function scopeFolder(scope: StorageScope): StorageScope {
  if (scope !== 'permits' && scope !== 'contractors') {
    throw new Error('Invalid storage scope')
  }
  return scope
}

/**
 * An owner ID is exactly one path segment: no separators, NUL, or dot
 * segments. Shared by both backends so they accept the same IDs.
 */
function assertValidOwnerId(ownerId: string): void {
  if (!ownerId || ownerId === '.' || ownerId === '..' || /[\\/\0]/.test(ownerId)) {
    throw new Error('Invalid permit identifier')
  }
}

/**
 * Validate a stored object key (e.g. "permits/{id}/{file}") for an object
 * store. Same contract as LocalStorageAdapter.resolveWithinRoot: anything
 * that would climb out of the root, or is absolute, is rejected.
 */
export function normalizeObjectKey(filePath: string): string {
  if (!filePath || filePath.includes('\0') || filePath.includes('\\')) {
    throw new Error('Invalid file path: outside storage root')
  }
  const key = path.posix.normalize(filePath)
  if (key === '.' || key.startsWith('../') || key === '..' || path.posix.isAbsolute(key)) {
    throw new Error('Invalid file path: outside storage root')
  }
  return key
}

/** The slice of @google-cloud/storage's Bucket this adapter uses. */
export interface GcsBucketLike {
  file(name: string): {
    save(data: Buffer, options?: Record<string, unknown>): Promise<unknown>
    download(): Promise<[Buffer]>
    delete(options?: { ignoreNotFound?: boolean }): Promise<unknown>
    exists(): Promise<[boolean]>
  }
}

/**
 * Google Cloud Storage adapter, for Firebase App Hosting / Cloud Run where
 * local disk does not survive restarts. Object keys match the local layout
 * ({scope}/{ownerId}/{fileName}), so stored paths are portable between
 * backends. Credentials come from Application Default Credentials (the App
 * Hosting service account in production).
 */
export class GcsStorageAdapter implements StorageAdapter {
  private bucketPromise: Promise<GcsBucketLike>

  constructor(bucket: string | GcsBucketLike) {
    this.bucketPromise =
      typeof bucket === 'string'
        ? import('@google-cloud/storage').then(({ Storage }) => new Storage().bucket(bucket) as unknown as GcsBucketLike)
        : Promise.resolve(bucket)
  }

  async save(file: Buffer, fileName: string, ownerId: string, scope: StorageScope = 'permits'): Promise<string> {
    if (file.length > MAX_FILE_SIZE) {
      throw new Error(`File size exceeds maximum allowed size of ${MAX_FILE_SIZE / 1024 / 1024}MB`)
    }
    assertValidOwnerId(ownerId)
    const key = normalizeObjectKey(path.posix.join(scopeFolder(scope), ownerId, uniqueFileName(fileName)))
    const bucket = await this.bucketPromise
    await bucket.file(key).save(file, {
      resumable: false,
      contentType: getMimeType(fileName),
      // Never overwrite an existing object.
      preconditionOpts: { ifGenerationMatch: 0 },
    })
    return key
  }

  async get(filePath: string): Promise<Buffer> {
    const key = normalizeObjectKey(filePath)
    const [data] = await (await this.bucketPromise).file(key).download()
    return data
  }

  async delete(filePath: string): Promise<void> {
    const key = normalizeObjectKey(filePath)
    await (await this.bucketPromise).file(key).delete({ ignoreNotFound: true })
  }

  async exists(filePath: string): Promise<boolean> {
    let key: string
    try {
      key = normalizeObjectKey(filePath)
    } catch {
      return false
    }
    const [found] = await (await this.bucketPromise).file(key).exists()
    return found
  }
}

/**
 * Cloud Storage bucket, if any: GCS_BUCKET, else the project's default
 * bucket from FIREBASE_CONFIG (set automatically on Firebase App Hosting).
 */
export function resolveGcsBucket(env: { GCS_BUCKET?: string; FIREBASE_CONFIG?: string }): string | undefined {
  const explicit = env.GCS_BUCKET?.trim()
  if (explicit) return explicit
  if (!env.FIREBASE_CONFIG) return undefined
  try {
    const bucket = JSON.parse(env.FIREBASE_CONFIG)?.storageBucket
    return typeof bucket === 'string' && bucket.trim() ? bucket.trim() : undefined
  } catch {
    return undefined
  }
}

// A bucket selects Cloud Storage; otherwise files go to STORAGE_ROOT on disk.
const GCS_BUCKET = resolveGcsBucket({
  GCS_BUCKET: process.env.GCS_BUCKET,
  FIREBASE_CONFIG: process.env.FIREBASE_CONFIG,
})
const storageAdapter: StorageAdapter = GCS_BUCKET
  ? new GcsStorageAdapter(GCS_BUCKET)
  : new LocalStorageAdapter(STORAGE_ROOT)

if (!GCS_BUCKET) {
  // Initialize storage root directory on module load
  fs.mkdir(STORAGE_ROOT, { recursive: true }).catch(console.error)
}

export const storage = storageAdapter

/**
 * Utility function to get MIME type from file extension
 */
export function getMimeType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase()
  const mimeTypes: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.txt': 'text/plain',
  }
  return mimeTypes[ext] || 'application/octet-stream'
}

/**
 * Utility function to check if a file type can be previewed in browser
 */
export function isPreviewable(fileName: string): boolean {
  const ext = path.extname(fileName).toLowerCase()
  const previewableTypes = ['.pdf', '.jpg', '.jpeg', '.png', '.gif']
  return previewableTypes.includes(ext)
}
