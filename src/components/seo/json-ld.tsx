import type { JsonLdNode } from "@/lib/seo/structured-data";

/**
 * Server-only JSON-LD serializer. JSON is escaped for an HTML script context so
 * future approved article text cannot terminate the data block.
 */
export function JsonLd({ data }: { data: JsonLdNode }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
