import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Run against a disposable, migrated API. Each run creates a fresh shop.
const base = process.env.TEST_API_URL;
if (!base) throw new Error("Set TEST_API_URL to the isolated test API origin");
let cookie, token;
async function call(path, body, options = {}) {
  const response = await fetch(base + "/api/v1" + path, {
    method: options.method ?? (body ? "POST" : "GET"),
    headers: {
      "content-type": "application/json",
      ...(options.customer
        ? { "x-job-access": token }
        : cookie
          ? { cookie }
          : {}),
    },
    body: body && JSON.stringify(body),
  });
  if (response.headers.has("set-cookie"))
    cookie = response.headers.get("set-cookie").split(";")[0];
  const data = await response.json();
  assert.equal(
    response.status,
    options.status ?? 200,
    path + " " + JSON.stringify(data),
  );
  return data;
}
await call("/auth/register", {
  shop_name: "Workflow test",
  state: "NY",
  display_name: "Test mechanic",
  email: randomUUID() + "@example.test",
  password: randomUUID(),
});
const job = await call(
  "/jobs",
  {
    first_name: "Test",
    last_name: "Customer",
    phone: "555-0100",
    year: 2024,
    make: "Acura",
    model: "Integra",
    color: "Black",
    license_plate: "TEST",
    mileage: 45000,
    requests: ["Brake squeal", "Belt squeal"],
  },
  { status: 201 },
);
const path = "/jobs/" + job.id;
const detail = await call(path);
const services = [];
for (const req of detail.requests)
  services.push(
    await call(
      path + "/services",
      {
        title: req.description,
        origin: "REQUESTED",
        request_ids: [req.id],
        labor_description: req.description,
        labor_cents: 10000,
        customer_approval_required: true,
      },
      { status: 201 },
    ),
  );
const waiting = async () =>
  (await call("/dashboard")).find((j) => j.id === job.id).waiting_requests;
assert.equal(await waiting(), 2);
const directory = await call("/directory");
assert.equal(directory.length, 1);
await call(
  "/jobs",
  {
    customer_id: directory[0].id,
    vehicle_id: directory[0].vehicles[0].id,
    first_name: "Test",
    last_name: "Customer",
    phone: "555-0100",
    year: 2024,
    make: "Acura",
    model: "Integra",
    color: "Black",
    license_plate: "TEST",
    mileage: 46000,
    requests: ["Oil change"],
  },
  { status: 201 },
);
assert.equal((await call("/directory")).length, 1);
assert.equal((await call("/directory"))[0].vehicles.length, 1);
await call(
  path + "/services",
  {
    title: "Duplicate",
    origin: "REQUESTED",
    request_ids: [detail.requests[0].id],
    labor_description: "Test",
    labor_cents: 1,
    customer_approval_required: true,
  },
  { status: 409 },
);
token = (await call(path + "/access", {})).token;
const customer = { customer: true };
assert.equal((await call("/portal", undefined, customer)).services.length, 2);
const tinyPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC5kAAAAASUVORK5CYII=",
  "base64",
);
const upload = await fetch(
  base +
    "/api/v1" +
    path +
    "/services/" +
    services[0].id +
    "/updates?body=Inspection",
  {
    method: "POST",
    headers: { cookie, "content-type": "image/png" },
    body: tinyPng,
  },
);
assert.equal(upload.status, 200);
const photo = (await call("/portal", undefined, customer)).updates[0].photos[0];
const image = await fetch(base + "/api/v1/portal/photos/" + photo, {
  headers: { "x-job-access": token },
});
assert.deepEqual(Buffer.from(await image.arrayBuffer()), tinyPng);
const decisionPath = (i) => "/portal/proposals/" + services[i].proposal.id;
const changeStatus = (service, body, status = 200) =>
  call("/services/" + service.id + "/status", body, { method: "PATCH", status });
