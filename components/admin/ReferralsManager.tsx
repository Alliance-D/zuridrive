"use client";

/**
 * Admin: referral settings and the list of referrals, with a way to stop one
 * that looks wrong. Super Admin only. See lib/referrals.ts.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, EmptyRow, TableWrap, Th } from "@/components/admin/ui";

export interface ReferralSettingsForm {
  referralsEnabled: boolean;
  referralWelcomeAmount: number;
  referralRewardAmount: number;
  referralOwnerFreeMonths: number;
  referralQualifyDays: number;
  referralMaxPerMonth: number;
  referralCreditExpiryDays: number;
}

export interface ReferralRow {
  id: string;
  referrer: string;
  referrerPhone: string;
  friend: string;
  friendPhone: string;
  kind: "RENTER" | "OWNER";
  status: "PENDING" | "REWARDED" | "EXPIRED" | "BLOCKED";
  joined: string;
  /** "RWF 3,000", "1 free month", or the date it expires while waiting. */
  detail: string;
  blockedReason: string | null;
}

const TONE = { PENDING: "info", REWARDED: "success", EXPIRED: "neutral", BLOCKED: "warn" } as const;

const NUMBER_FIELDS = [
  "referralWelcomeAmount",
  "referralRewardAmount",
  "referralOwnerFreeMonths",
  "referralQualifyDays",
  "referralMaxPerMonth",
  "referralCreditExpiryDays",
] as const;

