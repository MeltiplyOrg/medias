import { API_KEY_PERMISSIONS, hasSingleLineControlCharacters } from "@medias/domain";
import { z } from "zod";
import { limitQuery, offsetQuery } from "./fields";
import { defineMutation, defineQuery, noInput, type RouteFamily } from "./operation";

const permissions = z.array(z.enum(API_KEY_PERMISSIONS).meta({ id: "ApiKeyPermission" }));
const metadata = z
  .strictObject({
    id: z.uuid(),
    name: z.string(),
    permissions,
    effective_permissions: permissions,
    created_at: z.iso.datetime(),
    expires_at: z.iso.datetime(),
    revoked_at: z.iso.datetime().nullable(),
    state: z.enum(["active", "expired", "revoked"]),
  })
  .meta({ id: "ApiKeyMetadata" });

export const listApiKeys = defineQuery({
  method: "get",
  path: "/api-keys",
  operationId: "listApiKeys",
  summary: "List personal API keys in this Workspace",
  params: noInput,
  query: z.object({ limit: limitQuery, offset: offsetQuery }),
  status: 200,
  responseHeaders: { "Cache-Control": { type: "string", const: "no-store" } },
  noStore: true,
  success: {
    description: "Key metadata only",
    schema: z.strictObject({
      items: z.array(metadata),
      has_more: z.boolean(),
      grantable_permissions: permissions,
    }),
  },
  errors: [400, 401, 403],
});

export const issueApiKey = defineMutation({
  method: "post",
  path: "/api-keys",
  operationId: "issueApiKey",
  summary: "Issue a personal API key",
  description:
    "Reauthenticate with your current password. Grant only your current Workspace permissions. Default lifetime: 90 days; maximum: 365 days. Up to 20 active keys per member. Never retry automatically. If the response is lost, list and revoke the uncertain key, then create a replacement.",
  params: noInput,
  keyless: true,
  noStore: true,
  status: 201,
  responseHeaders: { "Cache-Control": { type: "string", const: "no-store" } },
  body: z
    .strictObject({
      name: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .refine((value) => !hasSingleLineControlCharacters(value)),
      permissions: permissions
        .min(1)
        .max(API_KEY_PERMISSIONS.length)
        .refine((values) => new Set(values).size === values.length)
        .meta({ uniqueItems: true }),
      expires_at: z.iso.datetime({ offset: true }).optional(),
      current_password: z.string().min(1).max(1024).meta({ writeOnly: true, format: "password" }),
    })
    .meta({ id: "IssueApiKeyRequest" }),
  unprocessableBody: {
    message: "Supply a name, current password, unique permissions and a valid expiration.",
  },
  success: {
    description: "The secret is returned only once",
    schema: z.strictObject({
      key: metadata,
      secret: z
        .string()
        .meta({ description: "One-time bearer credential. Store securely; never log." }),
    }),
  },
  errors: [400, 401, 403, 409, 422, 429],
});

export const revokeApiKey = defineMutation({
  method: "delete",
  path: "/api-keys/{key_id}",
  operationId: "revokeApiKey",
  summary: "Revoke a personal API key",
  params: z.object({ key_id: z.string() }),
  body: noInput,
  keyless: true,
  noStore: true,
  status: 204,
  responseHeaders: { "Cache-Control": { type: "string", const: "no-store" } },
  success: { description: "Key revoked", schema: noInput },
  errors: [401, 403, 404],
});

export const apiKeyRoutes: RouteFamily = {
  tag: "API keys",
  prefix: "/api-keys",
  pathParameters: {},
  inlinePathParameters: ["key_id"],
  operations: [listApiKeys, issueApiKey, revokeApiKey],
};
