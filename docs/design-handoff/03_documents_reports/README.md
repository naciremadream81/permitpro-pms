# Handoff: Document generator, weekly reports, revenue

Reference mocks (Industry system, 1280 desktop):
- `Document Generator Mock.dc.html` (wireframe 6f)
- `Weekly Reports Mock.dc.html` (6i)
- `Revenue Mock.dc.html` (6j)

Data model is in `../02_agreement_intake/README.md` (RateCard, DocumentTemplate, StatusReport, PermitPackage.serviceFeeSnapshot).

## 1. Document generator (`/documents`)
Three columns with hairline dividers: `260px | minmax(0,1fr) | 300px`.

**Left column**
- Template list: rows show the name plus a meta line (`Signable ·`, `Email ·`, and needs a permit / permit optional / client only). The selected row has an `accent-100` fill.
- Client select, then a permit select. The permit select's label says whether that template needs a permit.
- "Recent · this client": the last generated outputs.

**Center column**
- H1 with the template name, plus `v{n} · published {date} · {pages}`.
- A legend for filled and missing values.
- The merged preview in a `.card.blueprint`.

**Right column**
- Merge fields list: key in monospace, the value, and a tag (Filled `tag-accent`, Blank `tag-neutral`) or an **Add** button.
- Output buttons, a save note, and a confirmation line after output.

Merge rendering:
- Filled values: `accent-100` fill, `accent-900` text.
- Missing values: dashed `accent-700` underline showing the field's label.
- Deferred money fields (`rate.markupPct`, `rate.deposit`): dashed blank, tagged Blank, never blocking.

Rules:
- Templates that require a permit show a "Pick a permit" empty state, and every output is disabled until one is picked.
- A missing required field blocks Send for signature and Email but not PDF or Print (the field prints blank).
- **Add** opens a dialog that saves the value to its record (client, permit or rate card), not to the document. Every template picks it up.
- Send for signature appears only when `template.signable`. It goes through the agreement flow (snapshot, portal, status).
- Email templates get a primary **Send email to {contact}** button.
- Every output writes a `GeneratedDocument { customerId, packageId?, templateId, version, kind: PDF|EMAIL|PRINT|SIGNATURE, createdById, createdAt, fileUrl }` and shows up in Recent and on the client's Documents.

Templates at launch: Service agreement (signable), Job cover sheet (permit required), MH intake checklist, Modular intake checklist (permit optional), Weekly status report, Onboarding email.

## 2. Weekly reports (`/reports/weekly`)
A scheduled job drafts one `StatusReport` per customer at 11:00 PM on Sunday. Each draft is a snapshot of that customer's active permits.

Layout: H1 `Monday reports · {date}`, meta line `Drafted … · n drafts ready · n sent`, and report tabs on the right (Weekly, Pipeline, Stalled, Revenue). Below that, `340px | minmax(0,1fr)`.

**Left: batch list**
- Rows show a checkbox, client name, `n active · n overdue`, and a Draft or Sent tag.
- Checked by default when the draft has at least one active permit. Rows that are already sent are locked.
- Primary **Send N selected**. Sending also posts the report to the client portal.

**Right: preview**
- Recipient line, then **Add/Edit note**, **PDF**, **Print** and **Send now**.
- The note is edited inline above the report and shows at the top as "Note from {staff}".
- Report body:
  - Kicker and client name.
  - A four-cell summary: need action, in review, overdue, issued this week.
  - Sections, shown only when not empty: Needs your action, In jurisdiction review, Submitted this week, Inspections, Issued this week.
  - Each row: `{address} · {structure}`, then `{jurisdiction} · {detail}`, plus an Overdue tag (`accent-900` fill, reversed text) when late.
- **Overdue** means days in review are greater than `Jurisdiction.mhTargetDays` or `modularTargetDays` for that structure type.

Status words match the portal: plain language, never internal stage names.

## 3. Revenue (`/reports/revenue`, admin only)
Controls: a segmented **Actual | What-if** switch and a segmented month picker.

**Actual**
- Four stat cells: MH filings, Modular filings, Retainers (including overage), Service fees.
- Left card: "Filings by week", a stacked bar per week. MH is solid accent; modular is `accent-100` with an accent outline. The count sits above each bar.
- Right: a "By client" `.table` with columns Client, Plan (`Retainer · n of 10` or Per permit), MH, Modular, Extras (expedites and revisions), Service fees, plus a total row.
- Source: `PermitPackage.serviceFeeSnapshot` for filings in the month. The numbers must match each client's Billing tab.

**What-if**
- Sliders for MH filings, modular filings, retainer clients, expedites and operating cost. Each starts at the selected month's actuals and shows the actual value underneath.
- Result panel: net per month (56px), margin, and the change against actual.
- Line items include retainer overage and revisions held at the actual value, so on reset the net equals the actual net.
- Nothing is saved. "Reset to {month} actuals" restores the starting values.

Fee math:
- Per-permit client: MH × $250 + modular × $500 + expedites × $200 + revisions × $100, all taken from that client's rate card.
- Retainer client: $3,500 flat, plus per-unit fees for filings past 10 in the month, plus extras.
- Recharges and markup are excluded until money terms are settled.

## Decisions (defaults, changeable later)
- **Operating cost**: a monthly admin setting (`HouseSettings.monthlyOperatingCost`), used as the What-if starting value. No import.
- **Weekly reports**: never auto-send. At 10:00 AM Monday, admins get a reminder listing unsent drafts. Drafts not sent by Wednesday are discarded and regenerate next Sunday.
- **Site-built**: priced by hand at intake approval; counted under "Other" in Revenue.
