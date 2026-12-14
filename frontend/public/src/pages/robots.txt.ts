import type { APIRoute } from "astro";
import { withBase } from "@/lib/base";

export const GET: APIRoute = ({ site }) => {
  const sitemapUrl = new URL(withBase("/sitemap-index.xml"), site).href;
  return new Response([`User-agent: *`, `Allow: /`, ``, `Sitemap: ${sitemapUrl}`, ``].join("\n"), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
};
