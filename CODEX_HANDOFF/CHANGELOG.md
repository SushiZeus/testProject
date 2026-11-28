# Project change log

## 2026-11-28 · Air file acknowledgement

- Changed the Air shipment Accept File acknowledgement to assign the Operations Clerk coordination with the Permits Clerk and follow up through completion of cargo clearance. Kept the existing wording for other transport modes.
- Saved the supplied screenshot in `CODEX_HANDOFF/incoming/` and registered it as the reference.
- Verification: TypeScript project check and `git diff --check` passed. Local source only; no external deployment.

## 2026-11-20 · Optional Port/Swissport attachments and verification form updates

- Made charge amounts the required Port Charges and Swissport Charges fields; the supporting photo/document attachment is optional. Kept payer selection, finance/cashier requests, payment panels, and waiting statuses available for amount-only requests across Operations, File Details, and Dashboard.
- Updated cargo verification questions 2 and 3, and hid container-lock/seal questions 8 and 9 for AIR and SEA LCL forms, generated reports, and printouts. Those questions are skipped during validation for those shipment types.
- No tests or build run; verification was not requested. Local source only; no Netlify deployment.

## 2026-11-20 · Persistent local ERP startup and Git checkpoint

- Added `START_ERP_LOCAL.bat` to start the app from the correct folder on port 5179, avoid PowerShell's blocked `npm.ps1` shim, reuse an existing server, and open the local page. Added `LOCAL_ERP_STARTUP.md` with startup, shutdown, browser-storage, and Git-history notes.
- Saved the PyCharm `ERP Local (Vite 5179)` configuration and updated project context so later sessions can restart the same local setup.
- Runtime state remains in each browser profile's `localStorage`; Git tracks code and project notes, not browser records or uploaded runtime data. Local app only; no Netlify deployment.

## 2026-11-19 · Remove informational and view-only banners

- Removed the executive/read-only information cards from file details and department pages.
- Removed the static permit instructions and other standalone informational callouts from File Opening and Quotations; kept the required permit controls and workflow statuses.
- Saved the two provided screenshots in `CODEX_HANDOFF/incoming/` and registered them as UI references.
- Verification: TypeScript project check and Vite production build passed. Local app only; no Netlify deployment.

## 2026-11-19 · Enforce COO review for permit fund requests

- Restricted permit and shipping-line petty-cash requests to Operations Manager approval first, COO approval second, then Finance Manager processing.
- Hid these requests from COO before the Operations Manager approves and from Finance until the COO approves; added matching action guards and a Finance notification after COO approval.
- Verification: TypeScript project check and Vite production build passed. No Netlify deployment.

## 2026-11-19 · Restrict HR and file-opening modules

- Removed Payroll navigation and blocked its routes for every role.
- Restricted driver pages, Leave Management (including history), Recruitment, Training, and Performance to HR Manager and Administrator.
- Restricted File Opening to Documentation Officer and Administrator; hid the Documents-page shortcut from other roles.
- Routed all delivery driver assignment requests to HR so big-truck requests no longer point to a restricted Transport Manager page.
- Verification: TypeScript project check and Vite production build passed. Existing outdated Browserslist, mixed-import, and large-bundle warnings remain.
- Local app only; no Netlify deployment.

## 2026-11-19 · Show operations handoff and simplify dashboard

- Added a `MOVED TO OPERATIONS` milestone to shipment status displays after declaration completion while preserving active statuses such as `WAITING FOR PERMITS`.
- Styled the handoff milestone distinctly, removed the Dashboard's `Workflow Overview` progress card, and expanded Recent Files to fill the space for non-administrator roles.
- Kept the change local to the ERP; no Netlify deployment.

## 2026-11-19 · Responsive ERP layout improvements

