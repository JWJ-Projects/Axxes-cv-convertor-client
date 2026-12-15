# Axxes CV converter client

A Vue 3 + TypeScript dashboard for the Axxes CV converter API, including the
`19-broad-spectrum-bug-security-check` branch endpoints.

## Run locally

```sh
npm install
npm run dev
```

Start the Python backend separately from its repository, for example:

```sh
pipenv run uvicorn components.dashboard_server.api:app --host 127.0.0.1 --port 8000
```

The frontend defaults to `/api`. Vite forwards these requests to
`http://127.0.0.1:8000`, avoiding cross-origin browser requests. To change the
backend address, copy `.env.example` to `.env.local`, change `API_PROXY_TARGET`,
and restart Vite. Older backend versions use `dashboard-server` rather than
`dashboard_server`; use the startup command appropriate to your checkout.

Enter the backend's user, publisher and administrator tokens in **Connection**.
Tokens stay in browser memory and disappear on reload; they are not saved to
local storage, included in activity logs, or embedded in the build. Only enter
tokens for a backend you trust. Use HTTPS for non-local connections.

## Workflow and endpoints

| Action | Endpoint | Token |
| --- | --- | --- |
| Refresh inputs | `GET /input_cvs` | user |
| Upload PDF | `POST /input_cvs` (multipart field `file`) | publisher |
| Start conversion | `POST /input_cvs/{cv_id}?extract=true/false` | publisher |
| Check/download job | `GET /jobs/{job_id}?format=pdf/json` | publisher |
| Refresh outputs | `GET /output_cvs` | user |
| Delete all inputs | `DELETE /input_cvs` | administrator |
| Delete all published outputs | `DELETE /output_cvs` | administrator |

1. Upload a PDF (backend limits: 100,000 bytes and three pages).
2. Refresh the input library and select a filename.
3. Start conversion. Extraction is enabled by default for new uploads and needs
   the backend GPU/runtime. Disable it only when cached extraction exists.
4. Check the returned job ID. Running jobs show a status; completed jobs download
   the selected PDF or JSON. Checks are manual, not automatic polling.
5. Refresh output metadata after completion. The metadata API is not a download
   endpoint; downloads require a job ID.

Deletion always asks for confirmation. The backend's output deletion only removes
published PDFs and metadata, not job artifacts. Job history in this frontend is
session-only; restarting the backend can also lose its in-memory job tracking.
Generated CVs still require human review.

## Validation

```sh
npm test
npm run type-check
npm run build
```

## Deployment

`npm run build` produces `dist/`. Serve it behind a reverse proxy forwarding
`/api/*` to the backend with the `/api` prefix removed. Vite's development proxy
is not part of the production build. Alternatively, enter an absolute API base
URL in Connection and configure backend CORS to allow the frontend origin and
its three custom token headers. A static preview alone does not provide `/api`.
