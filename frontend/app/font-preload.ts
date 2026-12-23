import { fileURLToPath, URL } from "node:url";
import type { HtmlTagDescriptor, Plugin } from "vite-plus";

const preloadedFonts = ["geist-400", "geist-500", "geist-600"];

function preloadTag(href: string): HtmlTagDescriptor {
  return {
    tag: "link",
    attrs: { rel: "preload", as: "font", type: "font/woff2", crossorigin: true, href },
    injectTo: "head",
  };
}

export function fontPreloadPlugin(): Plugin {
  let base = "/";
  return {
    name: "medias-font-preload",
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: "post",
      handler(_html, { bundle }) {
        return preloadedFonts.map((font) => {
          if (!bundle) {
            const source = new URL(`../shared/fonts/${font}.woff2`, import.meta.url);
            return preloadTag(`${base}@fs${fileURLToPath(source)}`);
          }
          const asset = Object.values(bundle).find(
            (output) =>
              output.type === "asset" &&
              output.originalFileNames.some((name) => name.endsWith(`fonts/${font}.woff2`)),
          );
          if (!asset) throw new Error(`No built asset for the preloaded font ${font}`);
          return preloadTag(`${base}${asset.fileName}`);
        });
      },
    },
  };
}
