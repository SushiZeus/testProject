# Code review and improvements

Reviewed on 11 November 2026.

## Scope and existing work

This first pass inspected the application structure, entry point, authentication,
notification and workflow stores, file creation, reports, shared storage, and sample
initialization. A TypeScript build and repository-wide source lint scan were run.
This is not a completed line-by-line review of every module or a browser workflow test.
Existing uncommitted work was preserved.

## Changes

- Fixed empty Radix Select option values in file-opening, declaration and operations
  petty cash dialogs. General requests still persist without a file ID.
- Preserved existing asset, inventory and claim records when the sample-data marker
  is missing. Initialization now fills only absent stores.
- Validated shared-storage payloads and timestamps, reused the same write timestamp,
  and handled localStorage clear events without reacting to other storage areas.
- Rejected infinite and non-finite petty cash amounts at the store boundary.
- Removed nested React hook calls from driver and permit selectors, and from the
  asynchronous shipment-comment notification callback.
- Moved the reports access guard after its hooks so hook order stays consistent.
- Added three automated storage regression tests. Run from app with
  `node --test tests/storage.test.mjs`.

## Remaining priorities

1. Authentication uses bundled demo credentials and localStorage, including persisted
   user roles. Real deployment needs server authentication, password hashing, and
   server authorization; browser permissions alone cannot enforce access.
2. Browser-local records do not provide shared multi-user persistence across computers.
   A backend database, document storage, and migration strategy are needed.
3. Reports generate random efficiency scores and aggregate financial amounts across
   currencies. Define measurable performance metrics and currency-aware totals before
   using these figures for decisions.
4. The initial lint baseline contained 173 errors and four warnings, including 88
   explicit-any findings, 40 switch-case declaration findings and 11 hook violations.
   The 11 hook call/order violations were addressed. The full remaining lint backlog
   has not been resolved. JSON scan results are in outputs.
5. The production bundle is approximately 1.8 MB before gzip. Page-level lazy loading
   and separating spreadsheet/chart dependencies would reduce initial loading cost.
6. Document URLs, data migrations, approval transitions, role access, payroll and loan
   calculations still need deeper workflow-specific verification.

## Validation

- Initial TypeScript compilation passed.
- Three storage regression tests passed.
- Production bundling passed, with bundle-size and mixed-import warnings.
- A final TypeScript compilation and full lint scan were run after the hook fixes;
  consult the accompanying task response for their results.
- No browser interaction or deployment was performed.
