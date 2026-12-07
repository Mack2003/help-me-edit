import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { TOOL_ROUTES } from "@/config/tools";
import { buildToolMetadata, ROUTE_SEO, type SeoRouteKey } from "./seo";

describe("SEO Registry, Sitemap, Robots & Structured Metadata", () => {
  it("covers home and every declared studio route with complete metadata", () => {
    const expectedKeys: SeoRouteKey[] = ["home", ...TOOL_ROUTES.map((t) => t.id)];

    for (const key of expectedKeys) {
      const entry = ROUTE_SEO[key];
      expect(entry).toBeDefined();
      expect(entry.keywords.length).toBeGreaterThanOrEqual(5);
      expect(entry.faqs.length).toBeGreaterThanOrEqual(1);
      expect(entry.featureList.length).toBeGreaterThanOrEqual(3);
      expect(entry.description.length).toBeGreaterThanOrEqual(120);
      expect(entry.description.length).toBeLessThanOrEqual(162);

      const meta = buildToolMetadata(key);
      expect(meta.alternates?.canonical).toBeTruthy();
      expect(meta.openGraph).toBeTruthy();
      expect(meta.twitter).toBeTruthy();
    }
  });

  it("generates complete sitemap entries and permissive robots config", () => {
    const entries = sitemap();
    expect(entries.length).toBe(Object.keys(ROUTE_SEO).length);
    expect(entries.some((e) => e.priority === 1)).toBe(true);

    const robotsConfig = robots();
    expect(robotsConfig.sitemap).toContain("/sitemap.xml");
  });
});
