# Shopline agent handoff

Shopline is a job-management app for a one- or two-mechanic shop. The mechanic works from a desktop or phone. Customers use a private job link to review work, decide on quotes, and send messages without an account.

## Where to work

- Use this checkout at `~/Projects/shopline`. At the December 2026 handoff, `main` was at `2321a03`, with substantial V1 work still modified or untracked. Start with `git status --short --branch`. Preserve the working tree, especially `server/`, migrations, and tests. Inspect generated artifacts such as `server/target/` before staging files.
- Mechanic UI and intake: `app/page.tsx`. Shared job workflows: `app/job-portal.tsx`. Customer entry: `app/customer/page.tsx`. Invitations and recovery: `app/account/page.tsx`.
- Axum entry point, auth, dashboard, jobs and services: `server/src/main.rs`. Customer access, decisions, billing and related routes: `server/src/portal.rs`. Private media: `server/src/media.rs`.
- PostgreSQL is the application database. Versioned SQL lives in `server/migrations/` and runs at API startup. D1/Drizzle files and the latter part of the README belong to the frontend starter.
- Notification delivery: `notifications/worker.py` (Postgres outbox, SMTP and Twilio). Deployment templates: `deploy/kubernetes/`. The first sections of `README.md` cover Shopline setup and release.

## Product rules to preserve

- A job may start with several separate customer requests and zero services. Creating a service from a request prefills its wording. Once linked, show its status in the intake section and prevent duplicate creation, including retries. Discovered services may stand alone.
- Count distinct waiting requests in the dashboard banner and waiting jobs in the filter. Two requests on one job should read as two requests and one job. A discovered service awaiting approval also makes its job appear in the waiting view.
- A mechanic can authorize requested work directly. Customer approval or decline applies to a particular proposal version and price. Keep the recorded decision immutable. Declining leaves room to revise the service. Portal decisions record their source; mechanics may record phone, in-person or chat authorization.
- Messages belong to the job. A chat reply does not automatically authorize a proposal. Opening the mechanic conversation marks customer messages read. Only mechanics publish service updates and photos.
- Draft invoices draw from completed services. Apply optional sales tax at invoicing, preserve finalized totals, and record payments manually. V1 excludes payment plans and online card processing.
- Scope mechanic access by shop and customer access by job token. Closing a job makes customer access read-only for 48 hours. Mechanics may issue replacement access without reopening the job. Never put credentials, private customer URLs or live tokens in fixtures or docs.

## Run and verify

From the repo root, use `docker compose up -d postgres`, then run the Axum command in the README with its local database URL and frontend origin. In another terminal run `npm ci` and `npm run dev`. The default UI is `http://localhost:5173`; check database readiness at `http://localhost:8080/readyz`. The previous preview used a disposable Postgres instance outside the repo. Moving the checkout did not migrate its demo accounts into Compose.

- Build checks: `cargo build --locked --manifest-path server/Cargo.toml`, `npx tsc --noEmit`, `npm run build`.
- API regression: `TEST_API_URL=http://localhost:8080 node tests/job-lifecycle.mjs` against a disposable database. It creates shops and tests requests, decisions, revisions, photos, messages, invoices, closeout and isolation.
- Browser regression: `tests/browser-lifecycle.mjs` uses Playwright and Chrome. See the README for environment variables. Run both suites when changing a workflow that crosses React, Axum and SQL. Compilation alone missed an invalid dashboard SQL column in the past.

## Next milestone

The desktop and mobile-viewport browser tests, Postgres lifecycle test, and a local backup/restore drill passed before the move. Physical-phone testing is next. On a trusted Wi-Fi network, serve the frontend on the Mac's LAN address, set `NEXT_PUBLIC_API_URL` to the LAN API URL and `FRONTEND_ORIGIN` to the exact LAN frontend origin. Restart both processes and open that same frontend origin on the Mac before generating the customer link. Links inherit the current page origin.

Use the brake-squeal and belt-squeal example: create two requests on one job, approve one from the phone, send a message, and verify one waiting request and one unread message on the Mac. Then try taking and uploading a service photo as the mechanic.

Kubernetes manifests rendered locally. Release image builds, S3-backed media, external SMS/email delivery, and a real staging rollout still need verification. Docker was unavailable for the last image check. Keep production secrets and provider choices in deployment configuration.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
