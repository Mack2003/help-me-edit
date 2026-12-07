import type { MetadataRoute } from "next";
import { ROUTE_SEO, SITE_URL } from "@/config/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date("2026-12-07T00:00:00.000Z");

  return Object.values(ROUTE_SEO).map((entry) => ({
    url: `${SITE_URL}${entry.path}`,
    lastModified,
    changeFrequency: entry.changeFrequency,
    priority: entry.priority,
  }));
}