export default function ReferralsManager({
  settings,
  rows,
}: {
  settings: ReferralSettingsForm;
  rows: ReferralRow[];
}) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [f, setF] = useState(() => ({
    enabled: settings.referralsEnabled,
    ...Object.fromEntries(NUMBER_FIELDS.map((k) => [k, String(settings[k])])),
  }) as { enabled: boolean } & Record<(typeof NUMBER_FIELDS)[number], string>);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stopping, setStopping] = useState<ReferralRow | null>(null);

  const statusLabel = {
    PENDING: t("rfStatusPending"),
    REWARDED: t("rfStatusRewarded"),
    EXPIRED: t("rfStatusExpired"),
    BLOCKED: t("rfStatusBlocked"),
  };

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/referrals/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referralsEnabled: f.enabled,
          ...Object.fromEntries(NUMBER_FIELDS.map((k) => [k, Number(f[k] || 0)])),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t("prFailed"));
        return;
      }
      setSaved(true);
      router.refresh();
    } catch {
      setError(t("prFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function unblock(row: ReferralRow) {
    const res = await fetch(`/api/admin/referrals/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "unblock" }),
    });
    if (res.ok) router.refresh();
  }

  const field = (k: (typeof NUMBER_FIELDS)[number], label: string, hint?: string) => (
    <div>
      <label htmlFor={`rf-${k}`} className="mb-1.5 block text-sm font-semibold text-ink">{label}</label>
      <input
        id={`rf-${k}`}
        inputMode="numeric"
        className="input w-full"
        value={f[k]}
        onChange={(e) => {
          setF((s) => ({ ...s, [k]: e.target.value.replace(/\D/g, "") }));
          setSaved(false);
        }}
      />
      {hint && <p className="mt-1 text-xs text-ink-soft">{hint}</p>}
    </div>
  );

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2 className="mb-1 text-base font-bold text-ink">{t("rfSettingsTitle")}</h2>
              <p className="text-sm text-ink-soft">{t("rfSettingsBody")}</p>
            </div>
            <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
              <input
                type="checkbox"
                checked={f.enabled}
                onChange={(e) => {
                  setF((s) => ({ ...s, enabled: e.target.checked }));
                  setSaved(false);
                }}
                className="h-4 w-4 accent-[#1B4332]"
              />
              {t("rfOn")}
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {field("referralWelcomeAmount", t("rfWelcome"), t("rfWelcomeHint"))}
            {field("referralRewardAmount", t("rfReward"), t("rfRewardHint"))}
            {field("referralOwnerFreeMonths", t("rfMonths"), t("rfMonthsHint"))}
            {field("referralQualifyDays", t("rfQualifyDays"), t("rfQualifyDaysHint"))}
            {field("referralMaxPerMonth", t("rfMaxPerMonth"), t("rfMaxPerMonthHint"))}
            {field("referralCreditExpiryDays", t("rfExpiryDays"))}
          </div>
          <div className="mt-4 flex items-center gap-3">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
              {busy ? t("fcSaving") : saved ? t("fcSaved") : t("fcSave")}
            </button>
            {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
          </div>
        </section>
        <section className="rounded-[1.25rem] bg-sand p-5 text-sm text-ink-soft">
          <h2 className="mb-2 text-base font-bold text-ink">{t("rfHowTitle")}</h2>
          <ul className="list-disc space-y-1.5 pl-4">
            <li>{t("rfHow1")}</li>
            <li>{t("rfHow2")}</li>
            <li>{t("rfHow3")}</li>
            <li>{t("rfHow4")}</li>
            <li>{t("rfHow5")}</li>
          </ul>
        </section>
      </div>

      <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
        <h2 className="mb-3 text-base font-bold text-ink">{t("rfListTitle")}</h2>
        {rows.length === 0 ? (
          <EmptyRow>{t("rfEmpty")}</EmptyRow>
        ) : (
          <TableWrap>
            <table className="w-full text-left">
              <thead>
                <tr>
                  <Th>{t("rfColInvitedBy")}</Th>
                  <Th>{t("rfColFriend")}</Th>
                  <Th>{t("rfColJoined")}</Th>
                  <Th>{t("rfColStatus")}</Th>
                  <Th>{t("rfColDetail")}</Th>
                  <Th>{""}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="border-b border-sand-dark py-3 pr-4 text-sm">
                      <p className="font-semibold text-ink">{r.referrer}</p>
                      <p className="text-xs text-ink-soft">{r.referrerPhone}</p>
                    </td>
                    <td className="border-b border-sand-dark py-3 pr-4 text-sm">
                      <p className="font-semibold text-ink">{r.friend}</p>
                      <p className="text-xs text-ink-soft">
                        {r.friendPhone} · {r.kind === "OWNER" ? t("rfAsOwner") : t("rfAsRenter")}
                      </p>
                    </td>
                    <td className="whitespace-nowrap border-b border-sand-dark py-3 pr-4 text-sm text-ink-soft">{r.joined}</td>
                    <td className="border-b border-sand-dark py-3 pr-4">
                      <Badge tone={TONE[r.status]}>{statusLabel[r.status]}</Badge>
                    </td>
                    <td className="max-w-[18rem] border-b border-sand-dark py-3 pr-4 text-sm text-ink-soft">
                      {r.status === "BLOCKED" && r.blockedReason ? r.blockedReason : r.detail}
                    </td>
                    <td className="whitespace-nowrap border-b border-sand-dark py-3 text-right">
                      {r.status === "PENDING" && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStopping(r)}>
                          {t("rfStop")}
                        </button>
                      )}
                      {r.status === "BLOCKED" && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => unblock(r)}>
                          {t("rfAllow")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </section>

      {stopping && <StopDialog row={stopping} onClose={() => setStopping(null)} />}
    </>
  );
}

function StopDialog({ row, onClose }: { row: ReferralRow; onClose: () => void }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function stop() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/referrals/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "block", reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t("prFailed"));
        return;
      }
      onClose();
      router.refresh();
    } catch {
      setError(t("prFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true" aria-labelledby="rf-stop-title">
      <div className="w-full max-w-md rounded-[1.25rem] bg-white p-5 shadow-xl">
        <h2 id="rf-stop-title" className="mb-1 text-base font-bold text-ink">{t("rfStopTitle")}</h2>
        <p className="mb-4 text-sm text-ink-soft">{t("rfStopBody", { friend: row.friend, referrer: row.referrer })}</p>
        <label htmlFor="rf-reason" className="mb-1.5 block text-sm font-semibold text-ink">{t("rfReason")}</label>
        <textarea id="rf-reason" className="input min-h-[80px] w-full" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        {error && <p role="alert" className="mt-2 text-sm font-semibold text-danger">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t("fcCancel")}</button>
          <button type="button" className="btn btn-primary" disabled={busy || reason.trim().length < 3} onClick={stop}>
            {t("rfStop")}
          </button>
        </div>
      </div>
    </div>
  );
}
