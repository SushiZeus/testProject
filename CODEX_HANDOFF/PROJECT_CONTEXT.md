# DOW ELEF ERP project context

Last updated: 2026-11-29

## Project layout

- Repository root: `C:\Users\Sam\Desktop\testproject`
- ERP application: `app/`
- Application source: `app/src/`
- Main workflows: `app/src/pages/`
- Shared UI: `app/src/components/`
- Application state and notifications: `app/src/store/`
- Domain models: `app/src/types/index.ts`
- Existing tests: `app/tests/`
- User-upload holding area: `CODEX_HANDOFF/incoming/`

The app is a React + TypeScript + Vite frontend. Its seeded/demo records and browser storage are part of the local prototype; do not treat that as a production backend. The repository has an existing Git history on branch `main`. Inspect `git status` before changes because the working tree may contain ongoing user work.

The Bank & Cash page is visible to Finance Manager, Cashier, and Administrator. It saves daily balances and a source-coded payment ledger in `localStorage` under `dowElefTreasuryV1`. User accounts and credential verifiers now live in the local SQLite database at `app/data/erp-accounts.sqlite` through the Vite account API. Other ERP data still uses browser storage; this is not a shared production backend. Back up the SQLite file with the project, and do not commit it.
Client-confirmed Swissport, Port, and Delivery Order charge payments and their proofs are also stored in this SQLite database. The app refreshes those confirmations for matching shipment files every five seconds. The full shipment file store still uses browser storage; a browser profile must already have the file to display its synchronized payment status.

## Local development and checks

Preferred startup: double-click `START_ERP_LOCAL.bat` in the repository root. This uses the correct `app/` working directory, launches Vite on port 5179, and opens the local page. It uses `node.exe` directly, avoiding the PowerShell `npm.ps1` execution-policy issue. A saved PyCharm configuration is in `.idea/runConfigurations/ERP_Local.xml`.

Account database support uses Node's built-in SQLite module. The current local installation is Node 26. On first launch, the API seeds existing demo accounts and writes the database file under `app/data/`. Each user can change their password through the account menu; only the Administrator can inspect credential-change history or reset passwords. Previously registered browser accounts can be imported from Account Security while signed in as Administrator.
The local login page has a collapsible test-account list. It obtains original test passwords from the local account API only while those passwords remain valid. Once a password changes or is reset, that account stays listed but the original password is hidden. Do not copy credential values into handoff notes.

Run commands manually from `app/`:

```powershell
node node_modules\vite\bin\vite.js --host 127.0.0.1 --port 5179 --strictPort
node node_modules\typescript\bin\tsc -b
node node_modules\vite\bin\vite.js build
node --test tests\storage.test.mjs
```

The local page is `http://127.0.0.1:5179/`. If the server process ends, use the root launcher or the saved PyCharm configuration. The development server supports hot reload.

## Operational workflow requirements captured from the user

