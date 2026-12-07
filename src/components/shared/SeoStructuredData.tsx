import { CheckCircle2, HelpCircle, Sparkles } from "lucide-react";
import { ROUTE_SEO, SITE_NAME, SITE_URL, type SeoRouteKey } from "@/config/seo";

export interface ToolSeoContentProps {
  routeKey: SeoRouteKey;
}

/**
 * Pure React Server Component injecting valid Schema.org JSON-LD (`WebApplication` /
 * `SoftwareApplication`, `BreadcrumbList`, and `FAQPage`) plus indexable semantic
 * capabilities, supported conversion pairs, and expandable FAQs cleanly below each
 * workspace without adding client JS bundle weight or cluttering the studio UI.
 */
export function ToolSeoContent({ routeKey }: ToolSeoContentProps) {
  const entry = ROUTE_SEO[routeKey];
  const canonicalUrl = `${SITE_URL}${entry.path}`;

  const appSchema = {
    "@context": "https://schema.org",
    "@type": routeKey === "home" ? "SoftwareApplication" : "WebApplication",
    name: routeKey === "home" ? SITE_NAME : `${entry.title} — ${SITE_NAME}`,
    url: canonicalUrl,
    applicationCategory: entry.applicationCategory,
    operatingSystem: "Any (Modern Browser with WebAssembly, WebGPU & WebCodecs)",
    browserRequirements: "Requires JavaScript and HTML5 Canvas / WebAssembly",
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    featureList: entry.featureList,
    creator: {
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/brand/icon-512.png`,
    },
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: entry.faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };

  const breadcrumbSchema =
    routeKey !== "home"
      ? {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            {
              "@type": "ListItem",
              position: 1,
              name: SITE_NAME,
              item: SITE_URL,
            },
            {
              "@type": "ListItem",
              position: 2,
              name: entry.seoHeading,
              item: canonicalUrl,
            },
          ],
        }
      : null;

  return (
    <section
      aria-label={`${entry.seoHeading} details and FAQ`}
      className="mx-auto max-w-6xl px-4 pb-10 pt-2 sm:px-6"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(appSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      {breadcrumbSchema ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
        />
      ) : null}

      <div className="grid gap-6 rounded-2xl border border-border bg-surface/65 p-5 sm:p-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground sm:text-lg">
              <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{entry.seoHeading}</span>
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {entry.seoSummary}
            </p>
          </div>

          <ul className="grid gap-1.5 sm:grid-cols-2">
            {entry.featureList.slice(0, 6).map((feat) => (
              <li
                key={feat}
                className="flex items-start gap-1.5 text-xs text-muted-foreground"
              >
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>{feat}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {entry.popularConversions.map((pair) => (
              <span
                key={pair}
                className="rounded-md border border-border bg-surface-elevated/80 px-2 py-0.5 font-mono text-[11px] text-foreground/85"
              >
                {pair}
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <HelpCircle className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Frequently Asked Questions</span>
          </h3>
          <div className="space-y-2">
            {entry.faqs.map((faq) => (
              <details
                key={faq.question}
                className="group rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs"
              >
                <summary className="cursor-pointer list-none font-medium text-foreground select-none">
                  {faq.question}
                </summary>
                <p className="mt-2 leading-relaxed text-muted-foreground">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