- Fixed the Declaration Manager workload cards to wrap long names/emails and use two-column tablet layouts, expanding to three cards only when the available workspace is wide enough. Preserved three readable workload metrics per card.
- Kept navigation drawer-based until the workspace is wide enough for a permanent sidebar; added `min-w-0` sizing to shared shell/cards, horizontally scrollable tab strips, touch-friendly table scrollers, and viewport-bounded scrollable dialogs. Added reduced-motion support.
- Preserved the provided screenshot at `incoming/responsive.png` as the layout reference.
- Verification: TypeScript project check and Vite production build passed. In the local browser, checked phone (390px), tablet landscape (1024px), and default desktop layouts; document width stayed within viewport at each tested size. Existing stale Browserslist, mixed-import, and large-bundle warnings remain; no test suite run.
- Runtime: local ERP only; no Netlify deployment.

## 2026-11-19 · Deduplicated declaration handoff statuses

- Canonicalized singular/plural legacy Permit statuses and legacy Port/Swissport payment aliases before building file status badges, preventing duplicate labels with conflicting colors. Declaration completion now writes the canonical `WAITING_FOR_PERMITS` status.
- After Declaration Done, the user receives a destination-specific notice: either the file moved to Operations or permits are pending before Operations assignment. The same handoff is recorded in file activity and sent to Operations.
- Verification: TypeScript project check and Vite production build passed. Existing stale Browserslist, mixed-import, and large-bundle warnings remain; no test suite run. Local only; no deployment.

## 2026-11-19 · Approval documents and pending actors

- Restyled assessment, invoice, and client payment proof links as clearly separated, labeled document buttons in the Tax/Wharfage and shipment charge approval panels.
- Updated approval badges and request summaries to name the pending approver or actor, including Declaration Manager, shipment-specific contact, Operations Manager, COO, Finance Manager, Cashier, and declaration clerk proof acknowledgement. File Details now lists pending actions for all active payment requests and avoids generic or stale next-step text.
- Verification: TypeScript project check and Vite production build passed. Local File Details view confirmed the distinct Tax assessment/proof links and accurate pending clerk acknowledgement message. Existing stale Browserslist, mixed-import, and large-bundle warnings remain; no test suite run.
- Runtime: local ERP only; no Netlify deployment.

## 2026-11-19 · Shipment number opens full file details

- Made the shipment file number in the Declaration file table a keyboard-accessible button that opens the same full File Details page used by Dashboard file tiles.
- Verification: opened the local ERP at `http://127.0.0.1:5179/`, selected a shipment number, and confirmed the details view displayed file status, progress, shipment details, assignments, and arrival dates. No test suite run; no deployment.

## 2026-11-19 · Persistent Python interpreter

- Configured PyCharm project/module SDK to the local `.venv` using the IDE environment tool; saved SDK configuration under `.idea/`.
- Both existing Python script paths resolve to this environment. Python 3.15.2 starts and both scripts pass syntax parsing. Credential generator still requires the separately installed `python-docx` dependency; scripts were not executed.
- Ignored local environments/bytecode and documented terminal usage in `PYTHON_ENVIRONMENT.md`. No application changes or deployment.

## 2026-11-18 · Shipment status, assignment, and assessment visibility

- Show the shipment's current status alongside active parallel payment, permit, port/Swissport, and Delivery Order statuses in the Declaration file table, while keeping Swissport and Delivery Order statuses hidden from Permits Clerks.
- Show the Declaration work owner in “Assigned To” after a user acknowledges the file, including a Declaration Manager who takes ownership, and show each uploaded tax assessment/document from its corresponding file row. The Assessment tab now includes files with uploaded assessment documents.
- Verification: TypeScript project check and Vite production build passed. Existing stale Browserslist, mixed-import, and large-bundle warnings remain; no test suite run.
- Runtime: local ERP only; no Netlify deployment.

## 2026-11-18 · Payment request follows declaration work owner

