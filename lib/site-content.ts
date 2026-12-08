// =============================================================================
// ZuriDrive — Home page content the admin can change
//
// Admin → Site content edits the home page without code:
//   • its text, in English and Kinyarwanda, stored per key in SiteText. A key
//     with no row shows the built-in translation from messages/*.json, so
//     "reset" is deleting the row;
//   • the order of the sections below the hero, and which are shown
//     (PlatformSetting.homeSectionOrder / homeSectionsHidden);
//   • which help-centre questions the questions section shows (homeFaq).
//
// Only keys listed in HOME_FIELDS can be changed, and none of them carries a
// {placeholder}: a saved value is shown as plain text, never parsed.
// =============================================================================

import { prisma } from "@/lib/db";
import { SETTINGS_ID } from "@/lib/platform-settings";

export * from "@/lib/site-content-fields";
import { DEFAULT_FAQ, isHomeField, resolveSectionOrder, type HomeSection } from "@/lib/site-content-fields";

export interface HomeLayout {
  /** Sections to show, in order. */
  sections: HomeSection[];
  /** Help-centre question keys for the questions section. */
  faq: string[];
}

export interface HomeContent extends HomeLayout {
  /** Saved text for this language, by key. Missing keys use the translation. */
  text: Record<string, string>;
}

export async function loadHomeLayout(): Promise<HomeLayout & { hidden: HomeSection[]; order: HomeSection[] }> {
  const row = await prisma.platformSetting
    .findUnique({ where: { id: SETTINGS_ID }, select: { homeSectionOrder: true, homeSectionsHidden: true, homeFaq: true } })
    .catch(() => null);
  const order = resolveSectionOrder(row?.homeSectionOrder ?? []);
  const hidden = order.filter((s) => row?.homeSectionsHidden.includes(s));
  return {
    order,
    hidden,
    sections: order.filter((s) => !hidden.includes(s)),
    faq: row?.homeFaq.length ? row.homeFaq : [...DEFAULT_FAQ],
  };
}

/** Everything the home page needs. Falls back to the built-in page if the read fails. */
export async function loadHomeContent(locale: string): Promise<HomeContent> {
  const [layout, rows] = await Promise.all([
    loadHomeLayout(),
    prisma.siteText.findMany({ where: { locale }, select: { key: true, value: true } }).catch(() => []),
  ]);
  const text: Record<string, string> = {};
  for (const r of rows) if (isHomeField(r.key)) text[r.key] = r.value;
  return { sections: layout.sections, faq: layout.faq, text };
}
