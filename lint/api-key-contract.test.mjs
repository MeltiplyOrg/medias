import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const contracts = new URL("../packages/contracts/", import.meta.url);
const { parse } = createRequire(new URL("package.json", contracts))("yaml");
const { components, paths, security } = parse(
  readFileSync(new URL("openapi.yaml", contracts), "utf8"),
);

test("personal API key management is session-only and uncacheable", () => {
  for (const [operation, status] of [
    [paths["/api-keys"].get, 200],
    [paths["/api-keys"].post, 201],
    [paths["/api-keys/{key_id}"].delete, 204],
  ]) {
    assert.deepEqual(operation.security ?? security, [{ bearerAuth: [] }], operation.operationId);
    assert.equal(
      operation.responses[status].headers?.["Cache-Control"]?.schema.const,
      "no-store",
      operation.operationId,
    );
  }
});

test("read-only API keys cannot obtain write credentials or start channel connections", () => {
  for (const path of [
    "/asset-upload-sessions/{session_id}",
    "/distributions/{distribution_id}/broadcast",
    "/platforms/{platform}/connect",
  ]) {
    const operation = paths[path].get;
    assert.match(operation["x-api-key-permission"], /:(write|manage)$/, operation.operationId);
  }
});

test("every API-key-enabled operation documents the 403 scope-denial response", () => {
  assert.match(components.responses.Forbidden.description, /api key scope/i);
  for (const [path, item] of Object.entries(paths)) {
    for (const method of ["get", "put", "post", "delete", "patch"]) {
      const operation = item[method];
      if (!operation) continue;
      const acceptsApiKey = (operation.security ?? []).some((entry) => "apiKeyBearer" in entry);
      if (!acceptsApiKey && !operation["x-api-key-permission"]) continue;
      assert.deepEqual(
        operation.responses?.["403"],
        { $ref: "#/components/responses/Forbidden" },
        `${method.toUpperCase()} ${path} (${operation.operationId}) must declare 403 Forbidden`,
      );
    }
  }
});
