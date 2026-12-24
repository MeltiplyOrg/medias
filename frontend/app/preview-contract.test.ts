import { once } from "node:events";
import { statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Connect } from "vite";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { previewContractPlugin } from "./preview-contract";

type Configure = (server: {
  middlewares: { use: (path: string, handler: Connect.SimpleHandleFunction) => void };
}) => void;

type Load = (
  this: { environment: { mode: string }; addWatchFile: (path: string) => void },
  id: string,
) => Promise<{ code: string }>;

let server: Server | undefined;

afterEach(() => {
  server?.close();
});

describe("UI preview dev server", () => {
  it("serves the mock service worker script instead of the app shell", async () => {
    const routes = new Map<string, Connect.SimpleHandleFunction>();
    const configure = previewContractPlugin().configureServer as Configure;
    configure({ middlewares: { use: (path, handler) => routes.set(path, handler) } });
    server = createServer(routes.get("/mockServiceWorker.js"));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;

    const served = await fetch(`http://127.0.0.1:${port}/mockServiceWorker.js`);

    expect(served.headers.get("content-type")).toBe("text/javascript");
    expect(await served.text()).toContain("Mock Service Worker");
  });
});

describe("UI preview contract module", () => {
  const watched: string[] = [];

  beforeAll(async () => {
    const load = previewContractPlugin().load as Load;
    await load.call(
      { environment: { mode: "dev" }, addWatchFile: (path) => watched.push(path) },
      "\0virtual:preview-contract",
    );
  });

  it("watches only files, which the dev server can resolve as module dependencies", () => {
    expect(watched.length).toBeGreaterThan(0);
    expect(watched.filter((path) => statSync(path).isDirectory())).toEqual([]);
  });
});

describe("contract for the production setup preview", () => {
  it("compiles without the development seed and still lists every fixture the mocks read", async () => {
    const load = previewContractPlugin({ seeded: false }).load as Load;
    const { code } = await load.call(
      { environment: { mode: "production" }, addWatchFile: () => undefined },
      "\0virtual:preview-contract",
    );

    expect(code).toContain('"seedFixtures":{"assets":[]}');
  });
});