- Record the user who acknowledges starting work on a declaration file, and allow that user (Declarant or Declaration Manager) to submit Tax/Wharfage payment requests.
- Reassigning a file clears the prior work owner; legacy files without an owner retain role-based fallback access. Client-payment acknowledgement stays with the user who submitted the request.
- Verification: TypeScript project check and local Vite production build passed. Existing Browserslist, mixed-import, and bundle-size warnings remain; no tests run.
- Runtime: local ERP only; no Netlify deployment.

## 2026-11-18 · File progress through client invoicing

- Replaced the status-index calculation that returned zero for unlisted workflow states with six ordered milestones: file opened, declaration/commercial processing, operations clearance, delivery started, delivered, and client invoice issued.
- The progress bar starts when the file is opened and only reaches the invoicing milestone after delivery completion and a client invoice is attached.
- Verification: TypeScript project check and Vite production build passed. Existing Browserslist, mixed-import, and bundle-size warnings remain; no tests run.
- Published to the private Netlify site, deployment `6afda1202c030483a0d391dc` (`https://6afda1202c030483a0d391dc--dow-elef-erp-test.netlify.app/`). Netlify confirmed it is live.

## 2026-11-17 · Shipment-specific payer approval access

- Routed AIR payer choice and client proof to the Documentation Officer who opened the file (or the explicitly assigned officer); routed SEA payer choice and proof to the assigned Declarant, falling back to the request submitter if assignment is missing.
- Applied the same role/file checks to the payment panel, dashboard action queue, and payment notifications. Kept explicit legacy Contact Person assignments working.
- Verification: TypeScript project check and Vite production build passed. Existing Browserslist, mixed-import, and bundle-size warnings remain; no test suite run.
- Published to the private Netlify site, deployment `6afc547fdab5525e5c2a76e1` (`https://6afc547fdab5525e5c2a76e1--dow-elef-erp-test.netlify.app/`). Netlify confirmed it is live.

## 2026-11-16 · Complete status visibility and file movement history

- Added a combined status view on the Dashboard and File Details so a file can show its current stage alongside outstanding Tax, Wharfage, permit, Port/Swissport, and Delivery Order milestones.
- Added dashboard counts that open the files in each active status and a recent file movement feed.
- Logged same-status workflow changes (including payment approvals, permit updates, arrival dates, and operational milestones) as readable activity entries instead of recording them as no-op status changes.
- Kept Swissport and Delivery Order statuses hidden from Permits Clerks.
- Verification: TypeScript project check and Vite production build passed. Existing Browserslist, mixed-import, and bundle-size warnings remain; no tests run.
- Published to the private Netlify site, deployment `6afae9b3d3129d61be84e1c1` (`https://6afae9b3d3129d61be84e1c1--dow-elef-erp-test.netlify.app/`). Netlify confirmed the deploy is live.

## 2026-11-16 · Declaration payment approval access

- Added a contact-person dashboard queue for pending Tax/Wharfage payer selection and client payment proof, with direct file links.
- Matched payment action access to either the normalized contact ID or embedded contact record; unassigned files follow the existing all-contact notification fallback.
- Renamed positive Tax/Wharfage payment review actions to “Proceed”. Client proof still requires the declarant’s TAX PAID/WHARFAGE PAID acknowledgement; Declaration Done remains enabled only after required payments are confirmed.
- Verification: TypeScript project build and Vite production build passed. Existing warnings remain for stale Browserslist data, mixed static/dynamic imports, and the large application bundle. Netlify reports the production deploy live; unauthenticated HTTP check redirects to the site's Netlify access gate, confirming it remains private. No test suite run.
- Published to the private Netlify site: deployment `6afaddb2a9d438ec6fd81771` (`https://6afaddb2a9d438ec6fd81771--dow-elef-erp-test.netlify.app/`).

## 2026-11-16 · Deployment link refresh

- Confirmed Netlify's latest private production deployment is ready: `6af84957ce34e4f5e84431b9`. The stable production URL remains https://dow-elef-erp-test.netlify.app/.
- Refreshed current deployment links in the handoff context and deployment summary; no application code changed, so no new site deployment was needed.
- Link updates committed and pushed to `SushiZeus/testProject` on `main`.

