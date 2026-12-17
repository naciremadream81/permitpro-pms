# Handoff: Permit Detail workspace (tabs + readiness rail) with dark mode

## Overview
A redesign of `/permits/[id]` (`app/permits/[id]/page.tsx`, `permit-detail-client.tsx`). It replaces the current single long scroll of eight stacked sections with:
- a **tabbed main column** (Overview, Checklist, Review, Documents, Activity), and
- a **sticky right-hand "readiness rail"**. The rail always shows readiness to submit, the live blocker list, and the primary action for the current **role × stage**.

It also adds a user-facing **light/dark theme toggle** in the band header, built on the existing `.dark` token set in `app/globals.css`.

## About the design files
The files in this bundle are **design references created in HTML**: prototypes that show the intended look and behavior. They are not production code to copy. Recreate them in the existing Next.js + Tailwind codebase using its established patterns: token classes (`bg-canvas`, `text-ink`, `bg-surface`, `border-border`, `bg-status-*`, and so on), the existing `components/ui` primitives (`button.tsx`, `badge.tsx`/`StatusBadge`, `card.tsx`), and `components/layout/band-header.tsx`.

## Fidelity
- `Permit Detail Mock v4.dc.html` is the **current high-fidelity reference**: v2's behavior on the **Industry** design system (see v2 decision 5). `Permit Detail Mock v2.dc.html` has the same behavior in Organic. It shows desktop (1280) and mobile (390) side by side, restyled on the **Organic** design system, and adds the Assembling stage, admin overrides, the Inspections tab and the mobile flow. The sections below marked **v2** supersede anything earlier in this file.
- `Permit Detail Mock.dc.html` (v1) is kept for layout history. It is **high-fidelity**. It uses the real token values from `app/globals.css` (light and `.dark`) and Plus Jakarta Sans. Match its layout, spacing, type and states, mapped onto the existing Tailwind tokens.
- `Permit Pro Wireframes.dc.html` is **low-fidelity**. It holds the exploration history. Options 3a, 4a–4d and 5a/5b are the approved direction. Use them for the rail-by-stage content (including the issued/fieldwork and contractor-detail variants), not for styling.

---

## Screen: Permit detail

### Layout
- **Band header** (existing component): height 56px, `bg-band`, horizontal padding 24px. Left to right:
  - Wordmark: 800, 17px, tracking −0.02em.
  - Nav: 13px/500. The active link uses `text-band-foreground` with a 2px bottom border. Inactive links use `text-band-dim`. Gap is `clamp(12px,1.6vw,22px)`. The nav scrolls horizontally instead of clipping.
  - Right cluster, gap 12px:
    - *Mock only:* a role switcher (Coordinator | Reviewer). **Do not ship it.** Role comes from the session.
    - **Theme toggle** (ship it): 34×34, radius 6, 1px `band-dim` border, transparent background. Lucide `sun` shows in dark mode and `moon` in light mode, at 16px, stroke 2.
    - Avatar: 32px circle, initials 12px/700.
- **Main**: `max-width:1280px`, centered, padding 20px 24px 48px, vertical gap 18px.
  1. **Breadcrumb**: 12px, `text-muted`, reading `Permits / PERMIT-2026-0142`.
  2. **Title block**: flex, space-between, wraps, bottom-aligned, with a 2px `ink` bottom rule and 14px padding-bottom.
     - Left: H1 at 800, 26px/1.15, tracking −0.02em. Below it a meta line at 13px `muted`: `address · permit type · jurisdiction (CODE)`.
     - Right (`flex:none`, gap 8px): the stage chip and the billing chip.
  3. **Body grid**: `grid-template-columns: minmax(0,1fr) 300px`, gap 28px, `align-items:start`.
- **Below about 900px** (not built in the mock; follows the wireframes 1c/3a mobile): stack to one column. The rail becomes a collapsible summary strip under the title (stage chip, `67% ▾`, "N blockers"). The primary and secondary actions pin to the bottom of the viewport.

### Tabs (main column)
- Tablist: flex, gap 24px, `overflow-x:auto; overflow-y:hidden`. The 1px bottom line is drawn with `box-shadow: inset 0 -1px 0 var(--border)`.
- Tab: 13px/600, padding 10px 0, no wrapping.
  - Active: `text-ink` and `box-shadow: inset 0 -2px 0 var(--ink)`.
  - Inactive: `text-muted`.
  - Count: 11px/500 `muted`. Checklist shows `{pct}%`. Review shows the number of open comments (hidden at 0). Documents shows the document count.
