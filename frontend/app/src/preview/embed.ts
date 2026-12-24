import { Schema } from "effect";
import { getResponse } from "msw/utils/get-response";
import { STAGE_DATA, STAGE_READY, type StageData } from "@/lib/stage-frame";
import { previewObjectSchema, type PreviewObject } from "./contract-types";
import { createPreviewHandlers } from "./handlers";

export interface StageApp {
  refresh: () => void;
  open: (path: string) => void;
}

const decodeObject = Schema.decodeUnknownSync(previewObjectSchema);
const decodeRows = Schema.decodeUnknownSync(Schema.Array(previewObjectSchema));
const stageData = Schema.decodeUnknownSync(
  Schema.Struct({
    type: Schema.Literal(STAGE_DATA),
    data: Schema.Struct({
      workspace: Schema.String,
      name: Schema.String,
      email: Schema.String,
      path: Schema.String,
    }),
  }),
);
const mockedPaths = /^\/(?:api|operator|health|__frontend)/;
const membersPath = /^\/api\/v1\/workspaces\/[^/]+\/members$/;

function firstRow(body: PreviewObject, field: string, changes: PreviewObject): PreviewObject {
  const rows = decodeRows(body[field]).slice(0, 1);
  return { ...body, [field]: rows.map((row) => ({ ...row, ...changes })) };
}

function personalize(path: string, body: PreviewObject, data: StageData): PreviewObject {
  const person = { display_name: data.name, email: data.email };
  if (path === "/api/auth/get-session")
    return { ...body, user: { ...decodeObject(body.user), name: data.name, email: data.email } };
  if (path === "/api/v1/users/me")
    return {
      ...body,
      ...person,
      active_organization: { ...decodeObject(body.active_organization), name: data.workspace },
    };
  if (path === "/api/v1/workspaces") return firstRow(body, "workspaces", { name: data.workspace });
  if (membersPath.test(path)) return firstRow(body, "members", person);
  if (path === "/api/v1/brand-profiles") return { ...body, profiles: [] };
  return body;
}

function isolateStorage(kind: "localStorage" | "sessionStorage"): void {
  const entries = new Map<string, string>(Object.entries({ ...window[kind] }));
  const memory: Storage = {
    get length() {
      return entries.size;
    },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => void entries.delete(key),
    setItem: (key, value) => void entries.set(key, String(value)),
  };
  Object.defineProperty(window, kind, { configurable: true, value: memory });
}

function answerFromMocks(read: () => StageData): void {
  const handlers = createPreviewHandlers({ scenario: "empty" });
  const network = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const local = url.origin === window.location.origin;
    if (local && !mockedPaths.test(url.pathname)) return network(request);
    const target = new URL(`${url.pathname}${url.search}`, window.location.origin);
    const response = await getResponse(handlers, new Request(target, request));
    if (!response) return new Response(null, { status: 404 });
    if (request.method !== "GET" || !response.ok) return response;
    const body: unknown = await response.clone().json();
    if (body === null) return response;
    return Response.json(personalize(url.pathname, decodeObject(body), read()), {
      status: response.status,
      headers: response.headers,
    });
  };
}

export async function startStage(app: () => StageApp): Promise<void> {
  isolateStorage("localStorage");
  isolateStorage("sessionStorage");
  const first = Promise.withResolvers<void>();
  let data: StageData | null = null;
  answerFromMocks(() => data ?? { workspace: "", name: "", email: "", path: "/posts" });
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || event.origin !== window.location.origin) return;
    const previous = data;
    data = stageData(event.data).data;
    if (!previous) return first.resolve();
    if (previous.path !== data.path) app().open(data.path);
    app().refresh();
  });
  window.parent.postMessage(STAGE_READY, window.location.origin);
  await first.promise;
}
