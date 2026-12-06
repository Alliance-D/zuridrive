// =============================================================================
// ZuriDrive — Footer
// Server component — static links, no interactivity needed
// =============================================================================

import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { ROUTES } from "@/lib/routes";
import Logo from "@/components/brand/Logo";

const PHONE = "+250 795 527 989";
const EMAIL = "dushimealliance3@gmail.com";

export default async function Footer() {
  const t = await getTranslations("footer");
  const year = new Date().getFullYear();

  return (
    <footer className="bg-brand-darkest pb-8 pt-14 text-brand-tint">
      <div className="container">
        {/* footer-grid is also targeted by the responsive rules in globals.css,
            which carry !important so they still beat this utility on mobile. */}
        <div className="footer-grid mb-10 grid grid-cols-[1fr_180px_180px_180px] gap-12">
          <div className="flex flex-col gap-3.5">
            <Logo tone="white" />
            <p className="max-w-[320px] text-base leading-6 text-brand-tint">{t("tagline")}</p>
          </div>

          <div>
            <FooterHeading>{t("renters")}</FooterHeading>
            <FooterLinks
              links={[
                { label: t("browseCars"), href: ROUTES.cars },
                { label: t("howItWorks"), href: ROUTES.howItWorks },
                { label: t("pricingDeposits"), href: `${ROUTES.howItWorks}#money` },
                { label: t("help"), href: "/help" },
              ]}
            />
          </div>

          <div>
            <FooterHeading>{t("carOwners")}</FooterHeading>
            <FooterLinks
              links={[
                { label: t("listYourCar"), href: ROUTES.becomeAnOwner },
                { label: t("subscriptionPlans"), href: `${ROUTES.becomeAnOwner}#plans` },
                { label: t("ownerDashboard"), href: ROUTES.ownerDashboard },
                { label: t("createOwnerAccount"), href: ROUTES.signupOwner },
              ]}
            />
          </div>

          <div>
            <FooterHeading>ZuriDrive</FooterHeading>
            <FooterLinks
              links={[
                { label: t("about"), href: "/about" },
                { label: t("contactUs"), href: "/contact" },
                { label: t("terms"), href: "/terms" },
                { label: t("privacy"), href: "/privacy" },
                { label: t("cookies"), href: "/cookies" },
              ]}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 text-sm leading-5 text-brand-tint">
          <p>© {year} ZuriDrive · Kigali, Rwanda</p>
          <p>
            <a href={`mailto:${EMAIL}`} className="hover:text-white">{EMAIL}</a>
            <span aria-hidden className="px-2">·</span>
            <a href={`tel:${PHONE.replace(/\s/g, "")}`} className="hover:text-white">{PHONE}</a>
          </p>
        </div>
      </div>
    </footer>
  );
}

function FooterHeading({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 text-xs font-bold uppercase leading-4 tracking-[0.06em] text-brand-tint">
      {children}
    </p>
  );
}

function FooterLinks({ links }: { links: { label: string; href: string }[] }) {
  return (
    <ul className="flex list-none flex-col gap-3">
      {links.map((link) => (
        <li key={link.href}>
          {/* Hover colour comes from .footer-link in globals.css — Footer is a
              server component and cannot pass event handlers to the client. */}
          <Link href={link.href} className="footer-link inline-block text-base leading-6 no-underline">
            {link.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
