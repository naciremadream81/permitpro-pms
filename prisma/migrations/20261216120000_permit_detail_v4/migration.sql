-- Permit detail v4 (design handoff docs/design-handoff/01_permit_detail):
-- Assembling stage (enum value only; SQLite stores enums as TEXT), reviewer
-- availability, jurisdiction reviewer + inspection settings, lifecycle dates,
-- readiness overrides and inspections. Every new column is nullable or defaulted.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "isOut" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "PermitPackage" ADD COLUMN "submittedAt" DATETIME;
ALTER TABLE "PermitPackage" ADD COLUMN "issuedAt" DATETIME;
ALTER TABLE "PermitPackage" ADD COLUMN "lapsesAt" DATETIME;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Jurisdiction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "countyCode" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'FL',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'COUNTY',
    "checklistSourceUrl" TEXT,
    "inspectionListVerifiedAt" DATETIME,
    "defaultReviewerId" TEXT,
    "backupReviewerId" TEXT,
    "mhTargetDays" INTEGER NOT NULL DEFAULT 10,
    "modularTargetDays" INTEGER NOT NULL DEFAULT 15,
    "permitLifeDays" INTEGER NOT NULL DEFAULT 180,
    CONSTRAINT "Jurisdiction_defaultReviewerId_fkey" FOREIGN KEY ("defaultReviewerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Jurisdiction_backupReviewerId_fkey" FOREIGN KEY ("backupReviewerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Jurisdiction" ("countyCode", "createdAt", "id", "isActive", "name", "notes", "state", "updatedAt") SELECT "countyCode", "createdAt", "id", "isActive", "name", "notes", "state", "updatedAt" FROM "Jurisdiction";
DROP TABLE "Jurisdiction";
ALTER TABLE "new_Jurisdiction" RENAME TO "Jurisdiction";
CREATE UNIQUE INDEX "Jurisdiction_countyCode_key" ON "Jurisdiction"("countyCode");
CREATE INDEX "Jurisdiction_state_idx" ON "Jurisdiction"("state");
CREATE INDEX "Jurisdiction_isActive_idx" ON "Jurisdiction"("isActive");
CREATE INDEX "Jurisdiction_defaultReviewerId_idx" ON "Jurisdiction"("defaultReviewerId");
CREATE INDEX "Jurisdiction_backupReviewerId_idx" ON "Jurisdiction"("backupReviewerId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateTable
CREATE TABLE "ReadinessOverride" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "packageId" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "checklistItemId" TEXT,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" DATETIME,
    CONSTRAINT "ReadinessOverride_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "PermitPackage" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReadinessOverride_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "JurisdictionInspectionType" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jurisdictionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "structureTypes" TEXT NOT NULL DEFAULT '["*"]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "JurisdictionInspectionType_jurisdictionId_fkey" FOREIGN KEY ("jurisdictionId") REFERENCES "Jurisdiction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Inspection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "packageId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "scheduledAt" DATETIME,
    "inspector" TEXT,
    "result" TEXT NOT NULL DEFAULT 'NOT_SCHEDULED',
    "notes" TEXT,
    "photoPaths" TEXT NOT NULL DEFAULT '[]',
    "loggedBy" TEXT,
    "loggedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Inspection_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "PermitPackage" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "JurisdictionAuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jurisdictionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "changes" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "JurisdictionAuditLog_jurisdictionId_fkey" FOREIGN KEY ("jurisdictionId") REFERENCES "Jurisdiction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "JurisdictionAuditLog_jurisdictionId_idx" ON "JurisdictionAuditLog"("jurisdictionId");

-- CreateIndex
CREATE INDEX "JurisdictionAuditLog_createdAt_idx" ON "JurisdictionAuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "ReadinessOverride_packageId_idx" ON "ReadinessOverride"("packageId");

-- CreateIndex
CREATE INDEX "ReadinessOverride_packageId_target_idx" ON "ReadinessOverride"("packageId", "target");

-- CreateIndex
CREATE INDEX "JurisdictionInspectionType_jurisdictionId_idx" ON "JurisdictionInspectionType"("jurisdictionId");

-- CreateIndex
CREATE UNIQUE INDEX "Inspection_packageId_sortOrder_key" ON "Inspection"("packageId", "sortOrder");

-- CreateIndex
CREATE INDEX "Inspection_packageId_idx" ON "Inspection"("packageId");

-- CreateIndex
CREATE INDEX "Inspection_result_idx" ON "Inspection"("result");