- Use `role="tablist"`/`role="tab"`, arrow-key navigation and `aria-selected`. Keep the tab in the URL (`?tab=checklist`) so links from the Board and Review Queue can deep-link.
- **Default tab by stage/role:**

  | Stage / role | Default tab |
  |---|---|
  | Assembling (coordinator) | Checklist |
  | In review (reviewer) | Review |
  | Issued | Overview |

  *(The mock defaults to Checklist.)*

#### Overview tab
- Facts grid: `repeat(auto-fit,minmax(220px,1fr))`, gap 18px 28px.
- Each cell: a label (10px/700, uppercase, 0.14em tracking, `muted`), then the value (14px), with a 1px `border` bottom rule and 10px padding-bottom.
- Empty values use `muted` text, e.g. "Not assigned".
- Jurisdiction notes: a paragraph at 14px/1.55, max width 68ch.
- Inline edit behavior is **unchanged from today**: one field at a time, a ghost Edit button, Save/Cancel.

#### Checklist tab
- **Header row**:
  - `COUNTY CHECKLIST` at 800, 13px, uppercase, 0.08em.
  - `{done} of {total} complete` at 13px `muted`.
  - Secondary button **Regenerate** on the right, 32px tall.
- **Progress bar**: 6px tall, radius 3, track `surface-inset`, fill `status-success`, `transition: width .3s`.
- **List**: 2px `ink` top rule. Each row is a grid `minmax(0,1fr) auto auto`, gap 14px, padding 12px 4px, with a 1px `border` bottom and a hover background of `surface-inset`.
  - **Column 1**:
    - Item name at 14px/600.
    - Below it a wrapping row: category (12px `muted`), outlined marks, and the linked filename (12px link).
    - Outlined marks: **REQUIRED** (1px `muted` border and text) and **BLOCKS GATE** (1px `urgent` border and text). Both 10px/700 uppercase, 0.08em, radius 3, padding 2px 5px.
  - **Column 2**: a solid status chip, 10.5px/700 uppercase, 0.06em, padding 5px 7px, radius 4.

    | Status | Chip colors |
    |---|---|
    | PENDING | `status-neutral` |
    | UPLOADED | `status-info` |
    | VERIFIED | `status-success` |
    | WAIVED / NOT APPLICABLE | `status-neutral` |
    | REJECTED | `status-danger` |

  - **Column 3**: a secondary button, 92px wide and 32px tall. Its label depends on status:

    | Status | Button |
    |---|---|
    | Pending | Upload (file picker; uploads and links in one step, as today) |
    | Uploaded | Verify (roles allowed by `document.verify`) |
    | Verified | Replace |
    | Waived | Restore (admin) |

  - **Waive…** (ghost button in the row): shown on optional items (not required, not gate) that aren't done, for every role. Opens a dialog with a required reason (≥ 10 chars); the item becomes WAIVED, an italic `Waived by {name}: “{reason}”` line shows under it, and the waive is logged to Activity. Required and gate items show **Override…** (admin only) instead.

  - Keep today's "Link doc…" select as a secondary affordance beside Upload when the package already has documents.
- Keep all four existing empty/blocked states (no jurisdiction, loading, no requirements, list).

#### Review tab
- **Header**: `OPEN COMMENTS · N`, with `Reviewer: {name} · assigned {date}` on the right (12px `muted`).
- **Open comments**: 2px `ink` top rule. Each row shows the comment (14px/1.5), a meta line (`who · when · on {checklist item}`, 12px `muted`), and a **Resolve** secondary button (permission `review.resolve_comment`: admin and coordinator).
- **Empty state**: "No open comments."
- **Resolved**: a `RESOLVED · N` header in `muted`, then rows at 13px `muted` with struck-through text.

#### Documents tab
- **Header**: `DOCUMENTS · N`, with **Download all as ZIP** (secondary) and **Upload** (primary).
- **Table grid**: `minmax(0,1.6fr) minmax(0,1fr) 90px 70px`. The column headers are File, Checklist item, Added and Size, styled 10px/700 uppercase 0.14em `muted`, over a 2px `ink` rule. Rows are 13px with hairline rules.
- The file cell is a link at 600 weight, ellipsized.
- Documents not linked to a checklist item show "Unlinked" in `muted`.
- Keep version tags (v2, v3…) as they are today.

