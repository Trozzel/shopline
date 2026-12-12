"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArrowLeft,
  Bell,
  CarFront,
  ChevronRight,
  ClipboardList,
  FileText,
  LoaderCircle,
  LogOut,
  Menu,
  MessageSquareText,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  UsersRound,
  Wrench,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Billing,
  ServiceUpdates,
  CustomerAccess,
  RevisionForm,
} from "./job-portal";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";
type Account = { display_name: string; shop_name: string };
type Job = {
  id: string;
  number: number;
  customer: string;
  phone: string;
  vehicle: string;
  plate: string;
  status: string;
  received_at: string;
  waiting_requests: number;
  archived: boolean;
  customer_id: string;
  unread_messages: number;
};
type Proposal = {
  id: string;
  status: string;
  customer_approval_required: boolean;
  subtotal_cents: number;
  items: { description: string; total_cents: number }[];
};
type CustomerRequest = {
  id: string;
  description: string;
  services: { id: string; title: string; status: string }[];
};
type Service = {
  id: string;
  title: string;
  description: string | null;
  origin: string;
  status: string;
  request_ids: string[];
  proposal: Proposal | null;
};
type JobDetail = {
  id: string;
  number: number;
  customer: string;
  phone: string;
  email: string | null;
  vehicle: string;
  color: string;
  plate: string;
  mileage: number;
  status: string;
  requests: CustomerRequest[];
  services: Service[];
};
type Filter = "Active" | "Waiting" | "Completed" | "Archived";

function money(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...init.headers },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    throw new Error(body.error || "Something went wrong. Please try again.");
  }
  return response.json() as Promise<T>;
}

