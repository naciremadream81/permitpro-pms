# Handoff: Service agreement + portal intake

Reference mock: `Agreement and Intake Mock.dc.html` (staff desktop 1280 + client portal 390, shared state). Visual system: Industry (`_ds/industry-…/styles.css`), same tokens and components as the permit detail handoff. Wireframe sources: 6a (data model), 6b (Agreement tab), 6e (intake), 6h (portal).

## Scope
1. Staff **Agreement tab** on client detail: merged agreement preview, status, send.
2. **Client portal**: home, sign agreement, upload to a permit's checklist, request a new permit.
3. Staff **Intake queue**: review portal requests, approve (creates permit) or return with a note.

Out of scope: money movement, escrow amounts, recharge markup (deferred), document generator for other templates (6f), weekly reports (6i).

## Data model (from 6a)
New models are marked **new**. Existing models list only added fields.

```
Customer (exists)
  + primaryContactId, billingContactId
  + baseLocation            // city/state used for the travel radius
  + portalUsers[]           // PortalUser rows

PortalUser  (new)
  id, customerId, name, email, lastLoginAt

RateCard  (new)
  id, customerId?           // null = house default; one per customer when overridden
  mhFee, modularFee, expediteFee, revisionFee
  retainerMonthly?, retainerFilings?
  markupPct?                // deferred: nullable, prints blank
  travelPerMile, travelRadiusMiles
  // no siteBuiltFee yet: site-built shows "Not on rate card" and is priced by staff

ServiceAgreement  (new)
  id, customerId, templateId, templateVersion
  status                    // DRAFT | SENT | VIEWED | SIGNED
  mergedSnapshot            // JSON of every merge field, frozen at send
  sentAt?, sentById?, viewedAt?
  signedName?, signedAt?, signedIp?, signedPdfUrl?
  countersignedById         // staff signer, applied at send

PermitPackage (exists)
  + structureType           // SINGLE_WIDE | DOUBLE_WIDE | MODULAR | SITE_BUILT
  + stockOrPo?, parcelId?, serialNumbers[] (0–2), expedite
  + intakeSubmissionId?
  + serviceFeeSnapshot      // computed at approval; history never changes with the rate card

IntakeSubmission  (new)
  id, customerId, submittedByPortalUserId
  structureType, siteAddress, jurisdictionId, parcelId?
  stockOrPo?, serialNumbers[], expedite
  attachments[]             // { requirementKey, fileId }
  status                    // SUBMITTED | APPROVED | RETURNED
  returnNote?, reviewedById?, reviewedAt?, packageId?

Jurisdiction (exists)
  + kind                    // COUNTY | CITY
  + checklistSourceUrl      // county BOCC site or city building department
  + submissionMethod, portalUrl, primaryContact, phone, email
  + mhTargetDays, modularTargetDays, specialRequirements

Requirement (exists)
  + structureTypes[]        // filter; checklist = jurisdiction × permit type × structure type

DocumentTemplate (exists)
  + kind                    // AGREEMENT | COVER_SHEET | STATUS_REPORT | EMAIL
  + version, mergeFields[]  // client.*, rate.*, permit.*, jurisdiction.*, house.*
```

Recommendation kept from 6a: leave today's permit types (Building, Electrical…) alone and add `structureType` as its own field.

## 1. Agreement tab (staff)
Layout: client title block (H1 40px, meta line, agreement status tag right), tab row (Agreement selected), then `grid-template-columns: minmax(0,1fr) 320px`, gap 32.

**Document (left)**, `.card.blueprint`, padding 44/52, 15px/1.6:
- Kicker `Service agreement · template v{n}` and, right-aligned, `Live · updates as records change` (Draft) or `Snapshot frozen {sentAt}`.
- Merged values: `accent-100` fill, `accent-900` text, 0 4px padding.
- Null merge values: dashed `accent-700` underline, no text. They print as a blank line in the PDF.
- Fees §2 as a two-column ruled table.
- Signature row: staff signer applied at send; client line reads "awaiting signature" until signed, then the typed name in `--font-heading` 22px plus "signed electronically {date}".

**Rail (right)**:
- **Status**: four steps (Drafted, Sent, Viewed, Signed), each a 10px square: filled accent when reached, outlined when not, plus a timestamp.
- **Filled from records · n**: sources, plus an "Edit rate card" link.
- **Left blank · n**: lists null fields. Not blocking.
- Actions by status:
  - DRAFT: primary **Send for signature** + hint "Goes to {contact}'s portal and email. Sending freezes a snapshot."
  - SENT / VIEWED: "Waiting on {contact}…" + secondary **Send reminder**.
  - SIGNED: primary **Download signed PDF** + hint "Rate card edits from here on start an amendment."
  - Always available: **Download PDF** and **Print** (the current merge in Draft, the snapshot after that).

Status tag: Draft `tag-neutral`, Sent/Viewed `tag-outline`, Signed `tag-accent`.

