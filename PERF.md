# API performance

Scope: authenticated hot read endpoints in the selfhost production Compose runtime. Measurements used the production Docker image, workerd 1.20261129.1 through Miniflare, PostgreSQL 18.7, Hono 5.0.0, pg 8.23.1, and a deterministic populated fixture. No production, write, charging, or email path was load-tested.

Method: k6 `constant-arrival-rate`, three endpoint families running together, varied path parameters and two users. The contract lock covers 193 cases across alpha, beta, anonymous, and invalid-input requests. It was recorded once from the original production build and was not re-recorded.

## Result

Before is the mean of the two original baseline runs. After is the mean of the two checked-in reference production runs. Times are milliseconds.

| Endpoint | Before p50/p95/p99 | After p50/p95/p99 | p99 change |
| --- | --- | --- | --- |
| aggregate | 56.8/100.5/142.2 | 43.3/74.1/100.5 | -29.3% |
| analytics_dashboard | 79.4/135.0/170.8 | 63.1/86.8/108.3 | -36.6% |
| analytics_posts | 58.4/102.9/130.9 | 46.3/66.7/75.0 | -42.7% |
| analytics_summary | 64.1/94.9/117.5 | 48.6/77.2/109.6 | -6.7% |
| brand_profiles | 50.5/76.9/107.3 | 38.1/55.0/64.8 | -39.6% |
| platform_capabilities | 32.4/57.5/71.6 | 22.9/37.7/48.4 | -32.4% |
| platforms | 56.0/88.2/118.1 | 40.3/59.9/65.4 | -44.7% |
| post_detail | 64.8/107.5/145.1 | 51.3/79.8/106.0 | -27.0% |
| posts_list | 78.4/127.3/145.0 | 62.5/85.1/112.1 | -22.7% |
| queue_detail | 46.7/90.9/104.2 | 35.9/50.7/62.7 | -39.8% |
| queues_list | 47.9/69.8/101.5 | 36.4/55.5/80.1 | -21.1% |
| users_me | 49.4/81.8/98.5 | 37.0/55.2/79.3 | -19.5% |

Both final runs completed 543 requests with zero errors. Their aggregate p99 values were 100.67ms and 100.33ms. The original baseline runs were 146.31ms and 138.02ms, an aggregate noise floor of 8.29ms.

A faster low-noise window measured aggregate p99 at 78-82ms after the same code changes, but that window could not be reproduced consistently on the shared VM. The table uses the later controlled duplicate pair rather than the best observed window.


## Baseline trace attribution

The original common floor was approximately 70ms at p99, measured directly on `platform_capabilities`, which performs no tenant database read. That floor contained routing, JWT verification, session validation, actor resolution, response serialization, compression, logging, and two separate request-scoped system-database connection lifecycles. SQL execution for those account lookups was only about 0.06-0.13ms mean; connection startup and protocol round trips dominated.

Every protected tenant read additionally opened an authenticated RLS connection, started a transaction, installed the actor settings, executed endpoint reads, and committed. Approximate original p99 attribution:

| Endpoint | Original p99 | Dominant attribution beyond the common floor |
| --- | --- | --- |
| analytics_dashboard | 157-184ms | Tenant connection and transaction round trips; about 15ms endpoint SQL; serialization/runtime remainder |
| posts_list | 143-147ms | Tenant connection plus six or more sequential round trips; hydration and deep-offset SQL were smaller at fixture size |
| post_detail | 141-149ms | Same connection/round-trip shape as posts_list with one base row |
| analytics_posts | 124-138ms | Tenant connection/transaction plus roughly 4-7ms aggregate SQL |
| analytics_summary | 112-123ms | Tenant connection/transaction plus roughly 1-8ms aggregate SQL |
| platforms | 113-123ms | Tenant connection/transaction plus roughly 4ms account reads |
| brand_profiles | 96-119ms | Tenant connection/transaction plus sub-millisecond read SQL |
| queues_list | 85-118ms | Tenant connection/transaction, active-org validation, lifecycle check, and queue page read |
| queue_detail | 98-111ms | Tenant connection/transaction, queue row, and lifecycle validation |
| users_me | 91-105ms | Tenant connection/transaction plus roughly 1.4ms read SQL |
| platform_capabilities | 71-72ms | Common floor only; no tenant query |

## Kept fixes

### 1. Combined session validation and actor resolution

Prediction: aggregate p99 115-125ms, a 15-20ms gain, by removing one duplicate system-database connection lifecycle from each bearer-token request.

Actual: aggregate p99 became 109.29/124.33ms in the two post-fix runs, versus 146.31/138.02ms at baseline. p95 became 78.62/84.76ms versus 103.68/97.36ms. Contract lock passed clean and under load; backend tests passed. Kept.

The fast path is one SQL query implementing the conjunction of the prior session and membership predicates. Cases without an existing membership still fall back to the original provisioning path.

### 2. Pipelined independent tenant reads