#### Activity tab
- Rows use a grid `110px minmax(0,1fr)`: the timestamp in `muted`, then **actor** (600) followed by the action.
- *(Pre-existing issue from the PRD: the log is capped at 50 entries. Add "Load more" if possible.)*

Property, Tasks and AI package check still exist; they aren't drawn. Add them as more tabs (Tasks with an open count, Property, AI check) following the same tab pattern.

### Readiness rail (right column)
- `position: sticky; top: 16px`, background `surface-inset` (light `#f1f5f9`, dark `#162032`), 1px `border`, radius 8, padding 18px, vertical gap 16px.
- Three blocks, separated by a 1px `border` top rule with 14px padding-top:
  1. **Context**: a label (10px/700 uppercase 0.14em `muted`), `Your review` for reviewers or `Next action` otherwise. Below it a subline at 13px/1.5 (see the state table).
  2. **Readiness**:
     - Label `READINESS TO SUBMIT`.
     - A big number: `{pct}%` at 800, 36px/1, tracking −0.03em, next to `{done}/{total} items` in 12px `muted`.
     - The same 6px progress bar.
     - Then the **check list** (13px/1.4, gap 6px), each line a 12px-wide mark column plus text:
       - ✕ + `urgent`: each gate item not done, as `{name} — blocks gate`.
       - ✕ + `urgent`: each required non-gate item not done, as `{name} not verified`.
       - ! + `warning`: open comments, as `N open review comment(s)`.
       - ✓ + `ink`: satisfied conditions, e.g. `Jurisdiction linked · {name}`.
     - Blockers must come from the **same source as the server readiness check** (`lib/readiness-engine.ts`), so the rail and the 422 blocker list always agree.
  3. **Actions**: full-width buttons 38px tall, radius 6, gap 8px.
     - Secondary: `surface` background, 1px `border`, 13px/600.
     - Primary: `accent` background, `accent-foreground` text, 13px/700.
     - Disabled primary: opacity .45, `cursor:not-allowed`, `aria-disabled`.
     - Below the buttons, a hint line at 12px/1.45 `muted`.

### Rail state table (role × stage)
`stage` maps to the package `internalStage` plus the active review assignment status.

| Stage | Reviewer rail | Coordinator rail | Header stage chip |
|---|---|---|---|
| In review | Subline "Due {date} · N days left". Secondary **Send back**. Primary **Approve**, enabled only when blockers = 0. Hint when disabled: "Approve unlocks when all N blockers are cleared." Hint when enabled: "All items clear. Approving moves this to the coordinator's Ready to submit lane." | Subline "With reviewer {name} · due {date}". Primary **Submit to county**, disabled. Hint "Submit unlocks after review is approved." | `In review · day N` on `status-review` |
| Sent back | "You sent this back. Waiting on the coordinator." No actions. | "Returned by {reviewer}. Resolve comments and resubmit." Primary **Resubmit for review** (see open decisions). | `Sent back` on `status-danger` |
| Ready to submit | "You approved this package today." No actions. | "Review approved. Export profile: {profile}." Secondary **Preview export**. Primary **Submit to county**. Hint "Sends the package through the {profile} export profile." | `Ready to submit` on `status-success` |
| Submitted | "Submitted to {jurisdiction}." | "Submitted to {jurisdiction} today. The jurisdiction has the ball." Hint "Watch for a comment cycle on the Board." | `Submitted` on `status-info` |
| Issued / Inspections (wireframe 4c) | — | Label "Progress" with `n / m` inspections and "Next: {type} · {date}". A billing chip, secondary **Send to billing**, primary **Log inspection**. | `Inspections · day N` on `status-success` |

- **Admin** sees the union of both columns. The reviewer's Approve and Send back apply to any active assignment, per current permissions.
- **Send back** must open the existing note dialog: a textarea with **a minimum of 5 characters** before confirm is enabled. The note becomes a `ReviewComment`.
- **Approve** keeps today's server behavior: the pending docs and UPLOADED checklist items bulk-flip to VERIFIED.

