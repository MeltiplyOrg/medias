# Workspace API keys

Use **Settings → Security → API keys** for a scheduled job or other unattended application. Sign in normally (including your second factor). Choose a unique name, set the lifetime, review permissions and confirm with your current password. Copy the key immediately into the application's secret manager. Do not put it in a URL, source control, logs, screenshots, or a browser store. Dismissing the dialog loses the only copy.

A key belongs to you and the selected Workspace. Start with read permissions; deselect anything unnecessary. For example, use `content:read` to list Posts and `content:write` to edit them. Channel connection requires `channel:manage` even though it starts with GET. Queue configuration requires `brand-profile:manage`; removing a Post from a Queue uses `content:write`. Deleting a published Post requires both `content:write` and `content:delete-published`. Assigning a role needs the corresponding assignment permission in addition to inviting or managing members. Keys never carry Installation Owner or Operator authority. Promotions cannot add grants, and demotions restrict them immediately. The list distinguishes the original permissions from what works now.

Send the full key as a bearer credential over HTTPS to the existing API. With the secret injected as `MEDIAS_API_KEY`:

```sh
curl --silent --show-error --fail-with-body \
  --header "Authorization: Bearer $MEDIAS_API_KEY" \
  https://your-installation.example/api/v1/posts
```

Use the same request bodies, pagination, idempotency keys and quotas as for interactive requests. Never exchange the key for a session. A 401 (`authentication_required`) means to stop using the credential; a 403 (`insufficient_api_key_scope`) means the operation isn't permitted. Check the Workspace, effective permissions and whether the operation requires an interactive session. Request logs record the verified credential type (`api` / `api_key`), public key ID, internal member ID and request ID, not which program actually sent it. Unverified credentials get unknown attribution.

## Lifecycle and recovery

- The default lifetime is 90 days; the maximum is 365. At most 20 active keys per member. Issue and test a replacement before revoking the old key. Revocation stops subsequent authentication, not work already accepted.
- **Lost the creation response?** Don't retry automatically. Refresh the list, identify the uncertain key by name and time, revoke it, then issue a replacement. No secret recovery is available.
- Signing out of the web app or CLI does not affect keys. Password changes and resets, email or verification changes, turning two-factor authentication on or off, suspension, membership removal and account deletion end affected access. Rejoining or reactivation does not restore keys.

## Session-only management

Use a live session JWT and select the Workspace with `X-Workspace-ID`. API keys and impersonated sessions cannot manage keys.

- `GET /api/v1/api-keys?limit=20&offset=0` returns newest-first metadata, including expired and revoked keys, `has_more` and grantable permissions. Maximum page size: 100.
- `POST /api/v1/api-keys` accepts `name` (1–100 characters), an explicit nonempty array of unique `permissions`, `current_password`, and optional future ISO timestamp `expires_at`. A 201 returns `key` metadata and one-time `secret`. No replay. A 409 indicates capacity; on 429 wait before trying again.
- `DELETE /api/v1/api-keys/{key_id}` returns 204 even if already revoked. Missing and other members' keys both return 404.

## SDK integration

The public [API keys and SDK guide](../frontend/public/content/docs/api-keys.mdx) is the canonical integration walkthrough: permission selection, contract pinning, generated `openapi-fetch` clients, session JWT acquisition, pagination, creation, revocation, error recovery, and rotation. Keep that guide synchronized with `packages/contracts/openapi.yaml` and the route implementation whenever either changes.

Inside this repository, use the typed workspace helper rather than hand-constructing paths:

```ts
import { createMediasClient } from "@medias/contracts/client";

const client = createMediasClient("https://your-installation.example");
```

The helper accepts only an HTTP or HTTPS origin and appends `/api/v1` itself. It is a private workspace package, not a published npm SDK. External consumers must pin the OpenAPI source and generate their own types until a protected `contract-v*` release exists.

The management routes require the session JWT in `Authorization`; Workspace API keys cannot manage keys even though they share the same bearer transport. `POST /api/v1/api-keys` intentionally has no idempotency key: a missing response is ambiguous, so operators list and revoke the uncertain key before creating a replacement. `GET /api/auth/*` lives outside the typed client's `/api/v1` base. Although auth operations appear in the contract, `openapi-fetch` does not honor their operation-level server override, so mint or renew session JWTs with plain `fetch` or a separate origin-rooted client.

Operators: apply the expand migration `048_member_api_keys.sql` through the normal database migration sequence **before** rolling out the API and app. It installs the system-only credential table and security revocation triggers. Keep backups protected and never enable request-body or Authorization logging.