function Status({ status }: { status: string }) {
  const details =
    status === "WAITING_FOR_CUSTOMER"
      ? ["Waiting on customer", "bg-amber-50 text-amber-900 ring-amber-200"]
      : status === "COMPLETED"
        ? ["Completed", "bg-emerald-50 text-emerald-800 ring-emerald-200"]
        : status === "APPROVED"
          ? ["Approved", "bg-teal-50 text-teal-800 ring-teal-200"]
          : status === "IN_PROGRESS"
            ? ["In progress", "bg-sky-50 text-sky-800 ring-sky-200"]
            : status === "CANCELLED"
              ? ["Cancelled", "bg-stone-100 text-stone-700 ring-stone-200"]
              : ["Open", "bg-sky-50 text-sky-800 ring-sky-200"];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${details[1]}`}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {details[0]}
    </span>
  );
}

function Auth({
  onAuthenticated,
}: {
  onAuthenticated: (account: Account) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const account =
        mode === "login"
          ? await api<Account>("/api/v1/auth/login", {
              method: "POST",
              body: JSON.stringify({
                email: form.get("email"),
                password: form.get("password"),
              }),
            })
          : await api<Account>("/api/v1/auth/register", {
              method: "POST",
              body: JSON.stringify({
                shop_name: form.get("shopName"),
                state: form.get("state"),
                display_name: form.get("display_name"),
                email: form.get("email"),
                password: form.get("password"),
                phone: form.get("phone") || null,
              }),
            });
      onAuthenticated(account);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-svh bg-[#f4f7f5] lg:grid-cols-[1.1fr_0.9fr]">
      <section className="hidden bg-[#133d35] px-12 py-12 text-white lg:flex lg:flex-col">
        <Brand />
        <div className="my-auto max-w-lg">
          <p className="text-sm font-semibold uppercase tracking-[0.12em] text-[#9fb9ae]">
            The working shop
          </p>
          <h1 className="mt-4 font-[family-name:var(--font-display)] text-5xl font-semibold leading-tight">
            Keep every job moving.
          </h1>
          <p className="mt-5 max-w-md text-lg leading-8 text-[#c9dcd3]">
            A calm place for customer requests, approvals, vehicle history, and
            the work in front of you.
          </p>
        </div>
        <p className="text-sm text-[#9fb9ae]">
          Built for independent mechanics.
        </p>
      </section>
      <section className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-10 lg:hidden">
            <Brand dark />
          </div>
          <p className="text-sm font-medium text-[#60716b]">
            Mechanic workspace
          </p>
          <h2 className="mt-1 font-[family-name:var(--font-display)] text-3xl font-semibold text-[#15332e]">
            {mode === "login" ? "Welcome back" : "Set up your shop"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-[#60716b]">
            {mode === "login"
              ? "Sign in to see today’s work."
              : "Start with the basics. You can finish your shop profile later."}
          </p>
          <form
            onSubmit={submit}
            className="mt-7 space-y-4 rounded-lg border border-[#d9e2dd] bg-white p-5 shadow-sm sm:p-6"
          >
            {mode === "register" && <RegisterFields />}
            <Field id="email" label="Email">
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@yourshop.com"
              />
            </Field>
            <Field id="password" label="Password">
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                minLength={12}
                required
                placeholder="At least 12 characters"
              />
            </Field>
            {error && (
              <p
                role="alert"
                className="rounded-md bg-[#fff0ef] px-3 py-2 text-sm text-[#9e302a]"
              >
                {error}
              </p>
            )}
            <Button
              disabled={busy}
              type="submit"
              className="h-10 w-full bg-[#1d6a57] text-white hover:bg-[#165443]"
            >
              {busy && <LoaderCircle className="size-4 animate-spin" />}
              {mode === "login" ? "Sign in" : "Create workspace"}
            </Button>
          </form>
          <p className="mt-5 text-center text-sm text-[#60716b]">
            {mode === "login"
              ? "New to shopline?"
              : "Already have a workspace?"}{" "}
            {mode === "login" && (
              <a href="/account" className="mr-3 underline">
                Reset password
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "register" : "login");
                setError("");
              }}
              className="font-semibold text-[#1d6a57] hover:underline"
            >
              {mode === "login" ? "Create one" : "Sign in"}
            </button>
          </p>
        </div>
      </section>
    </main>
  );
}

function Brand({ dark = false }: { dark?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className="grid size-10 place-items-center rounded-md bg-[#dc9b4a] text-[#17342e]">
        <Wrench className="size-5" />
      </div>
      <span
        className={`font-[family-name:var(--font-display)] text-2xl font-semibold ${dark ? "text-[#15332e]" : ""}`}
      >
        shopline
      </span>
    </div>
  );
}

function Field({
  id,
  label,
  children,
}: {
  id?: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function RegisterFields() {
  return (
    <>
      <Field id="shopName" label="Shop name">
        <Input
          id="shopName"
          name="shopName"
          autoComplete="organization"
          required
          placeholder="Morrison Auto Care"
        />
      </Field>
      <div className="grid grid-cols-[1fr_5rem] gap-3">
        <Field id="displayName" label="Your name">
          <Input
            id="displayName"
            name="display_name"
            autoComplete="name"
            required
            placeholder="Marcus Allen"
          />
        </Field>
        <Field id="state" label="State">
          <Input
            id="state"
            name="state"
            autoComplete="address-level1"
            required
            maxLength={2}
            className="uppercase"
            placeholder="NY"
          />
        </Field>
      </div>
      <Field id="phone" label="Shop phone (optional)">
        <Input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder="(555) 000-0000"
        />
      </Field>
    </>
  );
}

type VehicleEntry = {
  id: string;
  year: number;
  make: string;
  model: string;
  color: string;
  plate: string;
  vin: string | null;
};
type CustomerEntry = {
  id: string;
  first_name: string;
  last_name: string;
  phone: string;
  email: string | null;
  vehicles: VehicleEntry[];
};
function NewJob({
  open,
  onOpenChange,
  refresh,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  refresh: () => Promise<void>;
}) {
  const [directory, setDirectory] = useState<CustomerEntry[]>([]);
  const [customerId, setCustomerId] = useState(""),
    [vehicleId, setVehicleId] = useState("");
  const customer = directory.find((c) => c.id === customerId);
  const vehicle = customer?.vehicles.find((v) => v.id === vehicleId);
  useEffect(() => {
    if (open) {
      setCustomerId("");
      setVehicleId("");
      api<CustomerEntry[]>("/api/v1/directory")
        .then(setDirectory)
        .catch((e) => setError(String(e)));
    }
  }, [open]);
  const [requests, setRequests] = useState([""]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      await api("/api/v1/jobs", {
        method: "POST",
        body: JSON.stringify({
          customer_id: customerId || null,
          vehicle_id: vehicleId || null,
          first_name: form.get("first_name"),
          last_name: form.get("last_name"),
          phone: form.get("phone"),
          email: form.get("email") || null,
          year: Number(form.get("year")),
          make: form.get("make"),
          model: form.get("model"),
          color: form.get("color"),
          license_plate: form.get("plate"),
          vin: form.get("vin") || null,
          mileage: Number(String(form.get("mileage")).replaceAll(",", "")),
          requests,
        }),
      });
      await refresh();
      setRequests([""]);
      onOpenChange(false);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not create job.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] max-w-2xl gap-0 overflow-y-auto rounded-xl border-[#d8dfda] bg-white p-0 shadow-2xl">
        <DialogHeader className="border-b border-[#e1e6e2] px-6 py-5 text-left">
          <DialogTitle className="font-[family-name:var(--font-display)] text-2xl font-semibold text-[#15332e]">
            New job
          </DialogTitle>
          <DialogDescription className="mt-1 text-sm text-[#60716b]">
            Start with the customer and vehicle. Services and proposals come
            once the job is open.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <div className="flex flex-wrap gap-3 px-6 pt-4">
            <label>
              Customer{" "}
              <select
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setVehicleId("");
                }}
              >
                <option value="">New customer</option>
                {directory.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.first_name} {c.last_name} · {c.phone}
                  </option>
                ))}
              </select>
            </label>
            {customer && (
              <label>
                Vehicle{" "}
                <select
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                >
                  <option value="">New vehicle</option>
                  {customer.vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.year} {v.model} · {v.plate}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div
            key={customerId + vehicleId}
            className="grid gap-7 px-6 py-6 sm:grid-cols-2"
          >
            <section className="space-y-4">
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#60716b]">
                Customer
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="First name">
                  <Input
                    name="first_name"
                    defaultValue={customer?.first_name ?? ""}
                    readOnly={!!customer}
                    required
                  />
                </Field>
                <Field label="Last name">
                  <Input
                    name="last_name"
                    defaultValue={customer?.last_name ?? ""}
                    readOnly={!!customer}
                    required
                  />
                </Field>
              </div>
              <Field label="Phone">
                <Input
                  name="phone"
                  defaultValue={customer?.phone ?? ""}
                  readOnly={!!customer}
                  type="tel"
                  required
                />
              </Field>
              <Field label="Email (optional)">
                <Input
                  name="email"
                  defaultValue={customer?.email ?? ""}
                  readOnly={!!customer}
                  type="email"
                />
              </Field>
            </section>
            <section className="space-y-4">
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#60716b]">
                Vehicle
              </p>
              <div className="grid grid-cols-[0.7fr_1fr] gap-3">
                <Field label="Year">
                  <Input
                    name="year"
                    defaultValue={vehicle?.year ?? ""}
                    readOnly={!!vehicle}
                    inputMode="numeric"
                    required
                  />
                </Field>
                <Field label="Make">
                  <Input
                    name="make"
                    defaultValue={vehicle?.make ?? ""}
                    readOnly={!!vehicle}
                    required
                  />
                </Field>
              </div>
              <Field label="Model">
                <Input
                  name="model"
                  defaultValue={vehicle?.model ?? ""}
                  readOnly={!!vehicle}
                  required
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Color">
                  <Input
                    name="color"
                    defaultValue={vehicle?.color ?? ""}
                    readOnly={!!vehicle}
                    required
                  />
                </Field>
                <Field label="License plate">
                  <Input
                    name="plate"
                    defaultValue={vehicle?.plate ?? ""}
                    readOnly={!!vehicle}
                    required
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Mileage">
                  <Input name="mileage" inputMode="numeric" required />
                </Field>
                <Field label="VIN (optional)">
                  <Input
                    name="vin"
                    defaultValue={vehicle?.vin ?? ""}
                    readOnly={!!vehicle}
                  />
                </Field>
              </div>
            </section>
          </div>
          <section className="border-t border-[#e1e6e2] bg-[#fbfcfb] px-6 py-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#60716b]">
                  Customer requests
                </p>
                <p className="mt-1 text-sm text-[#60716b]">
                  Keep each concern separate so it can become its own service
                  later.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRequests((items) => [...items, ""])}
                className="border-[#cbd5cf] text-[#245144]"
              >
                <Plus className="size-4" />
                Add request
              </Button>
            </div>
            <div className="space-y-3">
              {requests.map((request, index) => (
                <div key={index} className="flex gap-2">
                  <Textarea
                    value={request}
                    onChange={(event) =>
                      setRequests((items) =>
                        items.map((item, itemIndex) =>
                          itemIndex === index ? event.target.value : item,
                        ),
                      )
                    }
                    required={index === 0}
                    placeholder={
                      index
                        ? "Another request"
                        : "For example: grinding when braking"
                    }
                    className="min-h-20 resize-y border-[#cbd5cf] bg-white text-base shadow-none"
                  />
                  {requests.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="mt-1 text-[#60716b]"
                      onClick={() =>
                        setRequests((items) =>
                          items.filter((_, itemIndex) => itemIndex !== index),
                        )
                      }
                      aria-label="Remove request"
                    >
                      <X className="size-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
            {error && (
              <p role="alert" className="mt-3 text-sm text-[#9e302a]">
                {error}
              </p>
            )}
          </section>
          <DialogFooter className="border-t border-[#e1e6e2] px-6 py-4">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              className="text-[#4c5e56]"
            >
              Cancel
            </Button>
            <Button
              disabled={busy}
              type="submit"
              className="bg-[#1d6a57] text-white hover:bg-[#165443]"
            >
              {busy && <LoaderCircle className="size-4 animate-spin" />}Create
              job <ChevronRight className="size-4" />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AddService({
  job,
  request,
  open,
  onOpenChange,
  refresh,
}: {
  job: JobDetail;
  request: CustomerRequest | null;
  open: boolean;
  onOpenChange: (value: boolean) => void;
  refresh: () => Promise<void>;
}) {
  const [approvalRequired, setApprovalRequired] = useState(true);
  const [parts, setParts] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const dollars = Number(form.get("price"));
    try {
      await api(`/api/v1/jobs/${job.id}/services`, {
        method: "POST",
        body: JSON.stringify({
          title: form.get("title"),
          description: form.get("description") || null,
          origin: form.get("origin"),
          labor_description: form.get("labor_description"),
          labor_cents: Math.round(dollars * 100),
          parts: parts.map((_, i) => ({
            description: form.get("part" + i),
            quantity: Number(form.get("qty" + i)),
            unit_cents: Math.round(Number(form.get("unit" + i)) * 100),
          })),
          customer_approval_required: approvalRequired,
          request_ids: request ? [request.id] : [],
        }),
      });
      await refresh();
      onOpenChange(false);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not create service.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg rounded-xl border-[#d8dfda] bg-white p-0 shadow-2xl">
        <DialogHeader className="border-b border-[#e1e6e2] px-6 py-5 text-left">
          <DialogTitle className="font-[family-name:var(--font-display)] text-2xl text-[#15332e]">
            {request ? "Create service for request" : "Add discovered service"}
          </DialogTitle>
          <DialogDescription>
            {request
              ? "The customer's wording is carried into the service and stays linked."
              : "Every service receives a clear work authorization."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4 px-6 py-5">
          {request && (
            <div className="rounded-md border border-[#d7e4dc] bg-[#f3f8f5] px-3 py-2 text-sm text-[#34554a]">
              <span className="font-semibold">Customer request:</span>{" "}
              {request.description}
            </div>
          )}
          <Field label="Service title">
            <Input
              name="title"
              required
              defaultValue={request?.description}
              placeholder="Replace front brake pads"
            />
          </Field>
          <Field label="Work description">
            <Textarea
              name="description"
              defaultValue={request?.description}
              placeholder="What will be done?"
              className="min-h-20"
            />
          </Field>
          <Field label="Why this service">
            <select
              name="origin"
              defaultValue={request ? "REQUESTED" : "DISCOVERED"}
              className="h-10 w-full rounded-md border border-[#cbd5cf] bg-white px-3 text-sm outline-none focus:border-[#1d6a57]"
            >
              <option value="DISCOVERED">Discovered during inspection</option>
              <option value="REQUESTED">Requested by customer</option>
            </select>
          </Field>
          <div className="grid grid-cols-[1fr_8rem] gap-3">
            <Field label="Labor / item">
              <Input
                name="labor_description"
                required
                placeholder="Brake service"
              />
            </Field>
            <Field label="Price">
              <Input
                name="price"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                required
                placeholder="0.00"
              />
            </Field>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => setParts((v) => [...v, v.length])}
          >
            Add part
          </Button>
          {parts.map((_, i) => (
            <div key={i} className="grid grid-cols-[2fr_1fr_1fr] gap-2">
              <Input
                required
                name={"part" + i}
                aria-label="Part number or description"
                placeholder="Part description"
              />
              <Input
                required
                aria-label="Quantity"
                name={"qty" + i}
                type="number"
                min="1"
                defaultValue="1"
              />
              <Input
                required
                aria-label="Unit price"
                name={"unit" + i}
                type="number"
                min="0"
                step=".01"
                placeholder="Price"
              />
            </div>
          ))}
          <label className="flex cursor-pointer items-start gap-3 rounded-md border border-[#d9e2dd] bg-[#f8faf8] p-3">
            <input
              type="checkbox"
              checked={approvalRequired}
              onChange={(event) => setApprovalRequired(event.target.checked)}
              className="mt-1 size-4 accent-[#1d6a57]"
            />
            <span>
              <strong className="block text-sm text-[#244239]">
                Customer approval required
              </strong>
              <span className="mt-0.5 block text-sm text-[#60716b]">
                Turn this off for work you are authorized to approve internally.
              </span>
            </span>
          </label>
          {error && (
            <p role="alert" className="text-sm text-[#9e302a]">
              {error}
            </p>
          )}
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={busy}
              type="submit"
              className="bg-[#1d6a57] text-white hover:bg-[#165443]"
            >
              {busy && <LoaderCircle className="size-4 animate-spin" />}Create
              proposal
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function JobWorkspace({
  job,
  back,
  refresh,
}: {
  job: JobDetail;
  back: () => void;
  refresh: () => Promise<void>;
}) {
  const [serviceOpen, setServiceOpen] = useState(false);
  const [serviceRequest, setServiceRequest] = useState<CustomerRequest | null>(
    null,
  );
  const [savingStatus, setSavingStatus] = useState<string | null>(null);
  const [statusError, setStatusError] = useState("");
  async function updateStatus(service: Service, status: string, source?: string) {
    const serviceId = service.id;
    setSavingStatus(serviceId);
    setStatusError("");
    try {
      await api(`/api/v1/services/${serviceId}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          source,
          proposal_id: service.proposal?.id,
        }),
      });
      await refresh();
    } catch (reason) {
      setStatusError(
        reason instanceof Error
          ? reason.message
          : "Could not update service status.",
      );
    } finally {
      setSavingStatus(null);
    }
  }
  return (
    <main className="min-h-svh bg-[#f4f7f5] text-[#17342e]">
      <header className="flex h-[4.5rem] items-center justify-between border-b border-[#dce4df] bg-[#fbfcfb] px-4 sm:px-7">
        <Button variant="ghost" onClick={back} className="text-[#36574c]">
          <ArrowLeft className="size-4" />
          All jobs
        </Button>
        <span className="text-sm font-semibold text-[#52655d]">
          JOB-{job.number}
        </span>
      </header>
      <div className="mx-auto max-w-[76rem] px-4 py-7 sm:px-7 sm:py-9">
        <div className="flex flex-col justify-between gap-5 border-b border-[#d9e2dd] pb-7 md:flex-row md:items-end">
          <div>
            <p className="text-sm font-medium text-[#5e7169]">
              {job.status === "OPEN" ? "Open job" : "Closed job"}
            </p>
            <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl font-semibold text-[#15332e] sm:text-4xl">
              {job.customer}
            </h1>
            <p className="mt-2 text-sm text-[#60716b]">
              {job.phone}
              {job.email ? ` · ${job.email}` : ""} · {job.vehicle} · {job.color}{" "}
              · {job.plate} · {job.mileage.toLocaleString()} mi
            </p>
          </div>
          <Button
            disabled={job.status !== "OPEN"}
            onClick={() => {
              setServiceRequest(null);
              setServiceOpen(true);
            }}
            className="h-10 bg-[#1d6a57] text-white hover:bg-[#165443]"
          >
            <Plus className="size-4" />
            Add discovered service
          </Button>
        </div>
        <div className="mt-7 grid items-start gap-6 md:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]">
          <section>
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#5e7169]">Intake</p>
                <h2 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-semibold text-[#15332e]">
                  Customer requests
                </h2>
              </div>
              <span className="text-sm text-[#60716b]">
                {job.requests.length} recorded
              </span>
            </div>
            <div className="mt-4 grid gap-3">
              {job.requests.map((request) => (
                <article
                  key={request.id}
                  className="flex flex-col gap-4 border border-[#d9e2dd] bg-white p-4 shadow-sm "
                >
                  <div className="min-w-0">
                    <p className="text-[0.9375rem] font-medium leading-6 text-[#29483e]">
                      {request.description}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {request.services.length === 0 ? (
                        <span className="rounded-full bg-[#f0f3f1] px-2.5 py-1 text-xs font-semibold text-[#60716b]">
                          Not assessed
                        </span>
                      ) : request.services.length === 1 ? (
                        <>
                          <Status status={request.services[0].status} />
                          {request.services[0].title !==
                            request.description && (
                            <span className="text-xs text-[#708078]">
                              {request.services[0].title}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="rounded-full bg-[#edf3ef] px-2.5 py-1 text-xs font-semibold text-[#466158]">
                          {request.services.length} related services
                        </span>
                      )}
                    </div>
                  </div>
                  {request.services.length === 0 ? (
                    <Button
                      disabled={job.status !== "OPEN"}
                      variant="outline"
                      onClick={() => {
                        setServiceRequest(request);
                        setServiceOpen(true);
                      }}
                      className="shrink-0 border-[#b9ccc2] text-[#1d6a57] hover:bg-[#edf5f0]"
                    >
                      <Plus className="size-4" />
                      Create service
                    </Button>
                  ) : null}
                </article>
              ))}
            </div>
          </section>
          <div>
            <section>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-[#5e7169]">
                    Work authorization
                  </p>
                  <h2 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-semibold text-[#15332e]">
                    Services
                  </h2>
                </div>
                <span className="text-sm text-[#60716b]">
                  {job.services.length} total
                </span>
              </div>
              {statusError && (
                <p
                  role="alert"
                  className="mt-4 rounded-md bg-[#fff0ef] px-3 py-2 text-sm text-[#9e302a]"
                >
                  {statusError}
                </p>
              )}
              <div className="mt-5 space-y-4">
                {job.services.length ? (
                  job.services.map((service) => (
                    <article
                      key={service.id}
                      className="border border-[#d9e2dd] bg-white p-5 shadow-sm"
                    >
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-[family-name:var(--font-display)] text-xl font-semibold text-[#1f4037]">
                              {service.title}
                            </h3>
                            <Status status={service.status} />
                          </div>
                          {service.description && (
                            <p className="mt-2 text-sm leading-6 text-[#60716b]">
                              {service.description}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="rounded bg-[#edf3ef] px-2 py-1 text-xs font-semibold text-[#466158]">
                            {service.origin === "DISCOVERED"
                              ? "Discovered"
                              : "Requested"}
                          </span>
                          <label>
                            <span className="sr-only">
                              Status for {service.title}
                            </span>
                            <select
                              aria-label={`Status for ${service.title}`}
                              value={service.status}
                              disabled={
                                job.status !== "OPEN" ||
                                savingStatus === service.id
                              }
                              onChange={(event) =>
                                updateStatus(service, event.target.value)
                              }
                              className="h-8 rounded-md border border-[#bdccc4] bg-white px-2 text-xs font-semibold text-[#36584c] outline-none disabled:opacity-50"
                            >
                              <option value="OPEN">Open</option>
                              <option value="WAITING_FOR_CUSTOMER">
                                Waiting on customer
                              </option>
                              <optgroup
                                label="Authorized work"
                                disabled={service.proposal?.status !== "APPROVED"}
                              >
                                <option value="APPROVED">Approved</option>
                                <option value="IN_PROGRESS">In progress</option>
                                <option value="COMPLETED">Completed</option>
                              </optgroup>
                              <option value="CANCELLED">Cancelled</option>
                            </select>
                          </label>
                        </div>
                      </div>
                      {service.proposal?.status === "PENDING" &&
                        job.status === "OPEN" && (
                          <form
                            key={service.proposal.id}
                            className="mt-3 flex flex-wrap items-center gap-3 text-sm"
                            onSubmit={(event) => {
                              event.preventDefault();
                              const form = new FormData(event.currentTarget);
                              void updateStatus(service, "APPROVED", String(form.get("source")));
                            }}
                          >
                            <label>
                              Approval source{" "}
                              <select
                                name="source"
                                aria-label={"Approval source for " + service.title}
                                required
                                defaultValue=""
                              >
                                <option value="">Choose source</option>
                                <option value="PHONE">Phone</option>
                                <option value="IN_PERSON">In person</option>
                                <option value="CHAT">Chat</option>
                              </select>
                            </label>
                            <Button type="submit" disabled={savingStatus === service.id}>
                              Record approval for {money(service.proposal.subtotal_cents)}
                            </Button>
                          </form>
                        )}
                      {service.proposal && (
                        <div className="mt-5 border-t border-[#e5ebe7] pt-4">
                          <div className="flex items-end justify-between gap-3">
                            <div>
                              <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#60716b]">
                                {service.proposal.customer_approval_required
                                  ? "Customer proposal"
                                  : "Internally authorized work"}
                              </p>
                              {service.proposal.items.map((item, index) => (
                                <p
                                  key={index}
                                  className="mt-1 text-sm text-[#465e55]"
                                >
                                  {item.description}
                                </p>
                              ))}
                            </div>
                            <div className="text-right">
                              <p className="font-[family-name:var(--font-display)] text-2xl font-semibold text-[#15332e]">
                                {money(service.proposal.subtotal_cents)}
                              </p>
                              <p className="mt-1 text-xs font-semibold uppercase tracking-[0.06em] text-[#60716b]">
                                {service.proposal.status.toLowerCase()}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                      {job.status === "OPEN" &&
                        service.proposal &&
                        !["COMPLETED", "CANCELLED"].includes(
                          service.status,
                        ) && (
                          <RevisionForm
                            key={service.proposal.id}
                            job={job.id}
                            proposal={service.proposal.id}
                            refresh={refresh}
                          />
                        )}
                    </article>
                  ))
                ) : (
                  <div className="border border-dashed border-[#c8d6ce] bg-[#fbfcfb] px-6 py-12 text-center">
                    <Wrench className="mx-auto size-6 text-[#789087]" />
                    <p className="mt-3 font-[family-name:var(--font-display)] text-xl font-semibold text-[#28463d]">
                      No services yet
                    </p>
                    <p className="mt-1 text-sm text-[#6b7d74]">
                      Add the first finding or requested repair when you are
                      ready.
                    </p>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[76rem] px-4">
        <ServiceUpdates
          id={job.id}
          open={job.status === "OPEN"}
          services={job.services}
        />
        <Billing id={job.id} open={job.status === "OPEN"} refresh={refresh} />
        <CustomerAccess key={job.id} id={job.id} open={job.status === "OPEN"} />
      </div>
      <AddService
        key={String(serviceOpen) + (serviceRequest?.id ?? "")}
        job={job}
        request={serviceRequest}
        open={serviceOpen}
        onOpenChange={setServiceOpen}
        refresh={refresh}
      />
    </main>
  );
}

function SideNav({
  account,
  open,
  close,
  navigate,
  active,
}: {
  active: string;
  navigate: (name: string) => void;
  account: Account;
  open: boolean;
  close: () => void;
}) {
  const initials = account.display_name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const items: Array<[string, typeof ClipboardList]> = [
    ["Jobs", ClipboardList],
    ["Customers", UsersRound],
    ["Vehicles", CarFront],
    ["Invoices", FileText],
  ];
  return (
    <aside
      className={`fixed inset-y-0 left-0 z-40 flex w-[17.5rem] flex-col border-r border-[#dce4df] bg-[#133d35] px-4 py-5 text-[#eff8f4] transition-transform lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}
    >
      <div className="flex items-center justify-between px-2">
        <Brand />
        <Button
          aria-label="Close navigation"
          variant="ghost"
          size="icon-sm"
          className="text-[#d6e5de] lg:hidden"
          onClick={close}
        >
          <X />
        </Button>
      </div>
      <p className="mt-9 px-2 text-xs font-semibold uppercase tracking-[0.1em] text-[#9fb9ae]">
        Workspace
      </p>
      <nav className="mt-3 space-y-1">
        {items.map(([name, Icon], index) => {
          const NavIcon = Icon as typeof ClipboardList;
          return (
            <button
              key={name}
              onClick={() => navigate(name)}
              className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-[0.9375rem] font-medium ${active === name ? "bg-[#286451] text-white" : "text-[#c9dcd3] hover:bg-white/10 hover:text-white"}`}
            >
              <NavIcon className="size-4.5" />
              {name}
            </button>
          );
        })}
      </nav>
      <p className="mt-8 px-2 text-xs font-semibold uppercase tracking-[0.1em] text-[#9fb9ae]">
        Manage
      </p>
      <nav className="mt-3 space-y-1">
        <button
          onClick={() => navigate("Archived")}
          className="flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-[0.9375rem] font-medium text-[#c9dcd3]"
        >
          <Archive className="size-4.5" />
          Archived
        </button>
        <button
          className="flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-[0.9375rem] font-medium text-[#c9dcd3]"
          onClick={() => navigate("Settings")}
        >
          <Settings className="size-4.5" />
          Settings
        </button>
      </nav>
      <div className="mt-auto flex items-center gap-3 border-t border-white/10 px-2 pt-5">
        <span className="grid size-9 place-items-center rounded-full bg-[#d7e8de] text-sm font-bold text-[#163c33]">
          {initials}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            {account.display_name}
          </p>
          <p className="truncate text-xs text-[#9fb9ae]">{account.shop_name}</p>
        </div>
      </div>
    </aside>
  );
}

function Invoices({ openJob }: { openJob: (id: string) => void }) {
  const [rows, setRows] = useState<
      {
        job: string;
        number: number;
        customer: string;
        status: string;
        payment: string;
        total: number;
      }[]
    >([]),
    [error, setError] = useState("");
  useEffect(() => {
    api<typeof rows>("/api/v1/invoices")
      .then(setRows)
      .catch((e) => setError(String(e)));
  }, []);
  return (
    <main className="space-y-4 p-6">
      <h1 className="text-3xl font-semibold">Invoices</h1>
      {error && <p role="alert">{error}</p>}
      {!rows.length && !error && <p>No invoices yet.</p>}
      {rows.map((r) => (
        <button
          key={r.job}
          onClick={() => openJob(r.job)}
          className="block w-full border-b py-3 text-left"
        >
          INV-{r.number} · {r.customer} · {money(r.total)} ·{" "}
          {r.status.toLowerCase()} · {r.payment.toLowerCase()}
        </button>
      ))}
    </main>
  );
}
function WorkspaceDirectory({
  view,
  jobs,
  openJob,
}: {
  view: string;
  jobs: Job[];
  openJob: (id: string) => void;
}) {
  const [entries, setEntries] = useState<CustomerEntry[]>([]),
    [query, setQuery] = useState(""),
    [selected, setSelected] = useState("");
  const [settings, setSettings] = useState<{
    name: string;
    state: string;
    phone: string;
    rate: number;
    sms: boolean;
    email: boolean;
  } | null>(null);
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    setQuery("");
    setSelected("");
    setFeedback("");
    if (view === "Settings")
      api<NonNullable<typeof settings>>("/api/v1/settings")
        .then(setSettings)
        .catch((e) => setFeedback(String(e)));
    else
      api<CustomerEntry[]>("/api/v1/directory")
        .then(setEntries)
        .catch((e) => setFeedback(String(e)));
  }, [view]);
  return (
    <main className="mx-auto max-w-4xl space-y-4 p-6">
      <h1 className="text-3xl font-semibold">{view}</h1>
      {feedback && <p role="status">{feedback}</p>}
      {view === "Settings" ? (
        settings && (
          <>
            <form
              className="grid max-w-md gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                try {
                  await api("/api/v1/settings", {
                    method: "POST",
                    body: JSON.stringify({
                      name: f.get("name"),
                      state: f.get("state"),
                      rate: Number(f.get("rate")),
                      phone: f.get("phone"),
                      sms: f.has("sms"),
                      email: f.has("email"),
                    }),
                  });
                  setFeedback("Settings saved.");
                } catch (e) {
                  setFeedback(String(e));
                }
              }}
            >
              <Field label="Shop name">
                <Input name="name" required defaultValue={settings.name} />
              </Field>
              <Field label="State">
                <Input
                  name="state"
                  required
                  maxLength={2}
                  defaultValue={settings.state}
                />
              </Field>
              <Field label="Default tax (%)">
                <Input
                  name="rate"
                  type="number"
                  min="0"
                  max="99"
                  step=".001"
                  defaultValue={settings.rate}
                />
              </Field>
              <Field label="Mechanic phone">
                <Input name="phone" defaultValue={settings.phone} />
              </Field>
              <label>
                <input
                  type="checkbox"
                  name="sms"
                  defaultChecked={settings.sms}
                />{" "}
                SMS notifications
              </label>
              <label>
                <input
                  type="checkbox"
                  name="email"
                  defaultChecked={settings.email}
                />{" "}
                Email notifications
              </label>
              <Button>Save settings</Button>
            </form>
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const { token } = await api<{ token: string }>(
                    "/api/v1/team/invite",
                    {
                      method: "POST",
                      body: JSON.stringify({
                        email: new FormData(e.currentTarget).get("email"),
                      }),
                    },
                  );
                  setFeedback(
                    "Invite link: " + location.origin + "/account#" + token,
                  );
                } catch (e) {
                  setFeedback(String(e));
                }
              }}
            >
              <Input
                name="email"
                type="email"
                required
                aria-label="Mechanic email"
                placeholder="Mechanic email"
              />
              <Button>Create invite</Button>
            </form>
            {process.env.NODE_ENV === "development" &&
              process.env.NEXT_PUBLIC_DEBUG_RESET === "true" && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await api("/api/v1/dev/reset", {
                        method: "POST",
                        body: JSON.stringify({
                          confirmation: new FormData(e.currentTarget).get(
                            "confirmation",
                          ),
                        }),
                      });
                      location.reload();
                    } catch (e) {
                      setFeedback(String(e));
                    }
                  }}
                >
                  <label>
                    Clear this shop's customers, vehicles and jobs
                    <Input
                      name="confirmation"
                      placeholder="Type RESET JOB DATA"
                      required
                    />
                  </label>
                  <Button variant="destructive">Reset job data</Button>
                </form>
              )}
          </>
        )
      ) : (
        <>
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search directory"
            placeholder="Search name, phone or vehicle"
          />
          {entries.map((c) => {
            const name = c.first_name + " " + c.last_name;
            const vehicles = c.vehicles.filter((v) =>
              (name + " " + v.make + " " + v.model + " " + v.plate)
                .toLowerCase()
                .includes(query.toLowerCase()),
            );
            if (
              view === "Vehicles"
                ? !vehicles.length
                : !(name + " " + c.phone)
                    .toLowerCase()
                    .includes(query.toLowerCase())
            )
              return null;
            return (
              <section key={c.id} className="border-b py-3">
                <button
                  className="text-left font-semibold"
                  onClick={() => setSelected(selected === c.id ? "" : c.id)}
                >
                  {name} · {c.phone}
                </button>
                {view === "Vehicles" &&
                  vehicles.map((v) => (
                    <p key={v.id}>
                      {v.year} {v.make} {v.model} · {v.plate}
                    </p>
                  ))}
                {selected === c.id &&
                  jobs
                    .filter((j) => !j.archived && j.customer_id === c.id)
                    .map((j) => (
                      <Button
                        key={j.id}
                        variant="ghost"
                        onClick={() => openJob(j.id)}
                      >
                        JOB-{j.number} · {j.vehicle}
                      </Button>
                    ))}
              </section>
            );
          })}
        </>
      )}
    </main>
  );
}
export default function Home() {
  const [account, setAccount] = useState<Account | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState("Jobs");
  const [filter, setFilter] = useState<Filter>("Active");
  const [query, setQuery] = useState("");
  const [newJobOpen, setNewJobOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedJob, setSelectedJob] = useState<JobDetail | null>(null);
  const [openingJob, setOpeningJob] = useState(false);
  async function refresh() {
    try {
      setError("");
      setJobs(await api<Job[]>("/api/v1/dashboard"));
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not load jobs.",
      );
    }
  }
  async function openJob(jobId: string) {
    try {
      setOpeningJob(true);
      setError("");
      setSelectedJob(await api<JobDetail>(`/api/v1/jobs/${jobId}`));
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not load job.",
      );
    } finally {
      setOpeningJob(false);
    }
  }
  async function refreshSelectedJob() {
    if (!selectedJob) return;
    const job = await api<JobDetail>(`/api/v1/jobs/${selectedJob.id}`);
    setSelectedJob(job);
    await refresh();
  }
  async function signOut() {
    await api("/api/v1/auth/logout", { method: "POST" }).catch(() => undefined);
    setAccount(null);
    setJobs([]);
  }
  useEffect(() => {
    api<Account>("/api/v1/auth/me")
      .then(async (current) => {
        setAccount(current);
        await refresh();
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);
  const shown = useMemo(
    () =>
      jobs.filter((job) => {
        const q = query.toLowerCase();
        const matches =
          !q ||
          [
            `JOB-${job.number}`,
            job.customer,
            job.phone,
            job.vehicle,
            job.plate,
          ].some((item) => item.toLowerCase().includes(q));
        const inView =
          filter === "Active"
            ? ["OPEN", "WAITING_FOR_CUSTOMER"].includes(job.status)
            : filter === "Waiting"
              ? job.status === "WAITING_FOR_CUSTOMER"
              : filter === "Completed"
                ? job.status === "COMPLETED"
                : false;
        return (
          matches &&
          (filter === "Archived"
            ? job.archived
            : !job.archived &&
              (view === "Invoices" ? job.status === "COMPLETED" : inView))
        );
      }),
    [jobs, filter, query, view],
  );
  const waitingRequests = jobs.reduce(
    (total, job) => total + (job.archived ? 0 : job.waiting_requests),
    0,
  );
  const waitingJobs = jobs.filter(
    (job) => !job.archived && job.status === "WAITING_FOR_CUSTOMER",
  ).length;
  const unreadJobs = jobs.filter((j) => !j.archived && j.unread_messages > 0);
  if (loading)
    return (
      <main className="grid min-h-svh place-items-center bg-[#f4f7f5] text-[#527168]">
        <LoaderCircle className="size-6 animate-spin" />
      </main>
    );
  if (!account)
    return (
      <Auth
        onAuthenticated={async (current) => {
          setAccount(current);
          await refresh();
        }}
      />
    );
  if (selectedJob)
    return (
      <JobWorkspace
        job={selectedJob}
        back={() => {
          setSelectedJob(null);
          void refresh();
        }}
        refresh={refreshSelectedJob}
      />
    );
  return (
    <main className="min-h-svh bg-[#f4f7f5] text-[#17342e]">
      <SideNav
        active={view}
        navigate={(name) => {
          setView(name === "Archived" ? "Jobs" : name);
          setFilter(name === "Archived" ? "Archived" : "Active");
          setMobileNavOpen(false);
          setQuery("");
        }}
        account={account}
        open={mobileNavOpen}
        close={() => setMobileNavOpen(false)}
      />
      {mobileNavOpen && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-[#0c2822]/45 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <section className="lg:pl-[17.5rem]">
        <header className="flex h-[4.5rem] items-center justify-between border-b border-[#dce4df] bg-[#fbfcfb] px-4 sm:px-7">
          <div className="flex items-center gap-3">
            <Button
              aria-label="Open navigation"
              variant="ghost"
              size="icon-sm"
              className="lg:hidden"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu />
            </Button>
            <p className="text-sm font-medium text-[#52655d]">
              {account.shop_name}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notifications"
              className="relative text-[#52655d]"
            >
              <Bell />
              {waitingJobs > 0 && (
                <span className="absolute right-2 top-2 size-1.5 rounded-full bg-[#c35c3a]" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Sign out"
              className="text-[#52655d]"
              onClick={signOut}
            >
              <LogOut />
            </Button>
          </div>
        </header>
        {view === "Invoices" ? (
          <Invoices openJob={openJob} />
        ) : ["Customers", "Vehicles", "Settings"].includes(view) ? (
          <WorkspaceDirectory view={view} jobs={jobs} openJob={openJob} />
        ) : (
          <div className="mx-auto max-w-[92rem] px-4 py-7 sm:px-7 sm:py-9">
            <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div>
                <p className="text-sm font-medium text-[#5e7169]">
                  Your workday
                </p>
                <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl font-semibold text-[#15332e] sm:text-4xl">
                  {view}
                </h1>
              </div>
              <Button
                onClick={() => setNewJobOpen(true)}
                className="h-10 bg-[#1d6a57] text-white hover:bg-[#165443]"
              >
                <Plus className="size-4" />
                New job
              </Button>
            </div>
            {unreadJobs.length > 0 && (
              <section
                aria-label="Unread job conversations"
                className="mt-5 border-l-4 border-[#1d6a57] bg-white p-3"
              >
                <strong>New messages</strong>
                {unreadJobs.map((j) => (
                  <Button
                    key={j.id}
                    variant="ghost"
                    onClick={() => openJob(j.id)}
                  >
                    JOB-{j.number} · {j.customer} ({j.unread_messages})
                  </Button>
                ))}
              </section>
            )}
            <button
              type="button"
              onClick={() => setFilter("Waiting")}
              className="mt-7 flex w-full items-center justify-between gap-3 rounded-lg border border-[#e0c893] bg-[#fff9e9] px-4 py-3 text-left shadow-sm hover:bg-[#fff5da] sm:px-5"
            >
              <span className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-full bg-[#f4dfac] text-[#85541a]">
                  <MessageSquareText className="size-4.5" />
                </span>
                <span>
                  <strong className="text-sm font-semibold text-[#573f1e]">
                    {waitingRequests
                      ? `${waitingRequests} ${waitingRequests === 1 ? "request" : "requests"} waiting on a customer`
                      : waitingJobs
                        ? "Discovered work waiting on a customer"
                        : "No requests waiting on a customer"}
                  </strong>
                  <span className="ml-2 hidden text-sm text-[#795e35] sm:inline">
                    Customer messages and decisions will appear here.
                  </span>
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-[#85541a]" />
            </button>
            <div className="mt-8 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex gap-1 overflow-x-auto rounded-md bg-[#e8eeea] p-1">
                {(["Active", "Waiting", "Completed", "Archived"] as const).map(
                  (item) => (
                    <button
                      key={item}
                      onClick={() => setFilter(item)}
                      className={`h-8 whitespace-nowrap rounded px-3 text-sm font-semibold ${filter === item ? "bg-white text-[#183b32] shadow-sm" : "text-[#66786f]"}`}
                    >
                      {item}
                      {item === "Waiting" && waitingJobs
                        ? ` (${waitingJobs} ${waitingJobs === 1 ? "job" : "jobs"})`
                        : ""}
                    </button>
                  ),
                )}
              </div>
              <label className="flex h-10 w-full max-w-md items-center gap-2 rounded-md border border-[#cfd9d3] bg-white px-3 shadow-sm">
                <Search className="size-4 text-[#6b7d74]" />
                <span className="sr-only">Search jobs</span>
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#839189]"
                  placeholder="Search customer, vehicle, plate, or job #"
                />
              </label>
            </div>
            {error && (
              <p
                role="alert"
                className="mt-4 rounded-md bg-[#fff0ef] px-4 py-3 text-sm text-[#9e302a]"
              >
                {error}
              </p>
            )}
            <div className="mt-5 overflow-hidden rounded-lg border border-[#d9e2dd] bg-white shadow-sm">
              <div className="hidden grid-cols-[1.25fr_1.5fr_1fr_1.15fr_3rem] gap-5 border-b border-[#e3e9e5] bg-[#f8faf8] px-5 py-3 text-xs font-bold uppercase tracking-[0.08em] text-[#75857d] md:grid">
                <span>Customer</span>
                <span>Vehicle</span>
                <span>Status</span>
                <span>Received</span>
                <span />
              </div>
              <div className="divide-y divide-[#e5ebe7]">
                {shown.length ? (
                  shown.map((job) => (
                    <button
                      key={job.id}
                      disabled={openingJob}
                      onClick={async () => {
                        if (job.archived) {
                          try {
                            await api(`/api/v1/jobs/${job.id}/archive`, {
                              method: "POST",
                              body: JSON.stringify({ archived: false }),
                            });
                            await refresh();
                          } catch (e) {
                            setError(String(e));
                            return;
                          }
                        }
                        await openJob(job.id);
                      }}
                      className="grid w-full gap-2 px-5 py-4 text-left hover:bg-[#f7faf8] disabled:opacity-60 md:grid-cols-[1.25fr_1.5fr_1fr_1.15fr_3rem] md:items-center md:gap-5"
                    >
                      <span>
                        <span className="block text-[0.9375rem] font-semibold text-[#1f4037]">
                          {job.customer}
                        </span>
                        <span className="mt-0.5 block text-xs text-[#708078]">
                          JOB-{job.number} · {job.phone}
                          {job.archived ? " · Restore and open" : ""}
                          {job.unread_messages > 0
                            ? ` · ${job.unread_messages} unread`
                            : ""}
                        </span>
                      </span>
                      <span>
                        <span className="block text-[0.9375rem] font-medium text-[#314b42]">
                          {job.vehicle}
                        </span>
                        <span className="mt-0.5 block text-xs text-[#708078]">
                          {job.plate}
                        </span>
                      </span>
                      <span className="mt-1 md:mt-0">
                        <Status status={job.status} />
                      </span>
                      <span className="text-sm text-[#566960]">
                        {new Date(job.received_at).toLocaleString([], {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                      <MoreHorizontal className="hidden justify-self-end text-[#718279] md:block" />
                    </button>
                  ))
                ) : (
                  <div className="px-5 py-14 text-center">
                    <p className="font-[family-name:var(--font-display)] text-xl font-semibold text-[#28463d]">
                      No jobs match this view
                    </p>
                    <p className="mt-1 text-sm text-[#6b7d74]">
                      Open a job to start tracking a customer’s work.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
      <NewJob
        open={newJobOpen}
        onOpenChange={setNewJobOpen}
        refresh={refresh}
      />
    </main>
  );
}
