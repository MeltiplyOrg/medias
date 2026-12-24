# Medias

Compose social posts, organize connected accounts, schedule publishing, and track delivery outcomes in one workspace.

[Website](https://meltiply.com/medias/) · [User documentation](https://meltiply.com/medias/docs/) · [Contributing](CONTRIBUTING.md) · [License](LICENSE)

## What Medias does

- Compose posts with media attachments and schedule them for connected social accounts.
- Organize accounts into Brand Profiles.
- Monitor publishing outcomes and retry eligible failures.

The app focuses on **Posts**, **Analytics**, **Channels**, and named weekly **Queues**. Inbox and a standalone media library are not app surfaces. Provider features depend on each platform's APIs and account permissions.

## Get started

Use the Node.js version in [`.node-version`](.node-version) and Bun from [`package.json`](package.json); Docker Compose and Make are also required.

```bash
make setup
make doctor
make dev
```

`make setup` installs dependencies, creates the ignored root `.env` from [`.env.example`](.env.example), fills blank secrets with private random values, starts PostgreSQL, applies migrations, and seeds local fixtures. Existing secrets are preserved. Open the URLs printed by `make dev`.

Development stays on loopback. Set `MEDIAS_DEV_TUNNEL=1 make dev` only when OAuth or webhook callbacks need a public URL; tunnel settings are in [`.env.example`](.env.example).

For unattended integrations, see [Workspace API keys](docs/api-keys.md).

One `APP_URL` serves the dashboard and `/api/*`. Local host/port and tunnel values derive automatically; `PUBLIC_SITE_URL` covers the separate landing/docs site. CORS trusts the app origin, and provider callback/media URLs derive from it. Credentials, provider approvals, and activation flags stay explicit.

Seeded local accounts all use `MediasLocal1!` and share the single Workspace:

| Email                  | Workspace role | Notes                                 |
| ---------------------- | -------------- | ------------------------------------- |
| `alpha@medias.local`   | Admin          | Installation Owner                    |
| `beta@medias.local`    | Admin          | Can invite/manage Editors and Viewers |
| `gamma@medias.local`   | Editor         | Can create and publish content        |
| `delta@medias.local`   | Viewer         | Read-only                             |
| `epsilon@medias.local` | Viewer         | Suspended until the Owner reactivates |

The seed also includes a pending invitation and sample Audit entries, so Members, Workspace, and Audit are populated on first sign-in. These credentials are for local development only. Under Vite development mode the sign-in form prefills the Owner; production and preview builds never do. Production installations create their own owner through the protected first-run setup in [self-hosting](docs/self-hosting.md#authentication-invitations-and-owner-recovery).

`bun run db:seed` refreshes the deterministic Analytics fixtures in an existing local database without resetting it, including 252 campaign publications across three Brand Profiles and five Platforms so every range and filter is populated.

## Deployment targets

Deploy a complete [managed Cloudflare staging or production installation](docs/alchemy-release.md)
with the operator-run Alchemy release flow, or run the production-built application and
Workers on your own host with [one Docker Compose file](docs/self-hosting.md).
The managed target requires your own Cloudflare/Neon accounts and Email Sending
domain. The self-hosted stack includes PostgreSQL, persistent workerd bindings,
durable queues, SMTP delivery, media verification, and optional TLS.
Both targets can be installed before Provider app review; connections and
publishing remain unavailable while their acceptance flags are false.

[`compose.yml`](scripts/cloudflare-local/compose.yml) provides only the development database and optional observability services; it is not the production deployment.

## Common commands

| Task                             | Command               |
| -------------------------------- | --------------------- |
| List available tasks             | `make help`           |
| Diagnose local setup             | `make doctor`         |
| Start the local stack            | `make dev`            |
| Run local Worker smoke checks    | `bun run local:smoke` |
| Run the main validation workflow | `make check`          |
| Build the public site and docs   | `make public-build`   |

`bun run local:teardown` discards the local database and volumes. Change-scoped verification is defined once in [`AGENTS.md`](AGENTS.md).

## Architecture

Bun monorepo. Cloudflare Workers provide the API and asynchronous publishing pipeline; PostgreSQL runs through Hyperdrive, and media is stored in R2 or any S3-compatible object store.

| Directory            | Responsibility                                                              |
| -------------------- | --------------------------------------------------------------------------- |
| `frontend/app`       | Authenticated React application                                             |
| `frontend/public`    | Astro landing page and user documentation                                   |
| `frontend/shared`    | Canonical controls, palette, icons, dialogs, feedback, motion, MorphingText |
| `workers/api`        | HTTP API and provider webhooks                                              |
| `workers/automation` | Scheduled publishing and background jobs                                    |
| `workers/state`      | OAuth coordination                                                          |
| `packages`           | Shared domain, database, provider, storage, auth, contract code             |

## Contributors and coding agents

- **Contributors:** [`CONTRIBUTING.md`](CONTRIBUTING.md) for setup, workflow, and pull requests.
- **Coding agents:** [`AGENTS.md`](AGENTS.md) for repository invariants and verification commands.
- **API work:** [`packages/contracts/README.md`](packages/contracts/README.md) for OpenAPI and generated clients.
- **UI translations:** [`docs/i18n.md`](docs/i18n.md).
- **Deployment:** [`docs/alchemy.md`](docs/alchemy.md) and [`docs/alchemy-release.md`](docs/alchemy-release.md) for infrastructure ownership and release safety.
- **Alchemy:** [`docs/alchemy.md`](docs/alchemy.md) for stage names, encrypted state, and offline verification.
- **Release acceptance:** [MVP checklist](docs/release-acceptance.md) for real-account verification, deployment, upgrade, and recovery before production.
- **CI:** [CI checks](docs/public-ci.md).

## License

Copyright (C) 2026 Meltiply

Medias is free software under the [GNU Affero General Public License, version 3 or later](LICENSE) (AGPL-3.0-or-later). You may use, modify, and share it, including commercially. If you distribute it, or let others use a modified version over a network, you must offer them its source under the same license. It comes with no warranty.

If those terms do not work for you, [ask in Discussions](https://github.com/MeltiplyOrg/medias/discussions) about a commercial license. Versions published before this license change remain under the license that shipped with them.

Third-party material keeps its own terms; see [third-party notices](THIRD_PARTY_NOTICES.md) and the [licensing and publication guide](docs/licensing.md). The dependency license gate does not establish contributor ownership or certify binary redistribution.
