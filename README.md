<h1 align="center">Shopline</h1>

<p align="center"><strong>From “it squeals when I brake” to paid and picked up.</strong></p>

<p align="center">
  Job intake, repair approvals, and customer updates for independent auto shops.
</p>

<p align="center">
  <a href="#videos">Videos</a> ·
  <a href="#at-the-shop">At the shop</a> ·
  <a href="#on-the-customers-phone">Customer portal</a> ·
  <a href="#run-shopline-locally">Local setup</a> ·
  <a href="#verification">Verification</a>
</p>

## Videos

1. [Shopline overview](https://youtu.be/o5Y5R0VLp1Y)
2. [Tutorial 1 | Create a repair job and send an estimate](https://youtu.be/hOQdacKBF7A)
3. [Tutorial 2 | Get repair approval, invoice, and record payment](https://youtu.be/-EHgNB7069E)

![Shopline dashboard with four jobs, two requests awaiting approval, and one unread message](docs/screenshots/mechanic-dashboard.png)

## At the shop

| At each step | What Shopline keeps track of |
| --- | --- |
| **Take in the job** | Record the brake squeal and belt squeal as separate requests. Turn each concern into a service when you know what it needs, and add any work you discover during inspection. |
| **Get the go-ahead** | Share itemized estimates. See how many requests are waiting and which jobs they’re on. When a customer approves by phone, in person, or in chat, select that source and explicitly record approval for the price shown. |
| **Close out the work** | Build an invoice from completed services, apply sales tax if needed, and finalize the total. Record the payment method and close the job. |

![Mechanic workspace showing the original customer concerns next to itemized brake and belt estimates](docs/screenshots/mechanic-job.png)

## On the customer’s phone

The shop sends one private job link. The customer can approve the brake work, decline the belt work, see photos from the mechanic, and send a message from the same page. No account required.

Each decision stays with the estimate version and price the customer saw. If the work changes, the mechanic can send a revised estimate for a new decision.

<p align="center">
  <img src="docs/screenshots/customer-portal.png" width="330" alt="Mobile customer portal showing an approved brake estimate, a pending belt estimate, and job messages">
</p>

After closeout, the customer can review the job and finalized invoice for 48 hours, including when the shop archives the job. The shop can issue a replacement link if the customer needs access again.

## Run Shopline locally

You’ll need Docker Compose, Rust, and Node.js 22.13 or newer. Start PostgreSQL and the Axum API from the repository root.

```sh
docker compose up -d --wait postgres
shopline_db_password="$(docker compose exec -T postgres printenv POSTGRES_PASSWORD)"
DATABASE_URL="postgres://shopline:${shopline_db_password}@localhost:5432/shopline" \
  COOKIE_SECURE=false FRONTEND_ORIGIN=http://localhost:5173 \
  cargo run --locked --manifest-path server/Cargo.toml
```

Start the React frontend in a second terminal.

```sh
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173), choose **Create one**, and set up a shop. Create a job with two requests, turn both into services that require approval, and open the job’s customer link in a separate browser session. Approve one estimate and send a message, then check the shop dashboard for one remaining request and one unread message.

The API applies SQL migrations at startup. Check database readiness at [localhost:8080/readyz](http://localhost:8080/readyz). Local service photos are stored in PostgreSQL.

## Verification

Run the [API lifecycle test](tests/job-lifecycle.mjs) against a disposable database. It covers intake, approval, revisions, photos, messages, invoicing, closeout, and shop isolation.

```sh
TEST_API_URL=http://localhost:8080 node tests/job-lifecycle.mjs
```

The [browser lifecycle test](tests/browser-lifecycle.mjs) covers the desktop mechanic and phone-sized customer workflows. Set `TEST_WEB_URL` to the frontend origin, set `CHROME_BIN` to your Chrome executable, and run `node tests/browser-lifecycle.mjs`. Make `playwright-core` available to Node, or set `PLAYWRIGHT_MODULE` to its entry point. Both tests create fresh shop data.

<details>
<summary>Local test reset</summary>

Start the debug API with `SHOPLINE_DEBUG_RESET=true` and the development frontend with `NEXT_PUBLIC_DEBUG_RESET=true`. Confirm the reset in Settings to clear the signed-in shop’s operational records while keeping its mechanic accounts.

</details>

## Staging and deployment

Build the [web](Dockerfile.web), [API](server/Dockerfile), and [notification worker](notifications/Dockerfile) images. Use immutable image tags in the [Kubernetes templates](deploy/kubernetes). Set the ingress hostname and TLS, provide [runtime secrets](deploy/kubernetes/runtime-secret.example.yaml) separately, and run the migration Job before rolling out the API.

Staging can use private S3-compatible photo storage. The worker sends email over SMTP with STARTTLS and SMS through Twilio, and records delivery attempts in the PostgreSQL outbox. Verify health probes, the job workflow on a physical phone, private photo retrieval, and a real notification before inviting a shop. Enable database backups and bucket versioning, and retain the previous image tags for rollback. After a restore, check invoice totals, decision history, and photo retrieval.

See the [frontend starter reference](docs/frontend-starter.md) for Vinext and the optional D1 scaffold.
