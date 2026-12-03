/**
 * app/robots.ts — served as /robots.txt.
 *
 * Public pages are open to crawlers. Signed-in areas and the API are not:
 * they show nothing useful to a crawler, and every hit on them is a wasted
 * database query.
 */

import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

const PRIVATE = ["/api/", "/admin", "/owner", "/dashboard", "/book/"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Both the bare path and every locale-prefixed one (/rw/admin…).
      disallow: [...PRIVATE, ...PRIVATE.filter((p) => !p.startsWith("/api")).map((p) => `/*${p}`)],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
