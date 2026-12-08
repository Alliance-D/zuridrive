// The editable parts of the home page: which texts, which sections, and
// their limits. No database or server imports, so the admin form uses it too.
// Loading and saving are in lib/site-content.ts.

export const SITE_LOCALES = ["en", "rw"] as const;
export type SiteLocale = (typeof SITE_LOCALES)[number];

/** Sections below the hero that can be moved or hidden, in their built-in order. */
export const HOME_SECTIONS = ["cars", "audiences", "how", "owner", "trust", "faq"] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];

/** What a field is, which sets its label in the admin and its length limit. */
export type FieldKind = "badge" | "eyebrow" | "headline" | "text" | "point" | "button" | "tab" | "stepTitle" | "stepBody" | "link";

export interface HomeField {
  key: string;
  kind: FieldKind;
  /** Numbered fields: "Point 2", "Step 3 title". */
  n?: number;
  /** A sub-heading inside the section, e.g. visitors and residents. */
  group?: string;
}

/** The parts of the home page, with the text each one shows. */
export const HOME_FIELDS: { section: "hero" | HomeSection; fields: HomeField[] }[] = [
  {
    section: "hero",
    fields: [
      { key: "heroBadge", kind: "badge" },
      { key: "heroTitle", kind: "headline" },
      { key: "heroBody", kind: "text" },
      { key: "heroTick1", kind: "point", n: 1 },
      { key: "heroTick2", kind: "point", n: 2 },
      { key: "heroTick3", kind: "point", n: 3 },
    ],
  },
  {
    section: "cars",
    fields: [
      { key: "carsHeading", kind: "headline" },
      { key: "carsSub", kind: "text" },
    ],
  },
  {
    section: "audiences",
    fields: [
      { key: "visitEyebrow", kind: "eyebrow", group: "visit" },
      { key: "visitTitle", kind: "headline", group: "visit" },
      { key: "visit1", kind: "point", n: 1, group: "visit" },
      { key: "visit2", kind: "point", n: 2, group: "visit" },
      { key: "visit3", kind: "point", n: 3, group: "visit" },
      { key: "visitCta", kind: "button", group: "visit" },
      { key: "liveEyebrow", kind: "eyebrow", group: "live" },
      { key: "liveTitle", kind: "headline", group: "live" },
      { key: "live1", kind: "point", n: 1, group: "live" },
      { key: "live2", kind: "point", n: 2, group: "live" },
      { key: "live3", kind: "point", n: 3, group: "live" },
      { key: "liveCta", kind: "button", group: "live" },
    ],
  },
  {
    section: "how",
    fields: [
      { key: "imRenting", kind: "tab", group: "renter" },
      { key: "howRentingWorks", kind: "headline", group: "renter" },
      { key: "howRentingSub", kind: "text", group: "renter" },
      ...steps("r", "renter"),
      { key: "iOwnACar", kind: "tab", group: "lister" },
      { key: "howListingWorks", kind: "headline", group: "lister" },
      { key: "howListingSub", kind: "text", group: "lister" },
      ...steps("o", "lister"),
      { key: "fullGuide", kind: "link" },
    ],
  },
  {
    section: "owner",
    fields: [
      { key: "forCarOwners", kind: "eyebrow" },
      { key: "ownerTitle", kind: "headline" },
      { key: "ownerPitch", kind: "text" },
      { key: "startEarning", kind: "button", n: 1 },
      { key: "learnMore", kind: "button", n: 2 },
    ],
  },
  {
    section: "trust",
    fields: [
      { key: "trustTitle", kind: "headline" },
      ...[1, 2, 3, 4].flatMap((n) => [
        { key: `trust${n}Title`, kind: "stepTitle" as const, n },
        { key: `trust${n}Body`, kind: "stepBody" as const, n },
      ]),
    ],
  },
  {
    section: "faq",
    fields: [
      { key: "faqTitle", kind: "headline" },
      { key: "faqSub", kind: "text" },
      { key: "faqMore", kind: "link" },
    ],
  },
];

function steps(prefix: string, group: string): HomeField[] {
  return [1, 2, 3, 4].flatMap((n) => [
    { key: `${prefix}${n}Title`, kind: "stepTitle" as const, n, group },
    { key: `${prefix}${n}Body`, kind: "stepBody" as const, n, group },
  ]);
}

const FIELD_BY_KEY = new Map(HOME_FIELDS.flatMap((s) => s.fields.map((f) => [f.key, f] as const)));

export function isHomeField(key: string): boolean {
  return FIELD_BY_KEY.has(key);
}

/** Longer kinds of text get more room; everything else is a line or two. */
export function maxLengthFor(key: string): number {
  const kind = FIELD_BY_KEY.get(key)?.kind;
  return kind === "text" || kind === "stepBody" ? 400 : 120;
}

/** The built-in questions, in their built-in order. */
export const DEFAULT_FAQ = ["q11", "q1", "q5", "q13"] as const;
export const MAX_FAQ = 6;

/** Where a field sits, for its label: section, sub-group, kind and number. */
export function fieldParts(key: string): { section: "hero" | HomeSection; field: HomeField } | null {
  for (const s of HOME_FIELDS) {
    const field = s.fields.find((f) => f.key === key);
    if (field) return { section: s.section, field };
  }
  return null;
}

/** Saved order, with unknown names dropped and any missing section put back in its built-in place. */
export function resolveSectionOrder(saved: readonly string[]): HomeSection[] {
  const known = saved.filter((s, i): s is HomeSection => (HOME_SECTIONS as readonly string[]).includes(s) && saved.indexOf(s) === i);
  const out = [...known];
  HOME_SECTIONS.forEach((s, i) => {
    if (out.includes(s)) return;
    // After the nearest earlier built-in section that is already placed.
    const before = HOME_SECTIONS.slice(0, i).reverse().find((b) => out.includes(b));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, s);
  });
  return out;
}
