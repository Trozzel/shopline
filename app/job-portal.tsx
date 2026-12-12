"use client";
import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";
type Message = { id: string; body: string; sender: string; at: string };
type Quote = {
  id: string;
  title: string;
  status: string;
  proposal: string | null;
  decision: string;
  statement: string;
  cents: number;
  items: { description: string; cents: number }[] | null;
};
type Bill = {
  rate: number;
  number: number;
  status: string;
  items: { description: string; cents: number }[];
  subtotal: number;
  tax: number;
  total: number;
  payment: string;
  note: string | null;
};
type Portal = {
  updates: Update[];
  invoice: Bill | null;
  number: number;
  shop: string;
  vehicle: string;
  status: string;
  services: Quote[];
  messages: Message[];
};
const money = (c: number) =>
  (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
async function request<T>(
  path: string,
  token?: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    credentials: token ? "omit" : "include",
    cache: "no-store",
    headers: {
      ...(token ? { "x-job-access": token } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error((result as { error?: string })?.error || "Request failed.");
  return result as T;
}
function Conversation({
  messages,
  send,
}: {
  messages: Message[];
  send?: (body: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Job messages</h2>
      {messages.length === 0 && <p>No messages yet.</p>}
      {messages.map((m) => (
        <div key={m.id} className="border-l-2 pl-3">
          <small>
            {m.sender === "CUSTOMER" ? "Customer" : "Mechanic"} ·{" "}
            {new Date(m.at).toLocaleString()}
          </small>
          <p className="whitespace-pre-wrap break-words">{m.body}</p>
        </div>
      ))}
      {send && (
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              await send(draft);
              setDraft("");
            } catch (err) {
              setError(String(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Textarea
            aria-label="Job message"
            maxLength={8000}
            required
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button disabled={busy || !draft.trim()}>Send message</Button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function CustomerPortal({ token }: { token: string }) {
  const [job, setJob] = useState<Portal | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setJob(await request<Portal>("/api/v1/portal", token));
    setError("");
  }, [token]);
  useEffect(() => {
    void load().catch((e) => setError(String(e)));
  }, [load]);
  async function decide(id: string, decision: string) {
    setBusy(true);
    try {
      await request("/api/v1/portal/proposals/" + id, token, { decision });
      await load();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-2xl space-y-5 px-5 py-8 text-[#17342e]">
      {error && <p role="alert">{error}</p>}
      {job ? (
        <>
          <header>
            <p>
              {job.shop} · JOB-{job.number}
            </p>
            <h1 className="text-3xl font-semibold">{job.vehicle}</h1>
          </header>
          {job.services.map((s) => (
            <article key={s.id} className="space-y-2 border-b py-4">
              <h2 className="text-xl font-semibold">{s.title}</h2>
              <p>{s.status.toLowerCase().replaceAll("_", " ")}</p>
              {s.proposal && (
                <>
                  <ul>
                    {s.items?.map((item, i) => (
                      <li key={i}>
                        {item.description} · {money(item.cents)}
                      </li>
                    ))}
                  </ul>
                  <strong>Total {money(s.cents)}</strong>
                  {s.decision === "PENDING" && job.status === "OPEN" ? (
                    <>
                      <p>{s.statement}</p>
                      <div className="flex gap-3">
                        <Button
                          disabled={busy}
                          onClick={() => decide(s.proposal!, "APPROVED")}
                        >
                          Approve {money(s.cents)}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() => decide(s.proposal!, "DECLINED")}
                        >
                          Decline
                        </Button>
                      </div>
                    </>
                  ) : (
                    <p>Proposal {s.decision.toLowerCase()}</p>
                  )}
                </>
              )}
            </article>
          ))}
          <Updates rows={job.updates} path="/api/v1/portal" token={token} />
          {job.invoice && <InvoiceView bill={job.invoice} />}
          <Conversation
            messages={job.messages}
            send={
              job.status === "OPEN"
                ? async (body) => {
                    await request("/api/v1/portal/messages", token, { body });
                    await load();
                  }
                : undefined
            }
          />
          <Button
            variant="outline"
            onClick={() => load().catch((e) => setError(String(e)))}
          >
            Refresh job
          </Button>
        </>
      ) : (
        !error && "Loading job…"
      )}
    </main>
  );
}
type Update = {
  id: string;
  title: string;
  body: string;
  photos: string[];
  at: string;
};
function Photo({ path, token }: { path: string; token?: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true,
      url = "";
    fetch(base + path, {
      credentials: token ? "omit" : "include",
      headers: token ? { "x-job-access": token } : {},
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.blob();
      })
      .then((b) => {
        if (active) {
          url = URL.createObjectURL(b);
          setSrc(url);
        }
      })
      .catch(() => setSrc(""));
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, token]);
  return src ? (
    <img
      className="max-h-64 max-w-full object-contain"
      src={src}
      alt="Mechanic's service update"
    />
  ) : (
    <span>Photo unavailable</span>
  );
}
function Updates({
  rows,
  path,
  token,
  remove,
}: {
  rows: Update[];
  path: string;
  token?: string;
  remove?: (id: string) => void;
}) {
  return (
    <div className="space-y-3">
      {rows.map((u) => (
        <article key={u.id} className="border-l-2 pl-3">
          <strong>{u.title}</strong>
          <p>{u.body}</p>
          {u.photos.map((id) => (
            <div key={id}>
              <Photo path={path + "/photos/" + id} token={token} />
              {remove && (
                <Button variant="outline" onClick={() => remove(id)}>
                  Remove photo
                </Button>
              )}
            </div>
          ))}
        </article>
      ))}
    </div>
  );
}
export function ServiceUpdates({
  id,
  services,
  open,
}: {
  id: string;
  services: { id: string; title: string }[];
  open: boolean;
}) {
  const path = "/api/v1/jobs/" + id;
  const [rows, setRows] = useState<Update[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const load = useCallback(
    async () => setRows(await request<Update[]>(path + "/updates")),
    [path],
  );
  useEffect(() => {
    load().catch((e) => setError(String(e)));
  }, [load]);
  async function remove(photo: string) {
    try {
      const r = await fetch(base + path + "/photos/" + photo, {
        method: "DELETE",
        credentials: "include",
      });
      if (!r.ok) throw Error("Could not remove photo.");
      await load();
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <section className="my-5 space-y-3">
      <h2 className="text-xl font-semibold">Service updates</h2>
      <Updates rows={rows} path={path} remove={open ? remove : undefined} />
      {open && services.length > 0 && (
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              data = new FormData(form),
              file = data.get("photo") as File;
            setBusy(true);
            setError("");
            try {
              if (file.size > 12 * 1024 * 1024)
                throw Error("Choose a photo under 12 MB.");
              const res = await fetch(
                base +
                  path +
                  "/services/" +
                  data.get("service") +
                  "/updates?" +
                  new URLSearchParams({ body: String(data.get("body")) }),
                {
                  method: "POST",
                  credentials: "include",
                  body: file.size ? file : undefined,
                },
              );
              if (!res.ok)
                throw Error(
                  "Could not publish update. Choose a JPEG, PNG or WebP photo.",
                );
              await load();
              form.reset();
            } catch (e) {
              setError(String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <select name="service" aria-label="Service for update">
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
          <Textarea
            name="body"
            aria-label="Work update"
            placeholder="Work update"
          />
          <input
            type="file"
            name="photo"
            aria-label="Service photo"
            accept="image/jpeg,image/png,image/webp"
          />
          <Button disabled={busy}>{busy ? "Uploading…" : "Post update"}</Button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
function InvoiceView({ bill }: { bill: Bill }) {
  return (
    <section className="my-4 space-y-2">
      <h3 className="text-lg font-semibold">
        INV-{bill.number} · {bill.status.toLowerCase()}
      </h3>
      {bill.items.map((line, i) => (
        <p key={i}>
          {line.description} · {money(line.cents)}
        </p>
      ))}
      <p>
        Subtotal {money(bill.subtotal)} · Tax {money(bill.tax)}
      </p>
      <strong>
        Total {money(bill.total)} · {bill.payment.toLowerCase()}
      </strong>
      {bill.note && <p>{bill.note}</p>}
    </section>
  );
}
export function Billing({
  id,
  open,
  refresh,
}: {
  id: string;
  open: boolean;
  refresh: () => Promise<void>;
}) {
  const [bill, setBill] = useState<Bill | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [defaultRate, setDefaultRate] = useState(0);
  useEffect(() => {
    request<{ rate: number }>("/api/v1/settings")
      .then((s) => setDefaultRate(s.rate))
      .catch((err) => setError(String(err)));
  }, []);
  const path = "/api/v1/jobs/" + id + "/invoice";
  useEffect(() => {
    request<Bill | null>(path)
      .then(setBill)
      .catch((err) => setError(String(err)));
  }, [path]);
  async function act(action: string, data: FormData) {
    setBusy(true);
    setError("");
    try {
      setBill(
        await request<Bill>(path, undefined, {
          action,
          tax_percent: data.has("apply") ? Number(data.get("rate")) : 0,
          note: data.get("note"),
          method: data.get("method"),
        }),
      );
      await refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="my-5 space-y-3 border-t pt-4">
      <h2 className="text-xl font-semibold">Invoice</h2>
      {bill && <InvoiceView bill={bill} />}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const submit = (e.nativeEvent as SubmitEvent)
            .submitter as HTMLButtonElement;
          void act(submit.value, new FormData(e.currentTarget));
        }}
      >
        {open && bill?.status !== "FINALIZED" && (
          <>
            <label>
              Tax (%){" "}
              <input
                className="w-20 border p-1"
                name="rate"
                type="number"
                step="0.001"
                min="0"
                max="100"
                key={String(bill?.rate ?? defaultRate)}
                defaultValue={bill?.rate || defaultRate}
              />
            </label>
            <label>
              <input
                name="apply"
                type="checkbox"
                key={String(bill?.rate)}
                defaultChecked={!!bill?.rate}
              />{" "}
              Apply tax
            </label>
            <label>
              Invoice note{" "}
              <input
                className="border p-1"
                name="note"
                defaultValue={bill?.note || ""}
              />
            </label>
            <Button disabled={busy} value="draft">
              Preview draft
            </Button>
            {bill && (
              <Button disabled={busy} value="finalize">
                Finalize invoice
              </Button>
            )}
          </>
        )}
        {bill?.status === "FINALIZED" && bill.payment === "UNPAID" && (
          <>
            <select
              name="method"
              aria-label="Payment method"
              className="border p-2"
            >
              {[
                "CASH",
                "CARD",
                "CHECK",
                "ZELLE",
                "VENMO",
                "CASH_APP",
                "OTHER",
              ].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <Button disabled={busy} value="paid">
              Record payment
            </Button>
          </>
        )}
        {open && bill?.status === "FINALIZED" && (
          <Button disabled={busy} value="close">
            Close job
          </Button>
        )}
      </form>
      {!open && (
        <Button
          variant="outline"
          onClick={async () => {
            try {
              await request("/api/v1/jobs/" + id + "/archive", undefined, {
                archived: true,
              });
              location.reload();
            } catch (e) {
              setError(String(e));
            }
          }}
        >
          Archive job
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function RevisionForm({
  job,
  proposal,
  refresh,
}: {
  job: string;
  proposal: string;
  refresh: () => Promise<void>;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <details className="mt-3">
      <summary>Revise proposal</summary>
      <form
        className="my-3 flex flex-wrap gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setBusy(true);
          try {
            await request(
              "/api/v1/jobs/" + job + "/proposals/" + proposal + "/revision",
              undefined,
              {
                description: form.get("description"),
                cents: Math.round(Number(form.get("price")) * 100),
              },
            );
            await refresh();
          } catch (err) {
            setError(String(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          required
          name="description"
          aria-label="Revised work description"
          placeholder="Revised work description"
        />
        <input
          required
          type="number"
          min="0"
          step=".01"
          name="price"
          aria-label="Revised price"
          placeholder="Price"
        />
        <Button disabled={busy}>Issue revised proposal</Button>
      </form>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
export function CustomerAccess({ id, open }: { id: string; open: boolean }) {
  const [url, setUrl] = useState("");
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = "/api/v1/jobs/" + id;
  async function run(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function read() {
    setMessages(await request<Message[]>(path + "/messages"));
  }
  return (
    <section className="my-6 space-y-3 border-t py-4">
      <div className="flex flex-wrap gap-3">
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const { token } = await request<{ token: string }>(
                path + "/access",
                undefined,
                {},
              );
              setUrl(location.origin + "/customer#" + token);
            })
          }
        >
          Issue replacement customer link
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => run(read)}>
          {messages ? "Refresh messages" : "Open messages"}
        </Button>
      </div>
      {url && (
        <label className="block">
          Customer link
          <input
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
            className="block w-full border bg-white p-2"
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      {messages && (
        <Conversation
          messages={messages}
          send={
            open
              ? async (body) => {
                  await request(path + "/messages", undefined, { body });
                  await read();
                }
              : undefined
          }
        />
      )}
    </section>
  );
}