### Chips (header)
Solid fill with the matching `*-foreground` text, 11px/700 uppercase, 0.06em, line-height 1.3, padding 4px 8px, radius 4, no wrapping. Billing chip: `status-neutral`, e.g. "Not sent to billing".

---

## Dark mode
- Toggle `.dark` on `<html>`. The token set already exists in `app/globals.css`; no new colors are needed.
- Persist the choice in `localStorage` (`pp-theme` = `light` | `dark` | `system`). Default to `system` using `prefers-color-scheme`. Set the class in an inline script before hydration to avoid a flash.
- Toggle placement: the band header, right cluster, before the avatar. Label it with `aria-label="Toggle dark mode"`.
- Remove any hard-coded colors so every surface reads from tokens. In the mock, chips, rail, bars and focus rings all flip correctly through tokens alone.
- Honor `prefers-reduced-motion`: the mock's only transitions are a 0.2s background/color change on theme switch and a 0.3s width change on the progress bars.

## Interactions & behavior
- Clicking a tab switches the panel instantly, with no animation, and updates `?tab=`.
- Checklist actions update the row chip, the readiness %, both progress bars, the rail check list and the Checklist tab count optimistically. Roll back on API error with an inline error on the row.
- Resolving a comment updates the Review tab count and the rail's "!" line. When blockers reach 0, the reviewer's Approve enables.
- Approve and Submit update the stage chip and the rail content in place. Log to Activity as today.
- Focus: `:focus-visible` shows a 2px `focus-ring` outline with a 2px offset on every button, tab and link.
- Hover: rows and secondary buttons get a `surface-inset` background.

## State
- Server: package (with customer, contractor, jurisdiction), checklist items, review assignment(s) and comments, documents and activity, as fetched today.
- Client: `tab` (URL param), `theme` (localStorage and the html class). Mutations follow the existing endpoints:
  - `POST /api/permits/{id}/review` for assign, start, approve and send back
  - `POST /api/permits/{id}/submit`
  - checklist and document endpoints
- Derived (put it in one hook, e.g. `usePackageReadiness`): `doneCount`, `total`, `pct`, `blockers[]`, `warnings[]`, `canApprove`, `canSubmit`, `railVariant`.

## v2 decisions (settled)

### 1. Send to review: coordinator permission
- Add `review.send_to_review: ['admin', 'coordinator']` to `lib/permissions.ts`. Keep `review.assign_reviewer` admin-only for picking a non-default reviewer.
- New pre-review stage **Assembling**. Rail primary **Send to review**, disabled while any gate item is open (not Verified, Waived or Overridden). Subline: `Reviewer: {name} ({jurisdiction} default)`.
- Needs a default reviewer per jurisdiction (`Jurisdiction.defaultReviewerId`). Endpoint: `POST /api/permits/{id}/review` with `action: 'send'`, which creates the assignment with the default reviewer.
- **Resubmit for review** (Sent back stage) uses the same permission and reopens the existing assignment.

### 2. Blocker overrides: admin, with reason, any blocker
- Admin only (`override_readiness: ['admin']`, unchanged). Any blocker can be overridden: gate items, required items and the open-comments blocker.
- Entry points: an **Override** ghost button on each rail blocker line, and **Override…** on each open required/gate checklist row. Mobile: the same on the summary strip and item cards.
- Dialog: "Override blocker", target named in the body, **Reason** textarea, **minimum 10 characters**, confirm **Override**.
- Result: item status `OVERRIDDEN` (outline tag), counts as done for readiness, shows `Overridden by {name}: "{reason}"` under the row. The rail keeps a muted ✓ line `{name} · overridden`. Uploading a file later clears the override.
- Data: `ReadinessOverride { id, packageId, target ('checklist_item' | 'open_comments'), checklistItemId?, reason, createdById, createdAt, revokedAt? }`. `lib/readiness-engine.ts` must skip overridden targets so the rail and the server 422 list stay in agreement. Log each override to Activity.