## 2026-11-14 · Temporary operational data reset

- Published temporary Administrator-only reset control to the private test site (deployment `6af8478f8ce8e3cbed86919e`) and used it on the current browser profile.
- Cleared 2 shipment files, their embedded documents and approval history, 5 shipment/petty-cash document-store uploads, and related alerts. No petty-cash or permit requests were present. Preserved user accounts, client records, and unrelated module data; verified the dashboard shows zero files and uploads.
- Removed the temporary reset control from source and published the cleaned build as deployment `6af84957ce34e4f5e84431b9` (`https://6af84957ce34e4f5e84431b9--dow-elef-erp-test.netlify.app/`).
- Verified the stable site still shows zero shipment files and no uploads, and the User Management page no longer exposes the temporary control. Signed the Administrator test session out afterward.
- No new shipment or payment request was created; new shipment details are needed before the normal approval chain can begin.

## 2026-11-14 · Test credentials visibility

- Added a collapsible test-credentials list to the sign-in page with role labels and one-click form fill for the private test site.
- Credential values remain sourced from the existing test-account data and are not copied into handoff notes.
- Built and published the update to the private Netlify site; deployment ID: `6af838f5e6ce372977dd2a12`.

## 2026-11-14 · File-opening document uploads

- Changed document source selection from one global mode to a per-document-type choice, so existing selections and new uploads can be mixed in the same file opening.
- Document types with no matching existing upload default to the new-upload source; file inputs reset after selection so the same file can be chosen again if needed.
- TypeScript check and Vite production build passed. No tests were run.

## 2026-11-14 · Link refresh and deployment

- Rebuilt and published the current ERP updates to private Netlify production.
- Refreshed stale production access links in the handoff, deployment, access, and credential-reference documents to the current DOW ELEF ERP URL. Updated the Netlify project dashboard link.
- Verified deployment ID: `6af82b8f8599fb6bd1c44578`.
- Pushed committed ERP and access-link updates to `SushiZeus/testProject` on `main`; the branch was synchronized with `origin/main`.

## 2026-11-13 · File comments

- Added a File Comments page available from the shared navigation for every signed-in role, with file selection, comment history, and posting.
- Kept comments visible from each file detail view and added a comment count to its tab.
- Replaced blanket SEA Shipping Line comment alerts with notifications for assigned clerks, Declaration/Operations Managers, and the COO; exclude the commenter.
- Added cross-tab refresh for notification storage. File comments already refresh across same-origin tabs through the file store.
- TypeScript check and Vite production build passed. No test suite was run.
- Cross-device limitation: file/comment data remains browser-local because this app currently has no central backend/API.

## 2026-11-13 · Handoff workflow

- User confirmed that future code developments should be saved and tracked through this handoff folder and the existing local Git repository.
- Keep source edits in `app/`, record each completed task here, and make focused local commits when the change scope is clear. Do not push unless asked.

## 2026-11-13

- Added air arrival Gate-in Date handling alongside Manifest Comparison Date.
- Added staged Tax/Wharfage payment approvals: declaration clerk, Declaration Manager, Contact Person payer selection, and either client proof plus clerk acknowledgement or COO → Finance Manager → Cashier.
- Added file detail payment panels so each approver can complete their step.
- Added permit and Delivery Order role notifications; hid Swissport and Delivery status for Permits Clerks.
- Locked permit availability after a related permit or invoice upload and routed permit/shipping-line petty cash through Operations Manager first.
- Verified TypeScript check, Vite production build, and all 3 existing storage tests.
- Published and opened the private Netlify production deployment: `6af739706b7ca5d404811436`.

## Earlier project history

See the repository's Git commit history for prior code changes. This file records concise handoff summaries; it does not replace Git diffs or commits.

