"use client";

/**
 * Invite links with copy and share buttons. One card per link: renters have
 * one, owners have two (invite an owner, invite a renter).
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, MessageCircle, Smartphone } from "lucide-react";

export interface InviteLink {
  title: string;
  body: string;
  url: string;
  /** Message sent with the link, in the sharer's language. */
  shareText: string;
}

export default function InviteLinks({ links, code }: { links: InviteLink[]; code: string }) {
  const t = useTranslations("referrals");
  return (
    <div className="space-y-3">
      {links.map((link) => (
        <LinkCard key={link.url} link={link} />
      ))}
      <p className="text-sm text-ink-soft">
        {t("orCode")} <span className="font-mono text-base font-bold tracking-[0.15em] text-ink">{code}</span>
      </p>
    </div>
  );
}

function LinkCard({ link }: { link: InviteLink }) {
  const t = useTranslations("referrals");
  const [copied, setCopied] = useState(false);
  const message = `${link.shareText} ${link.url}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is selectable in the box.
    }
  }

  return (
    <section className="rounded-[1.25rem] border border-sand-dark bg-white p-4">
      <h2 className="text-sm font-semibold text-ink">{link.title}</h2>
      <p className="mt-0.5 text-sm text-ink-soft">{link.body}</p>
      <div className="mt-3 flex gap-2">
        <input
          readOnly
          value={link.url}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={link.title}
          className="min-w-0 flex-1 rounded-lg border border-sand-dark bg-bone px-3 py-2 text-sm text-ink"
        />
        <button
          type="button"
          onClick={copy}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          {copied ? t("copied") : t("copy")}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full border border-sand-darker px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
        >
          <MessageCircle className="h-3.5 w-3.5" aria-hidden />
          {t("shareWhatsApp")}
        </a>
        <a
          href={`sms:?&body=${encodeURIComponent(message)}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-sand-darker px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
        >
          <Smartphone className="h-3.5 w-3.5" aria-hidden />
          {t("shareSms")}
        </a>
      </div>
    </section>
  );
}