### 3. Inspections: new data model
```
Inspection {
  id, packageId,
  type            // enum per jurisdiction: Footing, Underground plumbing, Framing, Rough electrical, Insulation, Final…
  scheduledDate?  // null = not scheduled
  inspectorName?  // free text (jurisdiction staff, not a user)
  result          // SCHEDULED | NOT_SCHEDULED | PASS | FAIL | PARTIAL
  notes?
  attachments     // Document[] via InspectionAttachment (photos)
  createdById, updatedAt
}
```
- Rows are seeded from the jurisdiction's required inspection list when the permit is issued.
- **Source of inspection types**: each jurisdiction's published list — the county BOCC website for unincorporated county permits, or the city building department for permits inside city limits. Store it as `JurisdictionInspectionType { jurisdictionId, name, sortOrder, sourceUrl, lastVerifiedAt }`, entered by an admin from that site. `sourceUrl` links back to the published page; `lastVerifiedAt` shows when someone last checked it. Editing the list does not change inspections already seeded on issued permits.
- **Inspections tab** (Issued stage only, placed after Overview, count `passed/total`): each row shows type, `{date} · {inspector}` or "Not scheduled", notes, a photo-count link, and a result tag (Pass = sage, Partial = accent, Fail = outline, Scheduled/Not scheduled = neutral).
- **Rail (Issued)**: label "Inspections", subline `Permit issued {date} · {permit number}`, Progress `n / m passed` with bar, `Next: {type} · {date} · {inspector}`. Secondary **Send to billing** (hidden once sent), primary **Log inspection**.
- **Log inspection** dialog targets the next Scheduled (else first Not scheduled) inspection: result segmented control (Pass / Partial / Fail), **Attach photos**, optional notes. Endpoint: `PATCH /api/permits/{id}/inspections/{inspectionId}`.

### 4. Mobile (below ~900px)
Built in the v2 mock at 390px.
- Compact header (wordmark, 44px avatar). Title block: `{permit id} · {jurisdiction}`, H2 28px, stage + billing tags.
- **Summary strip** (card): `{pct}%` + `N blockers` (or `n/m inspections passed` when issued) with a chevron; expands to the rail blocker list. Tapping a blocker switches to Checklist and briefly highlights that item (accent-200). Tapping the comments line opens Review. Admin sees Override on each line.
- Tabs: horizontally scrolling pills, 44px tall. Documents is dropped on mobile.
- Checklist items are stacked cards: name + status tag, category and marks, override text, then action button (44px), filename and Override….
- **Pinned bottom bar**: hint line, then secondary + primary side by side, 48px tall. Same role × stage logic as the desktop rail.
- Dialogs open as bottom sheets.

### 5. Visual system: Industry (v3)
`Permit Detail Mock v4.dc.html` supersedes v2's Organic styling. Behavior is identical to v2. Load Industry's `styles.css` and use its classes: `.btn .btn-primary/.btn-secondary/.btn-ghost`, `.tag .tag-*`, `.card`, `.blueprint` + four `<i class="corner tl|tr|bl|br">`, `.seg`, `.input`, `.table`, `.dialog`.

