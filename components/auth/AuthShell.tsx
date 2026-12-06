/**
 * The split layout for sign-in and sign-up: a night-green panel with the logo,
 * a short headline and what the account is for, beside the form.
 *
 * The panel drops away below lg, leaving the logo above the form.
 */

import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { Check } from "lucide-react";
import Logo, { LogoMark } from "@/components/brand/Logo";
import { ROUTES } from "@/lib/routes";

export default function AuthShell({
  headline,
  points,
  photo,
  children,
}: {
  headline: string;
  points: string[];
  /** A photo from public/images/photos, behind a green gradient. */
  photo?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-[100svh] bg-bone lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <aside className="relative hidden overflow-hidden bg-brand-darkest p-10 lg:flex lg:flex-col lg:justify-between">
        <Link href={ROUTES.home} className="relative z-[1] no-underline" aria-label="ZuriDrive">
          <Logo tone="white" />
        </Link>

        {photo ? (
          <>
            <Image src={photo} alt="" fill priority sizes="40vw" className="object-cover" />
            {/* Dark at the bottom, where the headline sits. */}
            <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(11,42,30,0.35)_0%,rgba(11,42,30,0.1)_35%,rgba(11,42,30,0.88)_100%)]" />
          </>
        ) : (
          <LogoMark
            size={520}
            tone="white"
            className="pointer-events-none absolute -right-28 top-1/2 -translate-y-1/2 opacity-[0.06]"
          />
        )}

        <div className="relative z-[1]">
          <p className="mb-5 max-w-[16ch] font-display text-[40px] font-bold leading-[1.1] tracking-[-0.02em] text-white">
            {headline}
          </p>
          <ul className="flex flex-col gap-3">
            {points.map((p) => (
              <li key={p} className="flex items-start gap-2.5 text-[15px] leading-6 text-brand-tint">
                <Check size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                {p}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <div className="flex flex-col px-5 py-6 sm:px-10">
        <div className="mb-8 lg:hidden">
          <Link href={ROUTES.home} className="no-underline" aria-label="ZuriDrive">
            <Logo size="sm" />
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-[400px]">{children}</div>
        </div>
      </div>
    </div>
  );
}
