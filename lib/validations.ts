/**
 * Validation Schemas
 *
 * Zod schemas for validating API request data.
 * These ensure data integrity and type safety across the application.
 */

import { z } from 'zod'

// ============================================================================
// SHARED ENUMS
// ============================================================================

export const userRoleEnum = z.enum(['admin', 'coordinator', 'reviewer'])

export const permitTypeEnum = z.enum([
  'Building',
  'Electrical',
  'Plumbing',
  'Mechanical',
  'Roofing',
  'HVAC',
  'Structural',
  'MobileHome',
  'Other',
])

export const permitStatusEnum = z.enum([
  'New',
  'Submitted',
  'InReview',
  'RevisionsNeeded',
  'Approved',
  'Issued',
  'Inspections',
  'FinaledClosed',
  'Canceled',
])

export const internalStageEnum = z.enum([
  'Assembling',
  'WaitingOnContractorDocs',
  'WaitingOnCounty',
  'WaitingOnBilling',
  'ReadyToSubmit',
  'ReadyToClose',
  'InProgress',
])

export const billingStatusEnum = z.enum([
  'NotSent',
  'SentToBilling',
  'Billed',
  'Paid',
])

export const taskStatusEnum = z.enum([
  'NotStarted',
  'InProgress',
  'Waiting',
  'Completed',
])

export const documentCategoryEnum = z.enum([
  'Application',
  'Plans',
  'Specifications',
  'Engineering',
  'Photos',
  'Correspondence',
  'Inspection',
  'Certificate',
  'Other',
])

export const documentStatusEnum = z.enum([
  'Pending',
  'Verified',
  'Rejected',
])

export const checklistItemStatusEnum = z.enum([
  'PENDING',
  'UPLOADED',
  'VERIFIED',
  'REJECTED',
  'WAIVED',
  'NOT_APPLICABLE',
])

export const contractorDocTypeEnum = z.enum([
  'LICENSE',
  'WORKERS_COMP',
  'LIABILITY',
  'W9',
  'OTHER',
])

export const contractorDocStatusEnum = z.enum([
  'ACTIVE',
  'EXPIRED',
  'PENDING_REVIEW',
])

export const reviewStatusEnum = z.enum([
  'ASSIGNED',
  'IN_REVIEW',
  'APPROVED',
  'SENT_BACK',
])

export const exportStatusEnum = z.enum([
  'GENERATED',
  'DOWNLOADED',
  'SUBMITTED',
])

// ============================================================================
// USER
// ============================================================================

// 12 characters matches scripts/create-admin.ts. bcrypt ignores everything
// past 72 bytes, so longer passwords are refused rather than silently cut.
export const MIN_PASSWORD_LENGTH = 12
const passwordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
  .refine((p) => new TextEncoder().encode(p).length <= 72, 'Password must be at most 72 bytes')

export const userSchema = z.object({
  email: z.string().email('Invalid email'),
  name: z.string().min(1, 'Name is required'),
  password: passwordSchema,
  role: userRoleEnum.default('coordinator'),
})

export const userUpdateSchema = z.object({
  email: z.string().email('Invalid email').optional(),
  name: z.string().min(1, 'Name is required').optional(),
  password: passwordSchema.optional(),
  role: userRoleEnum.optional(),
  // Reviewer out of office → Send to review uses the jurisdiction's backup
  isOut: z.boolean().optional(),
})

// ============================================================================
// CUSTOMER
// ============================================================================

export const customerSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  contactName: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  mainAddress: z.string().optional(),
  notes: z.string().optional(),
})

export const customerUpdateSchema = customerSchema.partial()

// ============================================================================
// CONTRACTOR
// ============================================================================

