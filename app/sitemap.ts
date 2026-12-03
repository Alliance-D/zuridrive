/**
 * app/sitemap.ts — served as /sitemap.xml.
 *
 * Every public page in every offered language, plus each live car. Each entry
 * names its other-language versions, so a search engine shows a Kinyarwanda
 * reader the Kinyarwanda page instead of treating the two as duplicates.
 *
 * Regenerated hourly: cars go live and come down through the day, and a stale
 * sitemap only costs a crawler a 404.
 */

import type { MetadataRoute } from "next";
import { prisma } from "@/lib/db";
import { OFFERED_LOCALES } from "@/i18n/routing";
import { siteUrl } from "@/lib/site-url";

export const revalidate = 3600;

const PAGES = [
  "",
  "/cars",
  "/how-it-works",
  "/list-your-car",
  "/about",
  "/help",
  "/contact",
  "/terms",
  "/privacy",
  "/cookies",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();

  const entry = (path: string, lastModified?: Date) =>
    OFFERED_LOCALES.map((locale) => ({
      url: `${base}/${locale}${path}`,
      lastModified,
      alternates: {
        languages: Object.fromEntries(
          OFFERED_LOCALES.map((l) => [l, `${base}/${l}${path}`]),
        ),
      },
    }));

  // A sitemap that fails to build is worse than one without cars, so a
  // database outage degrades to the static pages.
  const cars = await prisma.car
    .findMany({
      where: { status: "LIVE", isActive: true },
      select: { id: true, updatedAt: true },
    })
    .catch(() => []);

  return [
    ...PAGES.flatMap((path) => entry(path)),
    ...cars.flatMap((car) => entry(`/cars/${car.id}`, car.updatedAt)),
  ];
}
