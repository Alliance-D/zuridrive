/**
 * /owner/onboarding — Owner setup checklist
 *
 * Four steps, matching CarOwnerProfile.onboardingStep:
 *   1 Profile   2 Payout details   3 Subscription   4 First car
 *
 * Completion is derived from the data itself, not from a counter that can
 * drift — `onboardingStep` is a hint for where to resume, not the source of
 * truth for what's done.
 */

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { loginPath } from "@/lib/navigation";
import { Link } from "@/i18n/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { routes } from "@/lib/routes";
import { Check, CircleDot, Lock, ArrowRight } from "lucide-react";

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "owner" });
  return { title: `${t("setUpAccount")} — ZuriDrive` };
}

export default async function OwnerOnboardingPage({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "owner" });
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect(await loginPath("/owner/onboarding"));

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: session.user.id },
    select: {
      name: true,
      email: true,
      phone: true,
      carOwnerProfile: {
        select: {
          id: true,
          momoNumber: true,
          bankAccountNumber: true,
          isOnboardingComplete: true,
          freePlanChosenAt: true,
          _count: { select: { cars: true, subscriptions: true } },
        },
      },
    },
  });

  const profile = user.carOwnerProfile;

  // Derive each step from the data rather than trusting a stored counter.
  // Keys rather than text — the translator is applied at render.
  const steps = [
    {
      n: 1,
      key: "stepProfile",
      href: routes.ownerProfile,
      done: Boolean(user.name && user.phone),
    },
    {
      n: 2,
      key: "stepPayout",
      href: routes.ownerProfile,
      done: Boolean(profile?.momoNumber || profile?.bankAccountNumber),
    },
    {
      n: 3,
      key: "stepPlan",
      href: routes.ownerSubscription,
      // A paid plan, or the Free plan chosen on the plans page.
      done: (profile?._count.subscriptions ?? 0) > 0 || Boolean(profile?.freePlanChosenAt),
    },
    {
      n: 4,
      key: "stepCar",
      href: routes.ownerFleetNew,
      done: (profile?._count.cars ?? 0) > 0,
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const allDone = completedCount === steps.length;
  // The first incomplete step is the only one that's actionable.
  const currentStep = steps.find((s) => !s.done)?.n ?? steps.length;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.01em] text-ink">
          {allDone ? t("allSet") : t("finishSettingUp")}
        </h1>
        <p className="mt-1 text-sm text-ink-soft">
          {allDone ? t("allSetBody") : t("finishSettingUpBody")}
        </p>
      </div>

      {/* Progress */}
      <div className="border border-sand-dark rounded-[1.25rem] bg-white p-4">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="font-semibold text-ink">{t("progress")}</span>
          <span className="text-ink-soft">
            {t("progressCount", { done: completedCount, total: steps.length })}
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-sand">
          <div
            className="h-full rounded-full bg-brand transition-all"
            style={{ width: `${(completedCount / steps.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Steps */}
      <ol className="space-y-3">
        {steps.map((step) => {
          const isCurrent = !step.done && step.n === currentStep;
          const isLocked = !step.done && step.n !== currentStep;

          return (
            <li key={step.n}>
              <div
                className={`rounded-2xl bg-white p-4 shadow-sm ${
                  isCurrent ? "ring-2 ring-brand" : ""
                } ${isLocked ? "opacity-60" : ""}`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      step.done
                        ? "bg-brand text-white"
                        : isCurrent
                          ? "bg-accent text-white"
                          : "bg-sand text-ink-faint"
                    }`}
                  >
                    {step.done ? (
                      <Check className="h-4 w-4" />
                    ) : isCurrent ? (
                      <CircleDot className="h-4 w-4" />
                    ) : (
                      <Lock className="h-3.5 w-3.5" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-semibold text-ink">
                      {t(`${step.key}Title`)}
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-soft">
                      {t(`${step.key}Body`)}
                    </p>

                    {(step.done || isCurrent) && (
                      <Link
                        href={step.href}
                        className={`mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          isCurrent
                            ? "bg-brand text-white hover:bg-brand-dark"
                            : "border border-sand-dark text-ink-muted hover:border-brand hover:text-brand"
                        }`}
                      >
                        {step.done ? t("review") : t("continue")}
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {allDone && (
        <Link
          href={routes.ownerDashboard}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          {t("goToDashboard")}
          <ArrowRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}
