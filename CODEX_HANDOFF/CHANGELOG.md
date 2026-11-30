# Project change log

## 2026-11-30 · TAX REFLECTED cross-browser authorization fix

- Removed the incorrect requirement that a Declarant's local browser file ID and contact ID exactly match the shared payment record created from the Documentation Officer's browser. Shared payments are keyed by shipment number and client; the server still enforces Declarant/Manager role and the record's assigned Declarant.
- This resolves the case where the dashboard correctly displayed `TAX REFLECTED` for the assigned Declarant but the button action was rejected because different browser-local shipment IDs did not match.

## 2026-11-30 · Shared declaration tax payment status

- Added a server-backed declaration payment record in the local ERP account database. Contact Person and Documentation Officer client-tax payment reports now persist across browsers instead of only changing that user's local storage.
- Other signed-in sessions poll and apply the shared payment report, display `WAITING_FOR_DECLARANT_CONFIRMATION`, and show the pending Declarant/Declaration Manager dashboard action. Optional payment proof is stored in the shared database and available to authorized users.
- The `TAX REFLECTED` action now records the final confirmation centrally; all signed-in sessions then update the shipment to `TAXES_PAID` or the next Wharfage stage as appropriate.
- Production TypeScript/Vite build passed. Restart the local Vite server once to register the new account API endpoint and initialize its persistent SQLite table. No Netlify deployment.

## 2026-11-30 · Tax payment confirmation status persistence

- When a contact person reports client tax payment, the shipment status now changes immediately to `WAITING_FOR_DECLARANT_CONFIRMATION` while retaining the `CLIENT_PROOF_SUBMITTED` payment-flow stage for the assigned Declarant or Declaration Manager.
- Existing local shipment records with a submitted tax payment but a stale `WAITING_FOR_TAX_PAYMENT` status are migrated on load and saved back to local storage, so the corrected status persists after refresh/restart.
- The Declarant/Declaration Manager `TAX REFLECTED` action continues to mark tax payment confirmed and advances the shipment to the next tax/wharfage stage.

## 2026-11-29 · Delivery Order payment status cleanup

- Removed the Delivery Order payment pending-confirmation status from the file status list once the payment is fully confirmed and `DELIVERY ORDER PAYMENT PAID` is active.
- TypeScript and Vite production build passed. Existing bundle-size and mixed-import warnings remain.

## 2026-11-29 · Request tracker and Shipping Line expiry controls

- Added the “My Request Tracker” for each user's petty-cash requests, with current approver stage, persisted approval comments, and a discussion thread in the request detail dialog. Per-file cash requests are locked to the selected shipment; the general Request Cash form can remain unlinked or choose a shipment.
- Moved FCL demurrage selection to the Shipping Line Clerk, kept payment confirmation with the assigned Operations Clerk, and made FCL Operations completion wait for the Shipping Line demurrage decision and all selected payments.
- Added required Delivery Order expiry dates and optional Drop Off upload plus its expiry date to the Shipping Line workflow. Both uploads accept documents and photos.
- TypeScript and Vite production build passed. Existing build warnings remain for stale Browserslist data, mixed dynamic/static imports, and the large app bundle. No Netlify deployment.

## 2026-11-29 · Additional charge selection and final payment confirmation

- Added a per-file Operations Clerk decision for additional charges or none. Available options are AIR: Swissport or Customs Warehouse Rent; SEA LCL: Port Charges or Customs Warehouse Rent; SEA FCL: Port Charges or Customs Warehouse Rent. FCL demurrage selection is handled separately in the Shipping Line module. Each selected fee has a separate amount/invoice and uses the established contact-person and office approval path.
- Added a final “Payments Confirmed” action for the assigned Operations Clerk after a client/office payment is reported and proof is available. Updated shipment statuses, dashboard action tasks, accounts cost rows, local shared client-payment storage, and Operations completion gates to reflect that final confirmation.
- TypeScript check and Vite production build passed. The build retains existing large-bundle and mixed dynamic/static import warnings. No automated tests run. Local ERP source; no Netlify deployment.

## 2026-11-29 · Shipment status milestones and delivery handoff

- File status segments now show confirmed Tax, Wharfage, Port, Swissport, and Delivery Order payments, permit uploads/completion, and Release/Delivery Order uploads for Air and Sea where applicable.
- Operations completion remains visible alongside `MOVED_TO_DELIVERY` after later delivery-stage updates, and files with `operationsDoneAt` are included in the Delivery Clerk queue even if their primary status changes.
- Operations file rows now show `Moved to Delivery` alongside `Operations Completed`, while retaining any applicable Air Swissport status and suppressing duplicate badges.
- TypeScript project check and Vite production build passed. The build reports bundle-size and mixed-import warnings. The existing local ERP browser tab shows the updated Operations rows with both statuses.
- Changes are local only; no Netlify deployment or repository push.

## 2026-11-29 · Shared client charge confirmations

