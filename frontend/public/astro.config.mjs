import { copyFile, writeFile } from "node:fs/promises";
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import mdx from "@astrojs/mdx";
import { unified } from "@astrojs/markdown-remark";
import {
  rehypeCode,
  remarkCodeTab,
  remarkHeading,
  remarkNpm,
  remarkStructure,
} from "fumadocs-core/mdx-plugins";

// Unset means the production home. Alchemy declares "" for a stage with its own hostname,
// which serves from the root.
const publicUrl = new URL(
  (process.env.PUBLIC_SITE_URL ?? "https://meltiply.com/medias").trim() || "https://meltiply.com",
);
const base = publicUrl.pathname.replace(/\/$/, "");

// Markdown links are written from the site root.
const rehypeBaseLinks = () => (tree) => {
  const visit = (node) => {
    if (node.tagName === "a" && /^\/(?!\/)/.test(node.properties.href)) {
      node.properties.href = `${base}${node.properties.href}`;
    }
    node.children?.forEach(visit);
  };
  visit(tree);
};

// A host serves `dist` from its root, so a site under a path builds into `dist/<path>`.
const hostRootFiles = {
  name: "medias:host-root-files",
  hooks: {
    "astro:build:done": async ({ dir }) => {
      if (!base) return;
      const root = new URL("./dist/", import.meta.url);
      await copyFile(new URL("404.html", dir), new URL("404.html", root));
      await copyFile(new URL("robots.txt", dir), new URL("robots.txt", root));
      await copyFile(new URL("_headers", dir), new URL("_headers", root));
      await writeFile(
        new URL("_redirects", root),
        `/ ${base}/ 302\n/docs/* ${base}/docs/:splat 301\n`,
      );
    },
  },
};

const remarkPlugins = [
  remarkHeading,
  remarkCodeTab,
  remarkNpm,
  [remarkStructure, { exportAs: "structuredData" }],
];
const rehypePlugins = [rehypeCode, rehypeBaseLinks];

// @alchemy.run/frontend-frameworks@2.0.0-beta.88 pre-bundles `prerender` even in Node mode.
// Its cache hash changes during startup, loading Astro's environment registry twice and
// leaving every `alchemy dev` page blank.
const unbundledNodePrerender = {
  name: "medias:unbundled-node-prerender",
  enforce: "pre",
  apply: "serve",
  configEnvironment: (name) =>
    name === "prerender" ? { optimizeDeps: { noDiscovery: true, include: [] } } : undefined,
};

export default defineConfig({
  output: "static",
  site: publicUrl.origin,
  base: base || "/",
  outDir: `./dist${base}`,
  server: { allowedHosts: [publicUrl.hostname] },
  prefetch: { prefetchAll: true, defaultStrategy: "viewport" },
  markdown: {
    syntaxHighlight: false,
    processor: unified({ remarkPlugins, rehypePlugins }),
  },
  integrations: [
    react(),
    mdx({ extendMarkdownConfig: true, syntaxHighlight: false }),
    sitemap({ filter: (page) => !page.includes("/404") }),
    hostRootFiles,
  ],
  vite: { plugins: [tailwindcss(), unbundledNodePrerender] },
});
