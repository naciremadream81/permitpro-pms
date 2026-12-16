# Handoff: Improvements (1–7)

Reference mock: `Improvements Mock.dc.html`. The tab row above the frame switches screens, and each screen's breadcrumb shows where it lives in the app. Visual system: Industry.

Priority: **1, 2, 4, 6, 7**. Then 3 and 5.

## Worked into the other mocks
- `Permit Detail Mock v4.dc.html` (replaces v3 as the reference):
  - **Expired credential (2):** "Contractor license & COI" is an expired shared credential. It shows as an `Expired` tag and acts as a gate blocker ("… expired Mar 1"). **Upload renewal** clears it on all 3 linked permits.
  - **Drop zone (4):** a drop zone above the checklist.
  - **Overdue (6):** in the Submitted stage, an "Overdue · day 12 of 10" tag plus a **Log a follow-up call** action.
  - **Lapse date (1):** in the Issued stage, the lapse date under inspection progress.
- `Agreement and Intake Mock.dc.html`:
  - **Signing (7):** portal signing now needs the emailed 6-digit code and the separate e-sign consent box.
  - **Texts (3):** a "Text me permit updates" opt-in on portal home records `smsConsentAt`.
- `Weekly Reports Mock.dc.html`:
  - **Lapsing soon (1):** a "Lapsing soon" section at the top (Sunshine).
  - **Expiring credential (2):** under Needs your action (Ridge Modular).
- Board filters (5) and review times (6) live only in `Improvements Mock.dc.html`.

## 1. Permit expiration (priority) · Reports / Expiring permits
- New field `Jurisdiction.permitLifeDays` (default 180).
- `PermitPackage.lapsesAt` = (last passed inspection, or the issue date if none) + `permitLifeDays`. Recompute it whenever an inspection result is saved.
- Screen:
  - Four stat cells: Lapsed, ≤ 30 days, 31–90 days, Actions taken.
  - Table with columns Permit, Jurisdiction, Clock started, Lapses, Time left. Time left ≤ 30 days or lapsed uses an `accent-900` fill tag; otherwise `tag-outline`.
  - Row actions: **Schedule inspection** (opens the inspection form) and **Request extension** (drafts a letter from a new `EXTENSION_REQUEST` document template). Either one is logged to permit Activity.
- Also show the warning on:
  - Permit detail: a rail warning, not a blocker.
  - The board card: a "Lapses ≤ 30d" flag.
  - The weekly report: a new "Lapsing soon" section.
- Daily coordinator digest.

## 2. Expiring documents (priority) · Contractors / Expiring documents
- `CredentialDocument { id, holderType: CUSTOMER|INSTALLER|CONTRACTOR, holderId, kind, fileId, expiresAt, renewalRequestedAt? }`.
- Checklist items that need a credential (installer license, installer COI, contractor license, workers' comp exemption) link to the holder's current credential instead of a fresh upload.
- Timeline:
  - 60 days out: listed on this screen and on the holder's record.
  - 30 days out: a renewal request goes by email, and to the portal if the holder is a client.
  - Expired: a **blocker** on every active permit that uses it. Admin override still applies.
- Row actions: **Request renewal** (becomes "Requested today") and **Upload renewal**, which sets the new file and date and clears the blockers on all linked permits.

## 3. Client notifications · Customers / {client} / Notifications
- Per-client matrix of event × channel (Email, Text). Events: documents needed, request returned, sent to the jurisdiction, revisions requested, permit issued, inspection scheduled, inspection failed, permit lapsing, document expiring.
- Selecting an event shows the text and email subject preview.
- Texting needs `PortalUser.smsConsentAt`. Without it, every text box is disabled. Replying STOP clears the consent.
- Texts are held between 8 PM and 8 AM.
- Messages link to the portal and never attach files.
- Recipients: the primary contact; invoices also go to the billing contact.

## 4. Auto-match uploads (priority) · Permit / Documents / Drop files
- After a multi-file drop, each file gets a suggested checklist item and a confidence level:
  - **High** (`tag-accent`): a file-name keyword, or a confident text match.
  - **Check** (`tag-outline`): a partial text match, or the target item is already verified and would be replaced.
  - **None** (`tag-neutral`): goes to Unsorted.
- Signals, in order: file name keywords, extracted PDF text, and photo classification (HUD data plate).
- The staff member can change any match with the select (the row then shows "Manual"). Nothing is attached until **Attach N files** is pressed.
- Matched files land as `Uploaded`, and staff still Verify. Unmatched files go to an Unsorted list on the Documents tab.
- The same matcher runs on portal uploads, where the client confirms the match.

## 5. Board filters · Board
- Filter bar: jurisdiction select, structure segmented control (All, SW, DW, Mod, SB), "Overdue in review", "Lapses within 30 days", and Clear.
- Cards show `client · structure · jurisdiction` plus the flag tags.
- Filters are kept in the URL query.

## 6. Review times (priority) · Reports / Review times
- Days in review = submission to the jurisdiction's first answer (issued or revisions requested), over the last 90 days, grouped by jurisdiction and structure.
- Columns: a bar showing the median against a target tick, On time %, Filings, and Late now. The bar uses `accent` when within target and `accent-900` when past.
- A **Set target to {median}** suggestion appears when the median runs 2 or more days over the target across 5 or more filings. Accepting it updates `Jurisdiction.mhTargetDays` or `modularTargetDays`, which feed the Overdue tag everywhere.

## 7. Electronic signatures (priority) · Settings / Electronic signatures
- Recommended: the **built-in** signing flow, already in the portal mock, with two additions:
  1. A 6-digit email code before signing.
  2. A separate e-sign consent checkbox, logged with its own timestamp.
- Each signature produces a certificate page appended to the PDF. It records the document hash (SHA-256), signer, verified email and code time, consent time, signed time, IP address, browser, and the countersigner.
- A signing service is the alternative. The screen compares where the client signs, the identity check, who holds the audit record, cost, and build effort.
- Have an attorney confirm the consent wording before launch.