- Added SQLite-backed client payment confirmations and proof files for Swissport, Port, and Delivery Order charges. The contact person's Mark Paid action now saves the confirmation centrally before reporting success.
- Signed-in users refresh confirmed payments from the local service every five seconds. Matching files update their payment flow, proof link, and waiting/paid status; the proof also appears in the file's Documents tab. A contact person's previously saved paid flow with a local data-URL proof is imported when their account opens the updated app.
- Verified server access rules, proof access, a two-client status overlay, and recovery of an earlier locally saved proof. All 11 focused tests, TypeScript, Vite build, and diff checks passed. The running local endpoint returned an empty shared-payment list, so the attached Swissport example remains pending in the Operations Clerk's current browser copy until the contact person's paid record is published from their browser profile or the payment is confirmed again in the updated workflow.
- Shipment files outside these client charge payments still live in each browser profile. This change synchronizes payment confirmations for files already present in that profile; it does not replace the full shipment datastore. No Netlify deployment or repository push.

## 2026-11-29 · Restored local test sign-in list

- Restored the collapsible test-account list on the local login page. Original seeded passwords and one-click fill remain available while those passwords still authenticate against the local SQLite account database.
- After a user changes a password or an Administrator resets it, the list marks that account as changed and no longer shows its original password. Password-change history remains Administrator-only; changed passwords are never exposed by the list.
- Verification: TypeScript check, Vite build, 8 focused tests, and a live in-app browser check of the expanded list on port 5179 passed. No Netlify deployment or repository push. Existing overlapping uncommitted changes prevent a safe focused commit.

## 2026-11-29 · Local account database and Administrator credential audit

- Added a SQLite account database at `app/data/erp-accounts.sqlite` for local Vite hosting. Registration, sign-in, account edits, activation, and password changes now use the local account API. Passwords are stored as salted verifiers, and the database files are ignored by Git.
- Added Account Security for every signed-in user to change their own password. Administrators alone can view the account directory and credential change history and reset passwords. HR can still register and manage accounts but cannot view the audit or manage Administrator accounts. The login page's test-password list was temporarily removed during this step and restored in the subsequent change above.
- Added an Administrator import action for accounts previously saved in the current browser. The browser account snapshot is preserved during directory refresh, user IDs are retained where possible, and the legacy browser credential copy is removed after a successful import.
- Verification: TypeScript project build, Vite build, 8 focused account/storage/treasury checks, and diff check passed. The running local server at port 5179 returned the account API's expected sign-in-required response; no Netlify deployment or repository push.
- The database is local to this PC and must be backed up with the project. Existing browser accounts in other browser profiles require import from those profiles. This is a local development service, not a shared production backend.

## 2026-11-29 · Role accounts and Bank & Cash ledger

- Kept user registration under HR Manager and Administrator. New accounts store creator and creation date, follow their assigned role's existing navigation and access rules, and refresh across tabs in the same browser profile. Declaration/Operations assignments, role notifications, HR leave notifications, Shipping Line messages, Finance notifications, and report staff lists now read the saved user directory so newly registered staff participate. Sign-in no longer falls back to a seeded role when a managed account with that email has been reassigned. New local passwords use salted PBKDF2 verifiers; older local credentials migrate after successful sign-in.
- Added a Bank & Cash module for Finance Manager, Cashier, and Administrator. It stores daily opening and closing balances by account and currency, records deposits/manual expenses, shows the transaction history, and downloads a CSV ledger.
- Finance/Cashier payment actions for Tax, Wharfage, shipment charges, permits, and petty cash now require Bank or Cash when marked paid. Each office payment creates one keyed expense entry; repeated confirmation is rejected. Earlier paid requests with known amounts can be classified and added through the reconciliation list. The prior cashbook remains an Administrator-only historical view.
- Verification: TypeScript build, Vite production build, 6 account/storage/treasury tests, credential verifier check, and `git diff --check` passed. The local Vite server returned HTTP 200 on port 5179. No Netlify deployment or repository push.
- Records remain in each browser profile's local storage because this prototype has no shared backend. Older paid requests lacking an amount need manual reconciliation. The working tree already contained overlapping uncommitted changes, so this work is recorded here but not committed as an isolated Git change.

## 2026-11-28 · Shipment types and Swissport payment display

- Added Re-export and Post Entry to File Opening and new-client KYC, with TIN required for both. New file numbers use `REX` and `PEN`; Sea shipping-line, notification, dashboard, and petty-cash routing include the new types.
- Matched Air Swissport status and payment-panel badges to recorded payment confirmation. Unpaid requests show Waiting for Swissport Charges Payment; confirmed requests show Swissport Charges Paid and suppress stale pending-client text. Operations and Dashboard status badges wrap so the waiting label remains readable.
- Kept an existing Swissport payment decision when the Operations Clerk resubmits the same amount or adds an optional charge attachment. A paid amount cannot be changed through that form.
- The local file `IMP-AIR-2026-0003` has a Swissport payer selection but no Swissport payment confirmation or proof in this browser profile. Its Tax proof belongs to a separate request. The Swissport charge remains pending until its contact person uploads proof and selects Mark Swissport Charges PAID.
- Saved both supplied screenshots in `CODEX_HANDOFF/incoming/`. Verification: TypeScript check, Vite build, `git diff --check`, and paid/unpaid status scenarios passed. Changes are local only; no Netlify deployment.