Rules:
- Send writes `mergedSnapshot` and never re-merges it. Rate card or template edits after SIGNED create a new DRAFT agreement flagged as an amendment.
- Viewed is set the first time the portal user opens the sign screen.

## 2. Client portal (mobile first, 390)
Header 60px: back button (44×44) on sub-screens, title in `--font-heading` 20px. Body padding 18, gap 18. All controls ≥ 44px; primary buttons 48px, 16px text.

- **Home**
  - Sign banner (SENT/VIEWED): blueprint card, "Your service agreement is ready to sign.", primary **Review and sign**.
  - After signing: a one-line bordered row with a link to the signed PDF.
  - "Your permits" list: 64px rows showing `{address} · {SW|DW|Mod|SB}`, a plain-language subline, and a status tag.
  - **New permit request** (secondary). Disabled with a hint until the agreement is SIGNED (setting `portalRequiresSignature`, default on).
- **Sign**: agreement in a 300px scroll box plus a PDF link, typed full name, "I agree on behalf of {legal name}" checkbox, primary **Sign agreement** (enabled when name > 2 chars and box checked), and a note that name, time and IP are recorded.
- **Permit**: structure · jurisdiction, a status sentence, "Needed from you · n" with Upload (Photo for the HUD plate). Uploads land as `Uploaded` on the checklist; staff still Verify. Below that, "Done · n".
- **New permit request**:
  - Structure type: 2×2 buttons.
  - Site address. As the client types, a line below shows `→ {jurisdiction} · parcel {id}`.
  - Stock/PO number.
  - Serial numbers: 2 fields for double-wide, 1 for single-wide, none for modular or site-built.
  - Expedite checkbox (+ fee from rate card).
  - "You'll need · n": the requirement list for jurisdiction × structure type, each with Add. Changing the type clears the added files.
  - **Submit request** requires an address only. Afterwards a confirmation screen says requests are reviewed within one business day.

Portal status words (never internal stage names): Waiting for approval, Needs docs, In progress, In review, Issued, Returned.

## 3. Intake queue (staff)
Nav item `Intake · {count of SUBMITTED}`. Page: H1, one-line explainer, then `400px | minmax(0,1fr)`.
- **List**: blueprint card of rows showing address, `{client} · {structure}`, `{contact} · {when} · {attached} of {total} docs`, and a status tag (New `tag-sent`, Approved `tag-accent`, Returned `tag-neutral`). The selected row has an `accent-100` fill.
- **Detail**: H2 address, submitter line, and a 3-column facts grid (Jurisdiction, Parcel, Structure, Serial numbers, Stock/PO, Service fee). Below that, a documents list with Attached/Not yet tags and the checklist source.
- Retainer warning (bordered `accent-700`) when the customer's filings this month have reached the retainer count: "This filing bills {fee}."
- Actions: **Return with note** (dialog, note required), **Edit**, primary **Approve and create permit**.

Approve (one transaction):
1. Create `PermitPackage` with `structureType`, the address/parcel/jurisdiction, and a `serviceFeeSnapshot`.
2. Generate the checklist via the readiness engine, then attach the submission's files to matching requirements as `Uploaded`.
3. Set the submission to APPROVED with a `packageId`. The portal row becomes Needs docs or In progress.

Return: set the submission to RETURNED with a `returnNote`. The portal row shows Returned with the note. Nothing else is created.

Staff-entered permits use the same form from the Permits page and skip the queue.

## Derived values
- **Jurisdiction from address**: geocode, then check city limits. Inside a city → that city's building department; otherwise → the county (BOCC). The checklist source comes from `Jurisdiction.checklistSourceUrl`.
- **Service fee**: rate card fee for the structure type, plus expedite and revision rounds. Retainer customers use `Retainer n of N` until N filings in the calendar month; after that the per-unit fee applies.

## Endpoints (proposed)
- `POST /api/customers/{id}/agreement` with `action: 'send' | 'remind'`
- `GET /api/portal/agreement` and `POST /api/portal/agreement/sign` (body `{ name, agree: true }`; the server records the IP)
- `POST /api/portal/intake`
- `POST /api/portal/permits/{id}/documents`
- `POST /api/intake/{id}` with `action: 'approve' | 'return'`, `note?`
- Permissions: `agreement.send` for admin and coordinator; `intake.review` for admin and coordinator. Portal users are scoped to their customer.

## Decisions (defaults, changeable later)
- **Site-built**: no rate card fee. On approval, staff enter the service fee by hand (required field in the Intake detail when structure is Site-built); it is stored in `serviceFeeSnapshot` like any other.
- **Portal gating**: new permit requests stay locked until the agreement is SIGNED. Admin can switch this off per customer (`Customer.portalRequiresSignature`).
- **Default reviewer**: set per jurisdiction in Jurisdiction settings (see permit detail handoff).

## Deferred
- Recharge markup and expense deposit amounts (nullable, printed blank).