export const contractorSchema = z.object({
  companyName: z.string().min(1, 'Company name is required'),
  licenseNumber: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  address: z.string().optional(),
  preferredContactMethod: z.enum(['phone', 'email', 'text']).optional(),
  specialties: z.string().optional(),
  workersCompExpirationDate: z.string().datetime().optional().or(z.literal('')).transform((val) => val === '' ? undefined : val),
  liabilityExpirationDate: z.string().datetime().optional().or(z.literal('')).transform((val) => val === '' ? undefined : val),
  notes: z.string().optional(),
})

export const contractorUpdateSchema = contractorSchema.partial()

// ============================================================================
// CONTRACTOR DOCUMENT VAULT
// ============================================================================

export const contractorDocumentSchema = z.object({
  type: contractorDocTypeEnum,
  documentName: z.string().min(1, 'Document name is required'),
  issueDate: z.string().datetime().optional().or(z.literal('')).transform((val) => val === '' ? undefined : val),
  expirationDate: z.string().datetime().optional().or(z.literal('')).transform((val) => val === '' ? undefined : val),
  notes: z.string().optional(),
})

export const contractorDocumentUpdateSchema = z.object({
  documentName: z.string().min(1).optional(),
  issueDate: z.string().datetime().optional().or(z.literal('')).transform((val) => val === '' ? undefined : val),
  expirationDate: z.string().datetime().optional().or(z.literal('')).transform((val) => val === '' ? undefined : val),
  status: contractorDocStatusEnum.optional(),
  isVerified: z.boolean().optional(),
  notes: z.string().optional(),
  isSuperseded: z.boolean().optional(),
})

// ============================================================================
// JURISDICTION
// ============================================================================

export const jurisdictionSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  countyCode: z.string().min(1, 'County code is required').max(10),
  state: z.string().length(2, 'State must be a 2-letter code').default('FL'),
  isActive: z.boolean().default(true),
  notes: z.string().optional(),
})

// Do not derive this from jurisdictionSchema.partial() — Zod still applies
// inner .default() values for omitted keys, so PATCH { isActive: false }
// would also write state: "FL" and reactivate via isActive default on other fields.
export const jurisdictionUpdateSchema = z.object({
  name: z.string().min(1, 'Name is required').optional(),
  countyCode: z.string().min(1, 'County code is required').max(10).optional(),
  state: z.string().length(2, 'State must be a 2-letter code').optional(),
  isActive: z.boolean().optional(),
  notes: z.string().optional(),
})

// ============================================================================
// REQUIREMENT
// ============================================================================

export const requirementSchema = z.object({
  jurisdictionId: z.string().min(1, 'Jurisdiction is required'),
  // JSON-serialized array of PermitType values, or ["*"] for all
  permitTypes: z.string().min(1, 'At least one permit type is required'),
  documentCategory: documentCategoryEnum,
  documentName: z.string().min(1, 'Document name is required'),
  description: z.string().optional(),
  helpText: z.string().optional(),
  isRequired: z.boolean().default(true),
  isMandatoryForSubmission: z.boolean().default(true),
  order: z.number().int().min(0).default(0),
  validationRules: z.string().optional(),
  isActive: z.boolean().default(true),
})

// Explicit optional fields only. requirementSchema.partial() injects
// isRequired/isMandatoryForSubmission/order/isActive defaults on every PATCH,
// which reactivates soft-deleted requirements and resets catalog order.
export const requirementUpdateSchema = z.object({
  permitTypes: z.string().min(1, 'At least one permit type is required').optional(),
  documentCategory: documentCategoryEnum.optional(),
  documentName: z.string().min(1, 'Document name is required').optional(),
  description: z.string().optional(),
  helpText: z.string().optional(),
  isRequired: z.boolean().optional(),
  isMandatoryForSubmission: z.boolean().optional(),
  order: z.number().int().min(0).optional(),
  validationRules: z.string().optional(),
  isActive: z.boolean().optional(),
})

// ============================================================================
// CHECKLIST ITEM
// ============================================================================

// Operational statuses coordinators may set. WAIVED / NOT_APPLICABLE both skip
// readiness and must go through the admin waive schema with a reason.
export const checklistItemOperationalStatusEnum = z.enum([
  'PENDING',
  'UPLOADED',
  'VERIFIED',
  'REJECTED',
])

