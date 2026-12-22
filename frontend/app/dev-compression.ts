import type { ServerResponse } from "node:http";
import { brotliCompressSync, constants } from "node:zlib";
import type { Plugin } from "vite-plus";

const COMPRESSIBLE = /javascript|json|css|html|svg/;
const MINIMUM_BYTES = 1024;
const DEPENDENCY_PATH = "/node_modules/.vite/deps/";
const INLINE_MAP = /\n\/\/# sourceMappingURL=data:[^\n]*\n?$/;

function withoutDependencyMap(url: string | undefined, chunk: unknown): unknown {
  if (!url?.includes(DEPENDENCY_PATH)) return chunk;
  if (typeof chunk !== "string" && !Buffer.isBuffer(chunk)) return chunk;
  return chunk.toString().replace(INLINE_MAP, "\n");
}

function compress(response: ServerResponse, chunk: unknown): Buffer | undefined {
  if (typeof chunk !== "string" && !Buffer.isBuffer(chunk)) return;
  if (response.headersSent || response.getHeader("Content-Encoding")) return;
  if (chunk.length < MINIMUM_BYTES) return;
  if (!COMPRESSIBLE.test(String(response.getHeader("Content-Type") ?? ""))) return;
  return brotliCompressSync(chunk, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } });
}

export function devCompressionPlugin(): Plugin {
  return {
    name: "medias-dev-compression",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const end = response.end;
        const acceptsBrotli = request.headers["accept-encoding"]?.includes("br");
        response.end = function (this: ServerResponse, ...args: unknown[]) {
          const chunk = withoutDependencyMap(request.url, args[0]);
          const body = acceptsBrotli ? compress(response, chunk) : undefined;
          if (body) {
            response.setHeader("Content-Encoding", "br");
            response.appendHeader("Vary", "Accept-Encoding");
          }
          const sent = body ?? chunk;
          if (sent !== args[0] && !response.headersSent) {
            response.setHeader("Content-Length", Buffer.byteLength(sent as string | Buffer));
          }
          args[0] = sent;
          return Reflect.apply(end, response, args);
        };
        next();
      });
    },
  };
}