- The private test-site login page has a collapsible test-credentials panel with one-click account fill; never copy the credential values into project notes.
- Air shipment arrival completion requires both Gate-in Date and Manifest Comparison Date.
- Tax and SEA Wharfage payments begin with the declaration clerk, then Declaration Manager. The Documentation Officer handles payer choice and client proof for AIR shipments; the assigned Declarant handles payer choice and client proof for SEA shipments. Explicitly assigned legacy Contact Person users remain supported.
- The person who acknowledges starting declaration work (Declarant or Declaration Manager) owns Tax/Wharfage payment-request submission for that file. Reassigning the file clears the prior work owner until the new worker acknowledges it.
- Client payment path: the shipment-specific payment contact uploads proof; the declaration clerk verifies and acknowledges with TAX PAID or WHARFAGE PAID.
- Office payment path: COO, Finance Manager, then Cashier.
- Shipments requiring permits notify Permits Clerks. Shipments requiring a Delivery Order notify Shipping Line Clerks.
- During file opening, choose existing versus new upload independently for each selected document type; a previous upload for one type must not block uploads for other types.
- Permits Clerks should not see Swissport or Delivery status tabs/status labels.
- Swissport and Port Charges submissions require an amount; a supporting photo/document attachment is optional. Payment panels and status tracking must remain available when no attachment is provided.
- The assigned Operations Clerk must record “Additional charges” or “No additional charges” for every Operations file. AIR choices are Swissport and Customs Warehouse Rent; SEA LCL choices are Port Charges and Customs Warehouse Rent; SEA FCL choices are Port Charges, Demurrage, and Customs Warehouse Rent. Each selected request follows contact payer selection, Operations Manager, COO, Finance Manager/Cashier, and final assigned Operations Clerk payment confirmation after proof is available.
- Shipment charge payments reported by a Contact Person, Finance Manager, or Cashier remain pending until the assigned Operations Clerk selects “Payments Confirmed” after reviewing proof. Tax/Wharfage and permit payment confirmation stay with their existing department workflows.
- Cargo verification questions 8 and 9 are container-only and are omitted for AIR and SEA LCL shipments. Question 2 checks seal/package integrity; question 3 checks cargo quantity or reference discrepancies.
- A permit's Available/Not available choice locks after its permit document or invoice is uploaded. A not-available permit may receive its issued document after invoice payment.
- Petty cash requests from Operations Clerks, Permits Clerks, and Shipping Line Clerks go to Operations Manager → COO → Finance Manager. Finance Manager is the final approver; the existing cashier payment execution stage may follow where configured.
- Leave requests go through Operations Manager → HR, with HR as final approver. Operations Managers see only leave requests assigned to them for first review; HR sees requests after Operations Manager review and can issue the final approval.
- The single **Requests** navigation module combines petty cash approval/payment handling, the request tracker (including file-linked and general cash requests), and employee loan applications/approval/repayment tracking. Keep all three tabs available within this module and retain legacy routes as aliases into it.
- For Tax/Wharfage client payments, after the contact reports payment the status must say “Awaiting confirmation by Declarant.” The assigned/work-owning Declarant and Declaration Managers both can confirm. Confirmation sets the payment flag and advances the status; keep the dashboard action ribbon and popup notification targeted to those reviewers.
- The Dashboard action list must expose a green **TAX REFLECTED** action for pending client-tax confirmation. Clicking it records the Declarant/Declaration Manager confirmation and updates status directly; on AIR this becomes `TAXES_PAID`, while SEA can continue to its outstanding Wharfage stage.
- All signed-in roles can access the File Comments page and comment on a shipment file. Comment alerts are limited to assigned clerks, Declaration/Operations Managers, and the COO; do not notify all Shipping Line Clerks by default.
- Comment and file state currently use browser `localStorage`. Tabs on the same browser profile can synchronize updates, but different devices do not share a central comment store without a backend/API.
- Petty-cash fund requests are tracked per requester in the “My Request Tracker” module with a current approval stage, retained approval comments, and request discussion comments. A request created from a shipment row is fixed to that shipment; the general Request Cash form may link an optional shipment or remain general.
- For SEA FCL files, the Shipping Line Clerk records whether demurrage applies and, if applicable, creates its file-linked payment request. Operations must still confirm all associated payments before marking Operations Completed. The Operations Clerk's additional-charge choices do not include demurrage.
- Shipping Line Clerks upload the Delivery Order with its expiry date and may separately upload a Drop Off document with its expiry date. Both accept common document and photo formats.

## Latest verified deployment

- Private production URL: https://dow-elef-erp-test.netlify.app/
- Verified deployment URL: https://6af84957ce34e4f5e84431b9--dow-elef-erp-test.netlify.app/
- Deployment date: 2026-11-14
- Later changes are local source changes unless the user explicitly asks to publish; the user has authorized commits and pushes to `SushiZeus/testProject` on `main`. Do not deploy to Netlify for local development updates.
- Latest checked build: TypeScript project check passed; Vite production build passed.
- Existing storage checks: 3 passed, 0 failed (`node --test tests\storage.test.mjs`).
- Netlify access is private. The user's 2026-11-13 approval covered publishing seeded test credentials to this private site only. It does not authorize exposing the site, changing access controls, or publishing real credentials or unrelated private data.

## Handling future uploads

When a relevant attachment is available locally, save a copy in `CODEX_HANDOFF/incoming/` and record its filename, date, and purpose in `UPLOAD_REGISTER.md`. Keep original filenames where practical. If it is a large code archive, inspect it before extraction and avoid overwriting the live `app/` tree; use a dated subfolder under `incoming/` for review. If the attachment is only available in the chat and cannot be copied through the workspace, note that in the register and ask the user to place it in the folder only when continued local access is needed.