export const checklistItemUpdateSchema = z.object({
  status: checklistItemOperationalStatusEnum.optional(),
  documentId: z.string().optional().nullable(),
  notes: z.string().optional(),
})

// WAIVED / NOT_APPLICABLE both skip the readiness gate — admin-only with reason
export const checklistItemWaiveSchema = z.object({
  status: z.enum(['WAIVED', 'NOT_APPLICABLE']).default('WAIVED'),
  waiverReason: z.string().min(10, 'Waiver reason must be at least 10 characters'),
})

// ============================================================================
// PERMIT PACKAGE
// ============================================================================

export const permitPackageSchema = z.object({
  customerId: z.string().min(1, 'Customer is required'),
  contractorId: z.string().min(1, 'Contractor is required'),
  coordinatorId: z.string().optional(),
  jurisdictionId: z.string().optional(),
  projectName: z.string().min(1, 'Project name is required'),
  projectAddress: z.string().min(1, 'Project address is required'),
  county: z.string().optional(),
  jurisdictionNotes: z.string().optional(),
  permitType: permitTypeEnum,
  status: permitStatusEnum.optional(),
  internalStage: internalStageEnum.optional(),
  permitNumber: z.string().optional(),
  targetIssueDate: z.string().datetime().optional().or(z.literal('')),
  billingStatus: billingStatusEnum.optional(),
  billingNotes: z.string().optional(),
})

export const permitPackageUpdateSchema = permitPackageSchema.partial()

export const permitStatusUpdateSchema = z.object({
  status: permitStatusEnum,
  internalStage: internalStageEnum.optional(),
  note: z.string().optional(),
  // Admin-only override for readiness gate
  overrideReadiness: z.boolean().optional(),
  overrideReason: z.string().optional(),
})

// ============================================================================
// TASK
// ============================================================================

export const taskSchema = z.object({
  permitPackageId: z.string().min(1, 'Permit package is required'),
  name: z.string().min(1, 'Task name is required'),
  description: z.string().optional(),
  status: taskStatusEnum.optional(),
  assignedTo: z.string().optional(),
  dueDate: z.string().datetime().optional().or(z.literal('')),
  priority: z.enum(['low', 'medium', 'high']).optional(),
})

// permitPackageId is immutable after create — allowing it on PATCH silently
// moves tasks across packages and drops workflow obligations (e.g. billing).
export const taskUpdateSchema = taskSchema.omit({ permitPackageId: true }).partial()

// ============================================================================
// DOCUMENT
// ============================================================================

export const documentUpdateSchema = z.object({
  category: documentCategoryEnum.optional(),
  notes: z.string().optional(),
  isRequired: z.boolean().optional(),
  isVerified: z.boolean().optional(),
  status: documentStatusEnum.optional(),
})

export const documentVerifySchema = z.object({
  isVerified: z.boolean(),
  notes: z.string().optional(),
})

// ============================================================================
// REVIEW
// ============================================================================

export const reviewAssignSchema = z.object({
  reviewerId: z.string().min(1, 'Reviewer is required'),
  dueDate: z.string().datetime().optional().or(z.literal('')),
})

export const reviewActionSchema = z.object({
  // send / resubmit: coordinator hands the package to the jurisdiction's
  // default (or backup) reviewer. start / approve / send_back: reviewer actions.
  action: z.enum(['send', 'resubmit', 'start', 'approve', 'send_back']),
  // Required when action === 'send_back'
  note: z.string().optional(),
})

export const reviewCommentSchema = z.object({
  body: z.string().min(1, 'Comment body is required'),
  checklistItemId: z.string().optional(),
  documentId: z.string().optional(),
})

export const reviewCommentUpdateSchema = z.object({
  isResolved: z.boolean(),
})

// ============================================================================
// EXPORT
// ============================================================================