## 2026-11-28 · Swissport payment and Operations completion

- Kept the assigned Operations Clerk's charge request and document controls available after cargo verification until Operations is completed. Submitting an Air Swissport amount now sets Waiting for Swissport Charges Payment and starts the existing contact person payer selection and approval path.
- Preserved Swissport Charges Paid as a visible Air milestone after payment, even when verification or Release Order updates the file status. Air Operations Completed now requires Swissport payment, Release Order, verification, and permit completion. Sea Operations Completed requires Release Order, Delivery Order, verification, and permit completion as requested.
- Kept any later Sea Port Charges payment request visible while the file remains in Delivery, and preserved the Delivery status when a late charge payment is confirmed. Delivery Clerk notifications now use the managed user list.
- Saved the supplied screenshot in `CODEX_HANDOFF/incoming/`. Verification: TypeScript check, Vite build, `git diff --check`, and runtime status checks passed. The local browser showed the Swissport request control and amount/optional attachment form for Air file `IMP-AIR-2026-0003` after verification; no payment request was submitted during verification. Local source only, with no Netlify deployment.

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
- Keep source edits in `app/`, record each completed task here, and make focused commits. The user authorized pushing completed updates to `SushiZeus/testProject` on `main`; do not deploy to Netlify for local development.

## 2026-11-13

- Added air arrival Gate-in Date handling alongside Manifest Comparison Date.
- Added staged Tax/Wharfage payment approvals: declaration clerk, Declaration Manager, Contact Person payer selection, and either client proof plus clerk acknowledgement or COO → Finance Manager → Cashier.
- Added file detail payment panels so each approver can complete their step.
- Added permit and Delivery Order role notifications; hid Swissport and Delivery status for Permits Clerks.
- Locked permit availability after a related permit or invoice upload and routed permit/shipping-line petty cash through Operations Manager first.
- Verified TypeScript check, Vite production build, and all 3 existing storage tests.
- Published and opened the private Netlify production deployment: `6af739706b7ca5d404811436`.

## 2026-11-30 · Cash and leave approval routes

- Routed petty cash requests from Operations Clerks, Permits Clerks, and Shipping Line Clerks through Operations Manager → COO → Finance Manager; Finance Manager remains the final approval before the existing payment execution step.
- Updated request tracker messages to show the Operations Manager and Finance Manager stages accurately, and ensured resubmitted requests return to the assigned Operations Manager.
- Routed leave requests through Operations Manager → HR, with HR as final approver. Added reviewer-specific queues, notifications, comments, and approval actions; older pending leave requests migrate into the Operations Manager stage when an active manager is available.
- Exposed Leave Management to the Operations Manager role while keeping HR history and other HR modules restricted.
- TypeScript and Vite production build passed. Local-only update, no Netlify deployment.

## 2026-11-30 · Unified Requests module

- Consolidated petty cash processing, the My Request Tracker, and employee loan applications under one **Requests** navigation module with dedicated Petty Cash, Tracker, and Employee Loans tabs.
- The combined tracker shows the user's file-linked/general petty cash requests and employee loan applications, while each request retains its existing comments, approval history, payment flow, loan repayment details, and approver actions.
- Kept legacy petty-cash/history and loan routes working as tabs inside Requests; removed separate My Request Tracker navigation and the duplicate loan panel from the Petty Cash page.
- TypeScript and Vite production build passed. No Netlify deployment was made.

## 2026-11-30 · Tax payment confirmation visibility

- When client payment proof is submitted (or legacy saved flow data already contains proof), shipment status now shows “Awaiting confirmation by Declarant” instead of “Waiting for Tax Payment.”
- Declarants assigned to or owning the declaration work and Declaration Managers both receive a dashboard action item and popup to confirm the reported Tax/Wharfage payment; the manager retains the same confirmation control.
- Confirmation updates the payment flags and file status, and the tax status no longer remains stale after payment. Removed the misleading generic Finance notification for tax stages that are assigned to another actor.
- TypeScript and Vite production build passed. Local-only change; no Netlify deployment.

## 2026-11-30 · Dashboard tax reflection action

- Added a green **TAX REFLECTED** button to the dashboard action item for client tax confirmations, available to the assigned Declarant and Declaration Manager.
- The action confirms the tax flow and payment timestamp, then moves AIR files to `TAXES_PAID` or SEA files to the remaining Wharfage stage if Wharfage is still outstanding.
- TypeScript and Vite production build passed. Local-only change; no Netlify deployment.

## Earlier project history

See the repository's Git commit history for prior code changes. This file records concise handoff summaries; it does not replace Git diffs or commits.