| Role | Industry |
|---|---|
| Canvas | `--color-bg` #f2f2f3 |
| Ink / muted | `--color-text` / `--color-neutral-700` |
| Hairlines | `--color-divider` |
| Primary action | `.btn-primary` (steel `--color-accent` #5980a6), square, with registration marks on the rail CTA |
| Urgent (blockers) | `--color-accent-800` + ✕ icon. The palette is mono, so the icon carries the meaning |
| Warning (open comments) | `--color-accent-600` + triangle icon |
| Progress fill | `--color-accent` on `--color-neutral-300` track, square ends |
| Item status tags | Pending/Waived `.tag-neutral` · Uploaded `.tag-outline` · Verified `.tag-accent` · Overridden `.tag-outline` · Waived and Overridden both get an italic reason line |
| Stage tags | Assembling/Submitted neutral · In review outline · Sent back solid `--color-accent-900` on paper · Ready/Inspections accent |
| Inspection results | Pass accent · Partial/Fail outline · Scheduled/Not scheduled neutral |
| Type | Barlow Condensed headings, big numbers and buttons · Barlow body |
| Icons | Lucide, stroke 1.5 |
| Geometry | Everything square (radius 0). Cards, the rail and the primary rail button are transparent hairline frames with + corner marks. No surface fills |

- Tabs are square buttons (active = `.btn-primary`, inactive = `.btn-secondary`). Keep `role="tab"` and `aria-selected`.
- Mobile: bottom bar and sheets are square with a top hairline. Blocker tap highlight uses `--color-accent-100`.
- **No dark mode.** Industry has no dark token set.

## Jurisdiction settings (`/settings/jurisdictions`, admin only)
Reference mock: `Jurisdiction Settings Mock.dc.html`.
- **Default reviewer**: `Jurisdiction.defaultReviewerId` and an optional `backupReviewerId`, both set by an admin. **Send to review** assigns the default. If the default reviewer is marked out, it assigns the backup. If neither is set, the rail shows "Admin picks a reviewer" and coordinators can't send until an admin assigns one on the permit. The reviewer picker shows each reviewer's current queue count.
- **Required inspections**: an ordered `JurisdictionInspectionType` list, copied from the county BOCC or city building department page (`checklistSourceUrl`).
  - Admins can add, remove and reorder types. New types go in before Final.
  - **Mark verified today** sets `lastVerifiedAt`. Lists older than 60 days show a "List stale" tag.
  - Edits apply only to permits issued after the save.
- The list rail flags "No reviewer" or "List stale" per jurisdiction. Saving writes an audit entry.

## Remaining open items
- None for permit detail. Money terms (escrow, recharge markup) are deferred and tracked in the agreement handoff.

## Design tokens (from `app/globals.css`)

**Light**

| Group | Tokens |
|---|---|
| Surfaces and text | canvas `#f8fafc` · surface `#ffffff` · surface-inset `#f1f5f9` · ink `#0f172a` · muted `#64748b` · border `#e2e8f0` |
| Accent | accent `#0f172a` · accent-hover `#1e293b` · accent-foreground `#f8fafc` · focus-ring `#0369a1` |
| Signals | urgent `#dc2626` · warning `#b45309` |
| Status chips | neutral `#475569` · info `#0369a1` · success `#15803d` · danger `#b91c1c` · review `#6d28d9` (each with a near-white foreground) |
| Band | band `#0f172a` · band-foreground `#f1f5f9` · band-dim `#94a3b8` |

**Dark (`.dark`)**

| Group | Tokens |
|---|---|
| Surfaces and text | canvas `#0f172a` · surface `#1e293b` · surface-inset `#162032` · ink `#f1f5f9` · muted `#94a3b8` · border `#334155` |
| Accent | accent `#38bdf8` · accent-foreground `#0c1929` · focus-ring `#38bdf8` |
| Signals | urgent `#f87171` · warning `#fbbf24` |
| Status chips | neutral `#64748b` / `#f1f5f9` · info `#0ea5e9` / `#030f1f` · success `#22c55e` / `#031209` · danger `#ef4444` / `#1c0202` · review `#8b5cf6` / `#100620` |
| Band | band `#020617` · band-foreground `#e2e8f0` · band-dim `#64748b` |

**Other values**

| Group | Values |
|---|---|
| Type | Plus Jakarta Sans (`--font-jakarta`), tabular numerals throughout. Sizes used: 36 / 26 / 17 / 14 / 13 / 12 / 11 / 10.5 / 10. Weights: 500 / 600 / 700 / 800. |
| Radius | 3 (marks) · 4 (chips) · 6 (buttons, toggle) · 8 (rail) |
| Spacing | 4 · 6 · 8 · 10 · 12 · 14 · 16 · 18 · 20 · 24 · 28 |
| Shadows | none |
| Rules | 2px `ink` for section and title frames · 1px `border` for row hairlines |

## Assets
No images. Icons are Lucide `sun` and `moon` (already a dependency via `lucide-react`).

## Files
- `Jurisdiction Settings Mock.dc.html`: default reviewer and required inspections per jurisdiction.
- `Permit Detail Mock v4.dc.html`: the current hi-fi reference (Industry, desktop + mobile).
- `Permit Detail Mock v2.dc.html`: the same behavior in Organic. Use the Mock controls strip to switch role (Coordinator / Reviewer / Admin) and stage (Assembling → Issued). Try: as Admin, override the site plan, then Send to review; as Reviewer, Send back; at Issued, Log inspection. Reset data restores the seed.
- `Permit Detail Mock.dc.html` (v1): the earlier hi-fi reference. Open it in a browser. Use the header toggle to switch theme and the Coordinator/Reviewer switch to see both rails, then click through checklist actions, comment resolves, Approve and Submit.
- `Permit Pro Wireframes.dc.html`: lo-fi exploration. The approved options are 3a, 4a–4d and 5a/5b. Mobile references are in 1c and 3a.
- `support.js`: the runtime needed to open the `.dc.html` files locally.
