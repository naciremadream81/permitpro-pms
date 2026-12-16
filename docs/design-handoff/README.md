# Permit Pro · Design handoff package

Hi-fi reference mocks and specs for the Next.js app in `permitpro-pms`. Every screen uses the **Industry** visual system. The mocks are clickable prototypes: open any `.dc.html` in a browser. They are references for behavior and layout, not production code. Rebuild them with the app's own components and Tailwind tokens.

## Opening the mocks
Serve this folder over HTTP so the stylesheet and scripts load:

```
cd PermitPro_Handoff && npx serve .
```

Then browse to a folder, for example `/01_permit_detail/Permit Detail Mock v4.dc.html`. Every mock has a "Reset data" button. The permit detail mock also has Role and Stage switches.

## Contents
| Folder | Screens | Spec |
|---|---|---|
| `00_wireframes/` | Lo-fi 6a–6j | n/a |
| `01_permit_detail/` | Permit detail v4 (desktop + mobile), Jurisdiction settings | `README.md` |
| `02_agreement_intake/` | Agreement tab, client portal (390), intake queue | `README.md` |
| `03_documents_reports/` | Document generator, weekly reports, revenue | `README.md` |
| `04_improvements/` | Expiring permits, expiring documents, notifications, auto-match, board filters, review times, e-signature | `README.md` |
| `schema-additions.prisma` | Every model/field/enum change, written against the current `prisma/schema.prisma` | |
| `_ds/` | Industry `styles.css` (tokens + components) | |

## Integration order
Each step can ship on its own.

1. **Migration.** Apply `schema-additions.prisma` as one migration. Everything is nullable or defaulted. Backfill `Jurisdiction.kind`, the target days and `permitLifeDays`, and `PermitPackage.structureType` for MobileHome permits.
2. **Jurisdiction settings** (`/settings/jurisdictions`): default and backup reviewer, inspection types, last-verified date. Permit detail and intake both read from it.
3. **Permit detail v4**:
   - Assembling stage and Send to review (uses the default reviewer).
   - Admin override and waive, using `ChecklistItem.override*` and the existing `waiver*` fields.
   - Inspections tab (the `Inspection` model, seeded from the jurisdiction on issue).
   - Expired-credential blocker.
   - Overdue tag and lapse date.
4. **E-signature + agreement tab**: `ServiceAgreement`, the one-time email code, the consent checkbox and the certificate page. This must ship before the portal opens to clients.
5. **Client portal + intake queue**: `PortalUser`, `IntakeSubmission`, approve (creates the package) and return.
6. **Expiring documents**: extend the existing `ContractorDocument` vault to client-held credentials, link credentials to checklist items, and add the 60/30/expired notifications.
7. **Permit expiration**: a `lapsesAt` job, the Expiring permits report, and the lapse notifications.
8. **Auto-match uploads**: add `Requirement.matchKeywords`, then match by file name, then by PDF text, then by photo classification.
9. **Review times**: record `submittedAt` and `firstResponseAt`, build the report, and add the target suggestion.
10. **Document generator → weekly reports → revenue.**
11. **Client notifications (SMS)** and **board filters**.

## Mapping to existing code
- `InternalStage` gains `Assembling`. The Review Queue already uses `ReviewAssignment`; Send to review creates one for `Jurisdiction.defaultReviewerId`.
- The waive flow reuses `ChecklistItem.waiverReason / waivedBy / waivedAt` with status `WAIVED`.
- An item tagged "Expired" in the mock is computed: the item is linked to a `ContractorDocument` with status `EXPIRED`. There is no new checklist status.
- `NotificationEvent` already supports scheduling. Add the new types and the `SMS` channel; client-facing events go to `PortalUser`s, not `User`s.
- `DocumentTemplate` already has `{{merge.field}}` content. Add `kind`, `signable` and `permitScope`.
- Money is stored in cents. Fees are frozen in `serviceFeeSnapshot` at approval.

## Settled decisions
- The reviewer comes from the jurisdiction's default, then its backup, then an admin picks one.
- Admins override required and gate blockers. Anyone can waive an optional item. Both require a logged reason of at least 10 characters.
- Inspection types come from the county BOCC or city building department page. They are stored per jurisdiction with a source URL and a last-verified date. Lists are stale after 60 days.
- Structure type picks the checklist and the fee. Site-built is priced by hand at approval.
- The portal needs a signed agreement before new requests (switch per customer).
- Built-in e-signature: email code, consent checkbox, typed name, and a certificate page with SHA-256, IP and browser.
- Expired credentials gate Send to review; admins can still override.
- Permits lapse `permitLifeDays` (180) after issue or after the last passed inspection.
- Weekly reports are sent by staff, never automatically. Unsent drafts are discarded on Wednesday.
- Operating cost is a monthly admin setting.

## Deferred / needs sign-off
- Money terms: the escrow/deposit amount and recharge markup (null and printed blank).
- An attorney should review the e-sign consent wording.
- SMS provider and the 10DLC registration needed before client texts go out.