export const exportProfileSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  jurisdictionId: z.string().optional(),
  description: z.string().optional(),
  isDefault: z.boolean().default(false),
  folderStructure: z.string().default('[]'),
  fileNamingPattern: z.string().default('{category}_{fileName}'),
  includeManifest: z.boolean().default(true),
})

// exportProfileSchema.partial() still applies folderStructure/isDefault/
// fileNamingPattern/includeManifest defaults, wiping custom layouts on rename.
export const exportProfileUpdateSchema = z.object({
  name: z.string().min(1, 'Name is required').optional(),
  jurisdictionId: z.string().optional(),
  description: z.string().optional(),
  isDefault: z.boolean().optional(),
  folderStructure: z.string().optional(),
  fileNamingPattern: z.string().optional(),
  includeManifest: z.boolean().optional(),
})

// ============================================================================
// PERMIT DETAIL V4 — overrides, inspections, jurisdiction settings
// ============================================================================

// Admin clears one readiness blocker. `target` is a blocker key from
// lib/readiness-engine.ts (e.g. "item:<id>", "open_comments").
export const readinessOverrideSchema = z.object({
  target: z.string().min(1, 'Override target is required').max(200),
  reason: z.string().trim().min(10, 'Override reason must be at least 10 characters').max(2000),
})

export const inspectionResultEnum = z.enum([
  'NOT_SCHEDULED',
  'SCHEDULED',
  'PASS',
  'PARTIAL',
  'FAIL',
])

export const inspectionUpdateSchema = z.object({
  result: inspectionResultEnum.optional(),
  scheduledAt: z.string().datetime().nullable().optional(),
  inspector: z.string().trim().max(200).nullable().optional(),
  notes: z.string().trim().max(5000).nullable().optional(),
  // PermitDocument ids (category Inspection) attached as photos
  photoDocumentIds: z.array(z.string().min(1)).max(50).optional(),
})

export const jurisdictionSettingsSchema = z.object({
  kind: z.enum(['COUNTY', 'CITY']).optional(),
  checklistSourceUrl: z.string().trim().url('Source must be a URL').max(500).nullable().optional(),
  defaultReviewerId: z.string().min(1).nullable().optional(),
  backupReviewerId: z.string().min(1).nullable().optional(),
  mhTargetDays: z.number().int().min(1).max(365).optional(),
  modularTargetDays: z.number().int().min(1).max(365).optional(),
  permitLifeDays: z.number().int().min(1).max(3650).optional(),
  // true = "Mark verified today"
  markInspectionListVerified: z.boolean().optional(),
})

export const jurisdictionInspectionTypesSchema = z.object({
  types: z
    .array(
      z.object({
        name: z.string().trim().min(1, 'Inspection name is required').max(120),
      })
    )
    .max(60),
})

// ============================================================================
// PERMIT TYPE DEFINITIONS (admin)
// ============================================================================

export const permitTypeCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'code is required')
    .max(50)
    .transform((c) => c.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, ''))
    .refine((c) => c.length > 0, 'code must contain letters or digits'),
  label: z.string().trim().min(1, 'label is required').max(100),
  description: z.string().trim().max(500).nullish(),
})

export const permitTypeUpdateSchema = z
  .object({
    label: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()

// ============================================================================
// REQUIREMENT RESTORE (admin)
// ============================================================================

export const requirementRestoreSchema = z.object({
  changeLogId: z.string().min(1, 'changeLogId is required'),
})

/**
 * Editable requirement fields as stored in a change-log snapshot. Older
 * snapshots can lack fields added since; a missing field is left unchanged.
 */
export const requirementSnapshotSchema = z.object({
  documentName: z.string().min(1),
  documentCategory: documentCategoryEnum,
  permitTypes: z.string(),
  isRequired: z.boolean(),
  isMandatoryForSubmission: z.boolean(),
  description: z.string().nullable(),
  helpText: z.string().nullable(),
  order: z.number().int(),
  isActive: z.boolean(),
}).partial()
