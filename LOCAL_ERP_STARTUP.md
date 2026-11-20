# Local ERP startup and change history

## Start the ERP

Double-click `START_ERP_LOCAL.bat` in the project folder. It starts the Vite server from `app/` on `http://127.0.0.1:5179/` and opens that address in your browser. The script uses `node.exe` directly, so PowerShell's script execution policy does not block it. If app dependencies are missing, it runs `npm.cmd ci` from `app/`.

Keep the `DOW ELEF ERP - Local Server` window open while you work. Close that window or press Ctrl+C in it to stop the server. The script reuses an existing listener on port 5179 instead of starting a duplicate server.

PyCharm also has a saved `ERP Local (Vite 5179)` run configuration under `.idea/runConfigurations/`. Select it and press Run to start the same local development server; Vite hot reload updates the browser when source files are saved.

## Saved application state

The ERP's current prototype stores shipment and workflow state in browser `localStorage`. It remains available after closing and reopening the app in the same browser profile at the same address. Edge and the Codex in-app browser have separate browser storage, and clearing browser data can remove this state. The project handoff notes describe this as a browser-backed prototype, not a central production database.

## Track code changes

The local Git repository at this folder tracks code history on branch `main`. Use `git status` to see uncommitted changes and `git log --oneline` to review saved checkpoints. Code history does not contain browser `localStorage` records or uploaded runtime data. Do not push or publish the local changes unless requested.
