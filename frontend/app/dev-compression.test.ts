import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Connect } from "vite";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { devCompressionPlugin } from "./dev-compression";

type Configure = (server: {
  middlewares: { use: (handler: Connect.NextHandleFunction) => void };
}) => void;

const code = "export const value = 1;\n".repeat(100);
const map = "//# sourceMappingURL=data:application/json;base64,e30=";

let server: Server | undefined;

afterEach(() => {
  server?.close();
});

async function serve(path: string, body: string) {
  let compress: Connect.NextHandleFunction | undefined;
  const configure = devCompressionPlugin().configureServer as Configure;
  configure({ middlewares: { use: (handler) => (compress = handler) } });
  server = createServer((request, response) => {
    compress?.(request, response, () => {
      response.setHeader("Content-Type", "text/javascript");
      response.end(body);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  const served = await fetch(`http://127.0.0.1:${port}${path}`, {
    headers: { "accept-encoding": "br" },
  });
  return { encoding: served.headers.get("content-encoding"), text: await served.text() };
}

describe("dev server compression", () => {
  it("compresses modules and drops the inline map of prebundled dependencies", async () => {
    const served = await serve("/node_modules/.vite/deps/effect.js?v=1", `${code}${map}`);
    expect(served).toEqual({ encoding: "br", text: code });
  });

  it("keeps the source map of application modules", async () => {
    const served = await serve("/src/main.tsx", `${code}${map}`);
    expect(served.text).toBe(`${code}${map}`);
  });
});
