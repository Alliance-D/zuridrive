// The built-in home page text (messages/*.json) and the help-centre questions,
// for Site content: to show what "reset" goes back to, to drop a saved value
// that is the same as the built-in one, and to check the questions picked.
// Server only: it imports both message files.

import en from "@/messages/en.json";
import rw from "@/messages/rw.json";
import { fieldParts, type SiteLocale } from "@/lib/site-content-fields";

const HOME: Record<SiteLocale, Record<string, string>> = {
  en: en.home as Record<string, string>,
  // Untranslated keys fall back to English, as they do on the site (i18n/request.ts).
  rw: { ...(en.home as Record<string, string>), ...(rw.home as Record<string, string>) },
};

export function builtInText(key: string, locale: SiteLocale): string {
  return HOME[locale][key] ?? "";
}

export interface HelpQuestion {
  key: string;
  en: string;
  rw: string;
}

/** Every help-centre question that has an answer, in the help centre's order. */
export function helpQuestions(): HelpQuestion[] {
  const enHelp = en.help as Record<string, string>;
  const rwHelp = { ...enHelp, ...(rw.help as Record<string, string>) };
  return Object.keys(enHelp)
    .filter((k) => /^q\d+$/.test(k) && enHelp[`a${k.slice(1)}`])
    .map((k) => ({ key: k, en: enHelp[k], rw: rwHelp[k] }));
}

/**
 * A field's name in English, for the audit log and error messages:
 * "Top of the page · Heading". "section:cars" names a section.
 */
export function fieldLabel(key: string): string {
  const l = en.siteContent as Record<string, string>;
  if (key.startsWith("section:")) return l[`section_${key.slice(8)}`] ?? key;
  const parts = fieldParts(key);
  if (!parts) return key;
  const { section, field } = parts;
  const kind = (field.kind === "button" && field.n ? l.kind_buttonN : l[`kind_${field.kind}`]).replace("{n}", String(field.n ?? ""));
  return [l[`section_${section}`], field.group ? l[`group_${field.group}`] : null, kind].filter(Boolean).join(" · ");
}
