"use client";

import { useState } from "react";
import { ArrowRight, BellRing, Check, Database, Loader2, Mail } from "lucide-react";
import type { AdminTenant, SubscriptionMethod } from "@/lib/admin-types";
import { addPeriod, PLAN_LIST, planById, PLANS, periodPrice, TRIAL_DAYS, type BillingCycle, type PlanId, type PlanInfo, type TenantStatus } from "@/lib/plans";
import { dueInfo, field, Field, fmtDate, inr, localDay, Modal, Pill, reminderMailto, toSlug } from "./kit";

export const METHOD_LABEL: Record<SubscriptionMethod, string> = { upi: "UPI", bank: "Bank transfer", card: "Card", cash: "Cash", online: "Online (Razorpay)", other: "Other" };

export function AddClientModal({ onClose, onSubmit }: { onClose: () => void; onSubmit: (payload: Record<string, unknown>) => Promise<boolean> }) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [staffPin, setStaffPin] = useState("1234");
  const [plan, setPlan] = useState<PlanId>(PLAN_LIST[0].id);
  const [status, setStatus] = useState<TenantStatus>("trial");
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");
  const [notes, setNotes] = useState("");
  const [paid, setPaid] = useState(false);
  const [method, setMethod] = useState<SubscriptionMethod>("upi");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await onSubmit({
      name,
      slug,
      ownerName,
      ownerEmail,
      staffPin,
      plan,
      status,
      billingCycle,
      notes,
      paymentReceived: status === "active" && paid,
      paymentMethod: method,
    });
    setBusy(false);
  };

  return (
    <Modal title="Add restaurant client" sub="Creates the restaurant's own Neon database and assigns the plan." onClose={onClose} width={520}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Restaurant name">
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slugEdited) setSlug(toSlug(e.target.value));
              }}
              placeholder="Spice Garden"
              className={field}
            />
          </Field>
          <Field label="URL slug (/r/…)">
            <input
              required
              value={slug}
              onChange={(e) => {
                setSlugEdited(true);
                setSlug(toSlug(e.target.value));
              }}
              placeholder="spice-garden"
              className={`${field} font-mono`}
            />
          </Field>
          <Field label="Owner name">
            <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} className={field} />
          </Field>
          <Field label="Owner email">
            <input type="email" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} className={field} />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Field label="Plan">
            <select value={plan} onChange={(e) => setPlan(e.target.value as PlanId)} className={field}>
              {PLAN_LIST.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Billing">
            <select value={billingCycle} onChange={(e) => setBillingCycle(e.target.value as BillingCycle)} className={field}>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
          </Field>
          <Field label="Start as">
            <select value={status} onChange={(e) => setStatus(e.target.value as TenantStatus)} className={field}>
              <option value="trial">Free trial</option>
              <option value="active">Active (paying)</option>
              <option value="suspended">Suspended</option>
            </select>
          </Field>
          <Field label="Staff PIN">
            <input required value={staffPin} onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, "").slice(0, 6))} className={`${field} font-mono`} />
          </Field>
        </div>

        <p className="rounded-2xl bg-leaf-50 px-3.5 py-2.5 text-[12px] font-bold text-leaf-600">
          {planById(plan).name}: {inr(periodPrice(plan, billingCycle))} / {billingCycle === "yearly" ? "year" : "month"} · {planById(plan).summary}
          {status === "trial" && ` · ${TRIAL_DAYS}-day free trial first`}
        </p>

        {status === "active" && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface px-3.5 py-2.5">
            <label className="flex flex-1 items-center gap-2 text-[12.5px] font-extrabold">
              <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="size-4 accent-[#7fa53a]" />
              First payment received ({inr(periodPrice(plan, billingCycle))})
            </label>
            {paid && (
              <select value={method} onChange={(e) => setMethod(e.target.value as SubscriptionMethod)} className="h-9 rounded-xl bg-white px-2.5 text-[12.5px] font-bold outline-none">
                {Object.entries(METHOD_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        <Field label="Notes">
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" className={field} />
        </Field>

        <button
          type="submit"
          disabled={busy || !name.trim() || slug.length < 2 || staffPin.length < 4}
          className="mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-45"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Database className="size-4" />}
          {busy ? "Creating the database…" : "Create client & database"}
        </button>
      </form>
    </Modal>
  );
}

export function RecordPaymentModal({
  tenants,
  tenantId,
  onClose,
  onSubmit,
}: {
  tenants: AdminTenant[];
  tenantId: string | null;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const [id, setId] = useState(tenantId ?? tenants[0]?.id ?? "");
  const t = tenants.find((x) => x.id === id);
  const [amount, setAmount] = useState(t ? String(periodPrice(t.plan, t.billingCycle)) : "");
  const [method, setMethod] = useState<SubscriptionMethod>("upi");
  const [paidAt, setPaidAt] = useState(() => localDay(Date.now()));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  // same rule as the server: renewals extend from the current paid-till date if it hasn't passed yet
  const [now] = useState(() => Date.now());
  const exp = t?.planExpiresAt ? new Date(t.planExpiresAt).getTime() : 0;
  const start = t && exp > now && t.status !== "trial" ? new Date(exp) : new Date(now);
  const end = t ? addPeriod(start, t.billingCycle) : null;

  return (
    <Modal title="Record a payment" sub="Saves an invoice and moves the client's paid-till date one billing period forward." onClose={onClose} width={480}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!t) return;
          setBusy(true);
          await onSubmit({ tenantId: t.id, amount: Number(amount), method, note, paidAt: new Date(`${paidAt}T12:00:00`).toISOString() });
          setBusy(false);
        }}
        className="space-y-3"
      >
        <Field label="Client">
          <select
            value={id}
            onChange={(e) => {
              setId(e.target.value);
              const n = tenants.find((x) => x.id === e.target.value);
              if (n) setAmount(String(periodPrice(n.plan, n.billingCycle)));
            }}
            className={field}
          >
            {tenants.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} — {PLANS[x.plan]?.name ?? x.plan} {x.billingCycle}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="Amount received (₹)">
            <input required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} className={field} />
          </Field>
          <Field label="Paid by">
            <select value={method} onChange={(e) => setMethod(e.target.value as SubscriptionMethod)} className={field}>
              {Object.entries(METHOD_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Payment date">
            <input type="date" required value={paidAt} max={localDay(now)} onChange={(e) => setPaidAt(e.target.value)} className={field} />
          </Field>
          <Field label="Reference / note">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="UPI ref, cheque no…" className={field} />
          </Field>
        </div>

        {t && end && (
          <div className="flex items-center gap-2.5 rounded-2xl bg-leaf-50 px-3.5 py-3 text-[12.5px] font-bold text-leaf-600">
            <span>{t.planExpiresAt ? fmtDate(t.planExpiresAt) : "Not set"}</span>
            <ArrowRight className="size-4" />
            <span className="font-extrabold">Paid till {fmtDate(end.getTime())}</span>
            {t.status !== "active" && <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-[10.5px]">becomes Active</span>}
          </div>
        )}

        <button
          type="submit"
          disabled={busy || !t || amount === "" || !Number.isFinite(Number(amount))}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-leaf-500 text-[14px] font-extrabold text-white hover:bg-leaf-600 disabled:opacity-45"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Save payment & invoice
        </button>
      </form>
    </Modal>
  );
}

export function RemindPaymentModal({
  tenant,
  plans,
  now,
  onClose,
  onSubmit,
}: {
  tenant: AdminTenant;
  plans?: readonly PlanInfo[];
  now: number;
  onClose: () => void;
  onSubmit: (message: string) => Promise<void>;
}) {
  const d = dueInfo(tenant, now);
  const plan = planById(tenant.plan, plans);
  const due = tenant.billingCycle === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;
  const defaultMsg =
    tenant.status === "trial"
      ? `Your free trial ${d.kind === "trial-ended" ? "has ended" : `ends on ${fmtDate(tenant.planExpiresAt)}`}. Pay ${inr(due)} (${tenant.billingCycle}) via Razorpay to activate your plan.`
      : d.kind === "overdue"
        ? `Your subscription payment (${inr(due)}) was due on ${fmtDate(tenant.planExpiresAt)}. Complete payment via Razorpay to continue uninterrupted.`
        : `Your ${plan.name} subscription (${inr(due)}) renews on ${fmtDate(tenant.planExpiresAt)}. Pay via Razorpay to renew or upgrade anytime.`;

  const [message, setMessage] = useState(tenant.paymentReminderMsg || defaultMsg);
  const [busy, setBusy] = useState(false);

  return (
    <Modal
      title={`Send payment reminder`}
      sub="Shows a live payment popup on the restaurant's counter with a Razorpay Pay button. When payment finishes and is verified, their plan activates or upgrades automatically."
      onClose={onClose}
      width={480}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          await onSubmit(message.trim());
          setBusy(false);
        }}
        className="space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface px-4 py-3">
          <div>
            <b className="block text-[14px] font-extrabold text-ink">{tenant.name}</b>
            <small className="text-[12px] font-semibold text-muted">
              {plan.name} · {tenant.billingCycle} · {inr(due)}
            </small>
          </div>
          <Pill cls={d.cls}>{d.label}</Pill>
        </div>

        <Field label="Message shown in popup">
          <textarea
            rows={3}
            maxLength={300}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write a short reminder message…"
            className="mt-1 w-full resize-none rounded-2xl bg-surface px-3.5 py-2.5 text-[13px] font-semibold text-ink outline-none focus:bg-white focus:ring-2 focus:ring-ink"
          />
          <span className="mt-1 block text-right text-[11px] font-semibold text-muted">{message.length}/300</span>
        </Field>

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-leaf-500 px-5 text-[13.5px] font-extrabold text-white hover:bg-leaf-600 disabled:opacity-45"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
            Send reminder popup
          </button>
          {tenant.ownerEmail && (
            <a
              href={reminderMailto(tenant, now)}
              className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-surface px-4 text-[13px] font-extrabold text-ink hover:bg-line"
            >
              <Mail className="size-4" /> Email
            </a>
          )}
        </div>
      </form>
    </Modal>
  );
}
