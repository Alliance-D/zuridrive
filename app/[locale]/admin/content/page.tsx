/**
 * /admin/content — the home page's text, section order and questions.
 * Communications or Super Admin, like promotions. See lib/site-content.ts.
 */

import { getTranslations } from "next-intl/server";
import { ExternalLink } from "lucide-react";
import { requireAdminModule } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/admin/ui";
import SiteContentManager from "@/components/admin/SiteContentManager";
import { HOME_FIELDS, SITE_LOCALES, isHomeField, loadHomeLayout } from "@/lib/site-content";
import { builtInText, helpQuestions } from "@/lib/site-content-defaults";

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "siteContent" });
  return { title: `${t("title")} — ZuriDrive Admin` };
}

export default async function SiteContentPage({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "siteContent" });
  await requireAdminModule("COMMUNICATIONS");

  const [layout, saved] = await Promise.all([loadHomeLayout(), prisma.siteText.findMany()]);
  const savedValue = new Map(saved.filter((r) => isHomeField(r.key)).map((r) => [`${r.key}:${r.locale}`, r.value]));

  const builtIn: Record<string, string> = {};
  const values: Record<string, string> = {};
  for (const { fields } of HOME_FIELDS) {
    for (const f of fields) {
      for (const l of SITE_LOCALES) {
        const k = `${f.key}:${l}`;
        builtIn[k] = builtInText(f.key, l);
        values[k] = savedValue.get(k) ?? builtIn[k];
      }
    }
  }

  const lang = params.locale === "rw" ? "rw" : "en";
  const questions = helpQuestions().map((q) => ({ key: q.key, text: q[lang] }));

  return (
    <div>
      <PageHeader
        title={t("title")}
        subtitle={t("sub")}
        action={
          <a href={`/${params.locale}`} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm shrink-0">
            <ExternalLink size={15} aria-hidden /> {t("viewHome")}
          </a>
        }
      />
      <SiteContentManager
        values={values}
        builtIn={builtIn}
        order={layout.order}
        hidden={layout.hidden}
        faq={layout.faq}
        questions={questions}
      />
    </div>
  );
}
