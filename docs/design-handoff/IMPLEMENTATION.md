# Design handoff: implementation status

This file tracks how the handoff in this folder maps onto the app. The mocks and READMEs next to it are the design source. This file covers what was built, where the build departs from the handoff, and what is still to do.

## Built (branch `feat/permit-detail-v4`)

| Handoff item | Where it lives |
|---|---|
| Industry visual system | `app/globals.css` (tokens and `.pp-*` component classes), `tailwind.config.ts` (`steel-*` and `ind-neutral-*` ramps, `font-heading`), `components/ui/blueprint.tsx`. Barlow and Barlow Condensed are self-hosted with `@fontsource`. Every screen re-skins because the existing token names are kept. |
| Permit detail v4: tabs and readiness rail | `app/permits/[id]/page.tsx` (server data), `app/permits/[id]/permit-workspace.tsx`, `components/permits/workspace/*`, `lib/permit-workspace.ts` (stage, rail and check-line logic) |
| Mobile below 900px | Summary strip, scrolling tabs, pinned action bar and bottom-sheet dialogs in the same components |
| Assembling stage and Send to review | `InternalStage.Assembling`. `POST /api/permits/[id]/review` takes `action: 'send' \| 'resubmit'` and routes to the default reviewer, then the backup (`lib/review-routing.ts`). |
| Admin overrides | `ReadinessOverride` model, `POST/GET /api/permits/[id]/overrides`, `DELETE /api/permits/[id]/overrides/[overrideId]`. `lib/readiness-engine.ts` skips blockers that have an active override. |
| Waive optional items (any role) | `PATCH /api/permits/[id]/checklist/[itemId]` (`waive_optional`). Required items and N/A stay admin-only (`waive_item`). |
| Inspections | `Inspection` and `JurisdictionInspectionType` models, `lib/inspections.ts`. Inspections are seeded when status becomes Issued or Inspections. Results are logged through `PATCH /api/permits/[id]/inspections/[inspectionId]`. |
| Lapse clock | `PermitPackage.issuedAt` and `lapsesAt`. A permit lapses `permitLifeDays` after issue or after the last pass. |
| Overdue tag | `PermitPackage.submittedAt` against `Jurisdiction.mhTargetDays` |
| Jurisdiction settings | `/settings/jurisdictions`, `PATCH /api/jurisdictions/[id]/settings`, `PUT /api/jurisdictions/[id]/inspection-types`, `JurisdictionAuditLog`. The reviewer out-of-office flag is `User.isOut` (`PATCH /api/users/[id]`). |

## Decisions where the build departs from the handoff

1. **Overrides use one table.** `README` v2 decision 2 specifies `ReadinessOverride`, but `schema-additions.prisma` puts `override*` columns on `ChecklistItem`. The build uses `ReadinessOverride` for every kind of blocker (checklist items, open comments and contractor credentials). It does not add the per-item columns. An item counts as "Overridden" when it has an active override row. Linking or uploading a document revokes the override.
2. **Which blockers can be overridden.** Missing jurisdiction, missing project address and an empty checklist can't be overridden, because those are data the coordinator has to fix. Every other blocker can be.
3. **What gates Send to review.** Missing or wrong-category documents, contractor credentials and package setup block Send to review. Uploaded documents that aren't verified yet and open comments do not: the reviewer resolves those. Approve verifies the uploaded required documents in bulk, as the handoff describes.
4. **An open-comments override covers only the comments that existed when it was made.** A later send-back blocks again.
4a. **An override covers one specific blocker.** The blocker's key includes its type (for example `item:<id>:UNVERIFIED_REQUIRED_DOCUMENT` or `contractor:LIABILITY:<docId>:CONTRACTOR_INSURANCE_EXPIRING_SOON`). An override never carries over when a blocker changes kind, such as "expiring soon" becoming "expired" or "not verified" becoming "missing" after the document is deleted. Linking, unlinking or waiving an item also revokes its overrides.
5. **Required items that aren't gate items** (`isRequired` but not `isMandatoryForSubmission`) are not readiness blockers in the engine. That matches the existing behavior. An admin waives these items instead of overriding them.
6. **Readiness percent** is the share of mandatory (gate) items done, which is the engine's `checklistPct`. The checklist header counts every item.
7. **Dark mode.** Industry has no dark token set. The existing theme toggle is kept, and it uses a graphite inversion of the same ramps.
8. **Destructive red.** The palette is otherwise mono. Errors keep a red so they stay unambiguous.
9. **Updates are not optimistic.** Every mutation calls the existing API and then `router.refresh()` reloads the server data, readiness included. This keeps the rail exactly in step with the server.
10. **Documents tab on mobile.** The tab is hidden below 900px, as the handoff says. It still opens through `?tab=documents`.

## Not built yet

These are the remaining handoff items, listed in the handoff's own order:
- `02_agreement_intake`: ServiceAgreement, e-signature, client portal and intake queue
- `03_documents_reports`: document generator, weekly reports and revenue
- `04_improvements`: expiring documents, permit-lapse notifications, auto-match uploads, review times, client SMS and board filters
- The rest of `schema-additions.prisma` that those screens need: `StructureType`, `RateCard`, `PortalUser`, `IntakeSubmission`, `GeneratedDocument`, `StatusReport`, `HouseSettings` and the new notification types

## Migration note

`prisma/migrations/20261216120000_permit_detail_v4/migration.sql` was written by hand in Prisma's SQLite style, because the Prisma schema engine couldn't be downloaded in the build environment. Before you deploy, run `npx prisma migrate dev` once against a scratch copy of the database to confirm Prisma reports no drift.
