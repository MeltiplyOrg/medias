import type { ServerResponse } from "node:http";
import { brotliCompressSync, constants } from "node:zlib";
import type { Plugin } from "vite-plus";

const COMPRESSIBLE = /javascript|json|css|html|svg/;
const MINIMUM_BYTES = 1024;
const DEPENDENCY_PATH = "/node_modules/.vite/deps/";
const INLINE_MAP = /\n\/\/# sourceMappingURL=data:[^\n]*\n?$/;

type Chunk = string | Buffer;
type Done = () => void;

interface Endable {
  end(chunk?: Chunk | Done, encoding?: BufferEncoding | Done, done?: Done): ServerResponse;
}

function isChunk(value: Chunk | Done | undefined): value is Chunk {
  return typeof value === "string" || Buffer.isBuffer(value);
}

function withoutDependencyMap(url: string | undefined, chunk: Chunk): Chunk {
  if (!url?.includes(DEPENDENCY_PATH)) return chunk;
  return chunk.toString().replace(INLINE_MAP, "\n");
}

function compress(response: ServerResponse, chunk: Chunk): Buffer | undefined {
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
        const target: Endable = response;
        const end = target.end.bind(response);
        const acceptsBrotli = request.headers["accept-encoding"]?.includes("br");
        target.end = (chunk, encoding, done) => {
          if (!isChunk(chunk)) return end(chunk, encoding, done);
          const stripped = withoutDependencyMap(request.url, chunk);
          const body = acceptsBrotli ? compress(response, stripped) : undefined;
          if (body) {
            response.setHeader("Content-Encoding", "br");
            response.appendHeader("Vary", "Accept-Encoding");
          }
          const sent = body ?? stripped;
          if (sent !== chunk && !response.headersSent) {
            response.setHeader("Content-Length", Buffer.byteLength(sent));
          }
          return end(sent, encoding, done);
        };
        next();
      });
    },
  };
}
