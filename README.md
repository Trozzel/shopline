<h1 align="center">Shopline</h1>

<p align="center"><strong>From “it squeals when I brake” to paid and picked up.</strong></p>

<p align="center">
  Job intake, repair approvals, customer updates, and payments for independent auto shops.
</p>

<p align="center">
  <a href="#videos">Videos</a> ·
  <a href="#at-the-shop">At the shop</a> ·
  <a href="#on-the-customers-phone">Customer portal</a> ·
  <a href="#card-payments">Card payments</a> ·
  <a href="#run-shopline-locally">Local setup</a> ·
  <a href="#verification">Verification</a>
</p>

## Videos

1. [Shopline overview](https://youtu.be/o5Y5R0VLp1Y)
2. [Tutorial 1 | Create a repair job and send an estimate](https://youtu.be/hOQdacKBF7A)
3. [Tutorial 2 | Get repair approval, invoice, and record payment](https://youtu.be/-EHgNB7069E)

The linked overview and closeout tutorial show payment at the shop. See [Card payments](#card-payments) for online checkout from the customer’s job link.

![Shopline dashboard with four jobs, two requests awaiting approval, and one unread message](docs/screenshots/mechanic-dashboard.png)

## At the shop

| At each step | What Shopline keeps track of |
| --- | --- |
| **Take in the job** | Record the brake squeal and belt squeal as separate requests. Turn each concern into a service when you know what it needs, and add any work you discover during inspection. |
| **Get the go-ahead** | Share itemized estimates. See how many requests are waiting and which jobs they’re on. When a customer approves by phone, in person, or in chat, select that source and explicitly record approval for the price shown. |
| **Close out the work** | Finalize an invoice from completed services, with sales tax if needed. Look for **Paid online by card** or record a payment taken at the shop, then close the job. |

![Mechanic workspace showing the original customer concerns next to itemized brake and belt estimates](docs/screenshots/mechanic-job.png)

## On the customer’s phone

The shop sends one private job link. The customer can approve the brake work, decline the belt work, see photos from the mechanic, and send a message from the same page. If the shop enables online payments, the customer can pay the finalized invoice by card from that link. No Shopline account required.

Each decision stays with the estimate version and price the customer saw. If the work changes, the mechanic can send a revised estimate for a new decision.

<p align="center">
  <img src="docs/screenshots/customer-portal.png" width="330" alt="Mobile customer portal showing an approved brake estimate, a pending belt estimate, and job messages">
</p>

After closeout, the customer can review the job and finalized invoice for 48 hours, including when the shop archives the job. The shop can issue a replacement link if the customer needs access again.

## Card payments

Shops can keep taking cash, checks and cards on their existing terminal. With online payments enabled, customers can also tap **Pay by card** on the private job link. Stripe collects the card details and charges the full finalized invoice in USD. Shopline updates the invoice to **Paid online by card** after confirmation. The mechanic still closes the job.

**At pickup**, choose **Take payment at shop** before charging a card on a separate terminal. If checkout is in progress, choose **Stop checkout and take payment here**. Wait for the manual payment controls to appear. If Stripe already accepted the payment, the invoice will show paid instead. Choose **Allow online payment** to switch back on an unpaid invoice.

<details>
<summary><strong>Enable Stripe Checkout for a shop</strong></summary>

Online payments are off by default. Start in a separate test environment with a [Stripe Connect account that supports direct charges](https://docs.stripe.com/connect/direct-charges?platform=web&ui=stripe-hosted) for the shop. Shopline adds no application fee.

1. Register a [connected-account webhook](https://docs.stripe.com/connect/webhooks) at `/api/v1/stripe/webhook` on the API origin. Select snapshot events for `checkout.session.completed`, `checkout.session.expired` and `checkout.session.async_payment_succeeded`.
2. Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in the API runtime secrets. Use the platform key and the signing secret for that endpoint in the same mode. Set `FRONTEND_ORIGIN` to the exact customer site origin without a trailing slash. Live payments require HTTPS. Use Stripe's standard hosted checkout domain.
3. After the migration runs, verify the shop owner and connected account in Stripe. An operator links the two in PostgreSQL. In psql, set the variables `shop_id` and `connected_account` to the verified identifiers, then confirm the returned shop.

```sql
UPDATE shops SET stripe_account = :'connected_account'
WHERE id = :'shop_id'::uuid AND stripe_account IS NULL
RETURNING id, name, stripe_account;
```

4. In test mode, finalize a job and try cancellation, resuming checkout, a decline and a successful payment. Check both screens, the connected account and webhook delivery. Repeat the setup with separate live secrets and a verified live account only after testing.

Online checkout requires an open job and an unpaid finalized total of $0.50 through $999,999.99. A checkout in progress blocks manual payment, closing and link replacement. Resolve active sessions before disabling credentials. If a confirmation is missing, check Stripe and retry webhook delivery before collecting money again. Refunds and disputes stay in Stripe and do not update Shopline automatically.

</details>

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

Run `node tests/browser-checkout.mjs` with the same browser settings and a same-origin frontend to simulate cancellation, resuming and delayed confirmation. For the API card tests, set `DATABASE_URL` to a disposable PostgreSQL server with permission to create test databases and run `cargo test --locked --manifest-path server/Cargo.toml -- --include-ignored`. The tests use a local Stripe stand-in and require no payment credentials.

<details>
<summary>Local test reset</summary>

Start the debug API with `SHOPLINE_DEBUG_RESET=true` and the development frontend with `NEXT_PUBLIC_DEBUG_RESET=true`. Confirm the reset in Settings to clear the signed-in shop’s operational records while keeping its mechanic accounts.

</details>

## Staging and deployment

Build the [web](Dockerfile.web), [API](server/Dockerfile), and [notification worker](notifications/Dockerfile) images. Use immutable image tags in the [Kubernetes templates](deploy/kubernetes). Set the ingress hostname and TLS, provide [runtime secrets](deploy/kubernetes/runtime-secret.example.yaml) separately, and run the migration Job before rolling out the API.

Staging can use private S3-compatible photo storage. The worker sends email over SMTP with STARTTLS and SMS through Twilio, and records delivery attempts in the PostgreSQL outbox. Verify health probes, the job workflow on a physical phone, private photo retrieval, and a real notification before inviting a shop. Enable database backups and bucket versioning, and retain the previous image tags for rollback. After a restore, check invoice totals, decision history, and photo retrieval.

See the [frontend starter reference](docs/frontend-starter.md) for Vinext and the optional D1 scaffold.