Prediction: posts list/detail p99 would improve by 8-15ms and analytics dashboard by 4-8ms by sending independent hydration or aggregate reads together on the already checked-out transaction connection.

Actual: in the first valid duplicate measurements, aggregate p99 was 78.31/79.18ms versus 109.29/124.33ms after fix 1, and aggregate p95 was 66.30/66.16ms versus 78.62/84.76ms. Contract lock passed clean and under load; backend tests passed. Kept.

This uses pg 8.23.1 pipeline mode. Only independent reads are concurrent; transaction setup, dependent reads, and commit ordering remain sequential.

## Failed and reverted

### Authenticated-connection preconnect

Prediction: aggregate p99 65-72ms by overlapping the authenticated-pool socket handshake with independent session resolution.

Actual: aggregate p99 regressed to 525.28ms and p95 to 162.64ms in the comparable loaded measurement. The contract still passed, but the performance rule failed decisively, so the change was fully reverted. The cause is unproven; duplicate/unconsumed connections or workerd socket-handshake contention are hypotheses only.

## Where the remaining time goes

`platform_capabilities` has no tenant query, so its final p50/p99 of about 23/48ms is the common request floor: routing, JWT verification, live session/actor lookup, workerd execution, response serialization, compression, and logging. SQL execution measured by `pg_stat_statements` is usually sub-millisecond for the combined actor query, but each request still creates request-scoped database connections and transaction round trips.

The nested security-definer RLS helpers are now a major database-side cost. `public.auth_active_org_role()` calls `auth_active_org_id()` and `auth_active_user_id()`, and `auth_active_user_id()` again calls `auth_active_org_id()`. Direct invocation cost measured several milliseconds even though equivalent flat SQL is sub-millisecond. Rewriting those functions requires a migration and was not done.

## CI regression gate

The selfhost production-image workflow now includes an API performance job. It loads the exact built runtime and database images, starts the production Compose deployment, freezes the deterministic fixture one second before the contract-lock reference time, reproducing the recorded seed-to-read boundary relationship, checks the 193-case contract lock, runs the fixed-arrival-rate hot-read test twice, and fails when the mean p99 of the two measured runs exceeds the checked-in reference mean after the duplicate-run noise floor and CI hardware scale factor.

The reference values and duplicate-run noise floors live in `scripts/cloudflare-local/perf-reference.json`; run logs are uploaded as CI artifacts. The contract snapshot remains immutable at `scripts/cloudflare-local/perf-contract.snapshot.json`.

## Structural changes waiting for approval

None were pre-approved, so none were applied.

| Rank | Change | Expected local p99 effect | Approval needed |
| --- | --- | --- | --- |
| 1 | Rewrite nested RLS helper functions as flat/stable SQL in a migration | Perhaps 5-15ms on tenant reads; larger on analytics and validation-heavy reads | Migration approval |
| 2 | Revisit database connection reuse/warming with a workerd-safe design | Potentially 10-25ms across every protected read; prior naive preconnect regressed badly | Runtime/pooling design approval |
| 3 | Precomputed analytics tables with background refresh | Analytics dashboard could move from about 108ms toward the common floor plus small lookup cost, perhaps 60-80ms | Migration and background-job approval |
| 4 | Shared or durable per-user read cache with write invalidation | Cache hits could approach the common auth floor, roughly 45-55ms p99 in the current environment | Cache semantics and invalidation approval |
| 5 | Edge caching or CDN caching | Not suitable for current private `no-store` authenticated reads without changing cache semantics | Explicit cache-semantics approval |
| 6 | Read replicas | Little local benefit because SQL time is small and connection setup dominates; perhaps 0-5ms except heavy analytics | Infrastructure approval |
| 7 | API/database regional co-location or regional replicas | Already co-located locally; real-user network benefit depends on deployment topology | Infrastructure approval |
| 8 | HTTP/2 or HTTP/3 and TLS 1.3 session resumption at the edge | Not measurable in the direct local HTTP harness; real-user handshake/tail benefit depends on edge | Edge deployment approval |
| 9 | Load shedding and spare capacity | No unloaded local p99 gain; protects tail latency during spikes | Timeout/shedding policy approval |
| 10 | Hedged requests to dependencies | Not recommended for PostgreSQL reads here; adds duplicate load and ambiguous tail behavior | Not requested |
| 11 | Runtime upgrade | Unknown until measured; workerd is already pinned to 1.20261129.1 | Runtime upgrade approval |

## Response-changing API design ideas not applied

These may be worthwhile product/API changes but were not made because they change responses or response semantics:

- Batch or expand endpoints so a client can fetch posts with selected hydration data in one explicit request shape.
- Field selection to omit analytics, assets, targets, or distribution fields clients do not render.
- Smaller default page sizes for post lists.
- Streaming or newline-delimited pagination for very large list responses.
- Shared-cache-friendly response semantics for public or low-sensitivity reads.
- Conditional-response behavior that returns fewer bytes when a client validator is fresh, beyond the existing ETag handling.
