# Shopline

**From “it squeals when I brake” to paid and picked up.**

Shopline helps independent repair shops spend less time chasing approvals and more time getting cars back on the road. See what the customer asked for, what they approved, and which jobs are waiting from your desktop or phone. Customers use a private link to review estimates, decide on the work, and message the shop without creating an account.

![Shopline mechanic dashboard showing four jobs, two requests waiting on one customer, and one unread message](docs/screenshots/mechanic-dashboard.png)

## Keep every request tied to the work

**Capture the customer's concerns at drop-off.** Record a brake squeal and a belt squeal as separate requests on the same job. Turn each request into a service once you know what it needs, or add work you discover during inspection.

**See what’s holding up the shop.** The dashboard counts requests waiting for a decision and shows how many jobs they affect. Open the job to see each request alongside its service and current status.

![Shopline job workspace showing the customer's two original concerns linked to itemized brake and belt estimates](docs/screenshots/mechanic-job.png)

## Give customers a decision they can make from their phone

The customer sees what you’re proposing and exactly what it costs. They can approve or decline each estimate, read your updates, see service photos, and send a message in the same job. Each decision stays tied to the version and price they saw. Issue a revised estimate when the scope changes, or record a phone or in-person approval when the customer gives you the go-ahead directly.

<p align="center">
  <img src="docs/screenshots/customer-portal.png" width="390" alt="Shopline customer portal on a phone showing an approved brake estimate, a pending belt estimate, and messages with the mechanic">
</p>

## Finish the job and keep the record

Build an invoice from completed work, apply sales tax if needed, and finalize the total. Record how the customer paid, then close the job. The customer can still review the job and finalized invoice for 48 hours after closeout. You can issue a replacement link if they need access again.

## Run Shopline locally

You’ll need Docker Compose, Rust, and Node.js 22.13 or newer. From the repository root, start PostgreSQL and the API in one terminal.

```sh
docker compose up -d --wait postgres
shopline_db_password="$(docker compose exec -T postgres printenv POSTGRES_PASSWORD)"
DATABASE_URL="postgres://shopline:${shopline_db_password}@localhost:5432/shopline" \
  COOKIE_SECURE=false FRONTEND_ORIGIN=http://localhost:5173 \
  cargo run --locked --manifest-path server/Cargo.toml
```

Start the React frontend in another terminal.

```sh
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173), choose **Create one**, and set up a shop. To try the flow shown above, create a job with two requests, turn each into a service that requires approval, and open the private customer link in a separate browser session.

The Axum API runs SQL migrations at startup. Check PostgreSQL connectivity at [localhost:8080/readyz](http://localhost:8080/readyz). Local service photos are stored in PostgreSQL.

### Verification and staging

- The [API lifecycle script](tests/job-lifecycle.mjs) covers requests, approvals, revisions, photos, messages, invoices, closeout, and shop isolation. Set `TEST_API_URL` to an API backed by a disposable database, then run `node tests/job-lifecycle.mjs`.
- The [browser lifecycle script](tests/browser-lifecycle.mjs) covers the desktop mechanic and phone-sized customer flows. Set `TEST_WEB_URL` and `CHROME_BIN`, make `playwright-core` available with `PLAYWRIGHT_MODULE` if needed, then run `node tests/browser-lifecycle.mjs`. Both scripts create fresh shop data.
- For the local reset controls, start the debug API with `SHOPLINE_DEBUG_RESET=true` and the development frontend with `NEXT_PUBLIC_DEBUG_RESET=true`. Confirm the reset in Settings to clear the signed-in shop’s operational records while keeping its mechanic accounts.
- Build the web, API, and notification images from [Dockerfile.web](Dockerfile.web), [server/Dockerfile](server/Dockerfile), and [notifications/Dockerfile](notifications/Dockerfile). Use immutable image tags in the [Kubernetes templates](deploy/kubernetes), configure the ingress hostname and TLS, and provide [runtime secrets](deploy/kubernetes/runtime-secret.example.yaml) separately. Run the migration Job before rolling out the API.
- Staging can use private S3-compatible photo storage and the notification worker can deliver email over SMTP with STARTTLS and SMS through Twilio. The worker records attempts in the PostgreSQL outbox. Verify the API health probes, a full browser job lifecycle, private photo retrieval, and a real test notification. Enable database backups and bucket versioning, and keep prior image tags for rollback. After a restore, check invoice totals, decision history, and photo retrieval.

See the [frontend starter reference](docs/frontend-starter.md) for details on Vinext and the optional D1 scaffold.