for (const status of ["IN_PROGRESS", "COMPLETED"]) {
  await changeStatus(services[0], { status, source: "PHONE" }, 400);
}
await changeStatus(services[0], {
  status: "APPROVED",
  proposal_id: services[0].proposal.id,
}, 400);
assert.equal(await waiting(), 2);
await call(decisionPath(0), { decision: "APPROVED" }, customer);
assert.equal(await waiting(), 1);
await call(
  decisionPath(0),
  { decision: "DECLINED" },
  { ...customer, status: 409 },
);
await call("/portal/messages", { body: "Is that the full price?" }, customer);
assert.equal(
  (await call(path + "/messages"))[0].body,
  "Is that the full price?",
);
await call(path + "/messages", { body: "Yes." });
await call(decisionPath(1), { decision: "DECLINED" }, customer);
await changeStatus(services[1], { status: "COMPLETED" }, 400);
const revision = await call(
  path + "/proposals/" + services[1].proposal.id + "/revision",
  { description: "Replacement belt", cents: 8500 },
);
const approval = { status: "APPROVED", source: "PHONE" };
await changeStatus(
  services[1],
  { ...approval, proposal_id: services[1].proposal.id },
  409,
);
await call(
  "/portal/proposals/" + revision.id,
  { decision: "APPROVED" },
  customer,
);
const inspection = await call(
  path + "/services",
  {
    title: "Check battery",
    origin: "DISCOVERED",
    labor_description: "Complimentary battery test",
    labor_cents: 0,
    customer_approval_required: true,
  },
  { status: 201 },
);
await changeStatus(inspection, { ...approval, proposal_id: inspection.proposal.id });
const authorized = await call("/portal", undefined, customer);
assert.equal(authorized.services.find((s) => s.id === inspection.id).decision, "APPROVED");
await changeStatus(inspection, { status: "IN_PROGRESS" });
await changeStatus(inspection, { status: "COMPLETED" });
for (const service of services)
  await call(
    "/services/" + service.id + "/status",
    { status: "COMPLETED" },
    { method: "PATCH" },
  );
const action = (name) =>
  call(path + "/invoice", { action: name, tax_percent: 5, method: "CASH" });
assert.equal((await action("draft")).total, 19425);
assert.equal((await call("/portal", undefined, customer)).invoice, null);
await action("finalize");
await action("paid");
await action("close");
const closed = await call("/portal", undefined, customer);
assert.equal(closed.status, "COMPLETED");
assert.equal(closed.invoice.payment, "PAID");
assert.equal(closed.messages.length, 2);
await call(
  "/portal/messages",
  { body: "After close" },
  { ...customer, status: 400 },
);
const replacement = (await call(path + "/access", {})).token;
await call("/portal", undefined, { ...customer, status: 404 });
token = replacement;
assert.equal((await call("/portal", undefined, customer)).invoice.total, 19425);
await call(path + "/archive", { archived: true });
const archived = await call("/portal", undefined, customer);
assert.equal(archived.invoice.total, 19425);
await call(
  "/portal/messages",
  { body: "After archive" },
  { ...customer, status: 400 },
);
assert.equal(
  (await call("/dashboard")).find((j) => j.id === job.id).archived,
  true,
);
await call(path + "/archive", { archived: false });
await call("/settings", {
  name: "Workflow test",
  state: "NY",
  rate: 4,
  sms: false,
  email: true,
  phone: "",
});
assert.equal((await call("/settings")).rate, 4);
const email = randomUUID() + "@example.test",
  password = randomUUID();
const invite = await call("/team/invite", { email });
await call("/auth/claim", {
  token: invite.token,
  display_name: "Second mechanic",
  password,
});
await call("/auth/login", { email, password });
assert.equal((await call(path)).id, job.id);
await call("/auth/register", {
  shop_name: "Other shop",
  state: "NY",
  display_name: "Other",
  email: randomUUID() + "@example.test",
  password: randomUUID(),
});
await call(path, undefined, { status: 404 });
assert.equal((await call("/dashboard")).length, 0);
console.log(
  "Verified two requests through approval, revision, messages, payment, closeout and access rotation.",
);
