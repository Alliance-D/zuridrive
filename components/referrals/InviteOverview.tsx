/**
 * The invite page body, shared by renters (/dashboard/invite) and owners
 * (/owner/invite). Shows the person's links, what each side gets, and the
 * friends they have invited. See lib/referrals.ts.
 */

import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/db";
import { getPlatformSettings } from "@/lib/platform-settings";
import { ensureReferralCode, firstName } from "@/lib/referrals";
import { formatMoney } from "@/lib/currency";
import { formatDate } from "@/lib/dates";
import { siteUrl } from "@/lib/site-url";
import InviteLinks, { type InviteLink } from "@/components/referrals/InviteLinks";
import { Gift, Users } from "lucide-react";

export default async function InviteOverview({
  userId,
  locale,
  isOwner,
}: {
  userId: string;
  locale: string;
  isOwner: boolean;
}) {
  const t = await getTranslations({ locale, namespace: "referrals" });
  const settings = await getPlatformSettings();

  const header = (
    <div className="mb-4">
      <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.01em] text-ink">{t("title")}</h1>
      <p className="text-sm text-ink-soft">{isOwner ? t("subOwner") : t("sub")}</p>
    </div>
  );

  if (!settings.referralsEnabled) {
    return (
      <>
        {header}
        <p className="rounded-[1.25rem] border border-sand-dark bg-white px-4 py-6 text-sm text-ink-soft">{t("closed")}</p>
      </>
    );
  }

  const code = await ensureReferralCode(userId);
  const [friends, earnedCredit] = await Promise.all([
    prisma.referral.findMany({
      where: { referrerId: userId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        referee: { select: { name: true } },
        rewardCredit: { select: { amount: true } },
      },
    }),
    prisma.renterCredit.aggregate({
      _sum: { amount: true },
      where: { userId, reason: "REFERRAL_REWARD" },
    }),
  ]);
  const earnedMonths = friends.reduce((s, f) => s + (f.status === "REWARDED" ? (f.rewardMonths ?? 0) : 0), 0);

  const base = siteUrl();
  const welcome = settings.referralWelcomeAmount > 0 ? formatMoney(settings.referralWelcomeAmount) : null;
  const reward = formatMoney(settings.referralRewardAmount);
  const months = settings.referralOwnerFreeMonths;

  const renterLink: InviteLink = {
    title: isOwner ? t("renterLinkTitle") : t("linkTitle"),
    body: welcome ? t("renterLinkBody", { welcome, reward }) : t("renterLinkBodyNoWelcome", { reward }),
    url: `${base}/r/${code}`,
    shareText: welcome ? t("shareRenter", { welcome }) : t("shareRenterNoWelcome"),
  };
  const ownerLink: InviteLink = {
    title: t("ownerLinkTitle"),
    body: t("ownerLinkBody", { count: months }),
    url: `${base}/r/${code}?as=owner`,
    shareText: t("shareOwner"),
  };
  const links = isOwner && months > 0 ? [ownerLink, renterLink] : [renterLink];

  return (
    <>
      {header}

      <div className="mb-4 rounded-2xl bg-brand p-5 text-white shadow-sm">
        <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
          <Gift className="h-4 w-4 text-accent" aria-hidden />
        </div>
        <p className="text-3xl font-bold">{formatMoney(earnedCredit._sum.amount ?? 0)}</p>
        <p className="mt-1 text-sm text-white/80">
          {earnedMonths > 0 ? t("earnedWithMonths", { count: earnedMonths }) : t("earned")}
        </p>
      </div>

      <div className="mb-4">
        <InviteLinks links={links} code={code} />
      </div>

      <div className="mb-4 rounded-[1.25rem] border border-sand-dark bg-white p-4 text-sm text-ink-soft">
        <h2 className="mb-2 text-sm font-semibold text-ink">{t("howTitle")}</h2>
        <ul className="list-disc space-y-1 pl-5">
          {welcome && <li>{t("how1", { welcome })}</li>}
          <li>{t("how2", { reward, days: settings.referralQualifyDays })}</li>
          {isOwner && months > 0 && <li>{t("how3", { count: months })}</li>}
          <li>{t("how4", { max: settings.referralMaxPerMonth })}</li>
          <li>{t("how5", { days: settings.referralCreditExpiryDays })}</li>
        </ul>
      </div>

      <section className="rounded-[1.25rem] border border-sand-dark bg-white p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
          <Users className="h-4 w-4 text-ink-faint" aria-hidden />
          {t("friends")}
        </h2>
        {friends.length === 0 ? (
          <p className="rounded-xl bg-bone px-4 py-6 text-sm text-ink-soft">{t("friendsEmpty")}</p>
        ) : (
          <ul className="divide-y divide-sand text-sm">
            {friends.map((f) => {
              const status =
                f.status === "REWARDED"
                  ? f.rewardMonths
                    ? t("statusMonths", { count: f.rewardMonths })
                    : t("statusCredit", { amount: formatMoney(f.rewardCredit?.amount ?? 0) })
                  : f.status === "PENDING"
                    ? t("statusPending", { date: formatDate(f.expiresAt, locale) })
                    : f.status === "EXPIRED"
                      ? t("statusExpired")
                      : t("statusBlocked");
              return (
                <li key={f.id} className="flex items-start justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium text-ink">{firstName(f.referee.name) || t("aFriend")}</p>
                    <p className="text-xs text-ink-faint">
                      {f.kind === "OWNER" ? t("joinedAsOwner") : t("joinedAsRenter")} ·{" "}
                      {formatDate(f.createdAt, locale)}
                    </p>
                  </div>
                  <p
                    className={`shrink-0 text-right text-xs font-semibold ${
                      f.status === "REWARDED" ? "text-brand" : f.status === "PENDING" ? "text-ink-soft" : "text-ink-faint"
                    }`}
                  >
                    {status}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
