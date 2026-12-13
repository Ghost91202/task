# 7ask — Scalability Capacity Report

**Updated:** 2026-12-13

## Planning Workload

The following is an infrastructure planning model, not an observed production result:

- 1,000,000 registered users
- 200,000 daily active users
- 50 API requests per daily active user
- 10,000,000 API requests/day
- 116 average requests/second
- 1,158 peak requests/second at a 10x planning multiplier
- 10,000 illustrative concurrent Realtime clients

## Verified Repository Capacity Controls

- Per-account query cache with stale-while-revalidate and in-flight deduplication.
- Feed and repository pagination use cursor or bounded page patterns.
- Messaging uses an aggregated inbox RPC, cached SQLite inbox/messages, cursor history, and one inbox plus one active-conversation channel.
- Focus World uses server aggregate RPC data rather than room-member fan-out.
- Local SQLite write transactions are serialized by account.
- Managed Realtime channels use stable topics, bounded backoff, and deferred cleanup.

## Infrastructure Stages

- **Stage A:** Use current Supabase project with the existing indexes, local-first reads, account cache, bounded pagination, scoped Realtime and this report's instrumentation.
- **Stage B:** Add database compute and pooling only after sustained throughput and EXPLAIN data show saturation. Introduce maintained leaderboard/world aggregates and worker-backed push delivery as traffic grows.
- **Stage C:** Evaluate distributed caching for public aggregate/configuration workloads, read replicas only for safe read workloads, and feed projections only after measured follower/read distributions justify them.
- **Stage D:** Conduct authorized staging load tests, partition only proven hot tables, and scale Realtime/Broadcast independently of PostgreSQL storage.

## Explicitly Not Claimed

- No one-million-user load test was run.
- No Realtime or PostgreSQL production saturation measurements are available.
- No provider-plan limit or monthly-cost claim is verified.
- No infrastructure purchase or paid-plan upgrade was initiated.

## Required Before Capacity Claim

- Deploy staging migrations and two-account RLS fixtures.
- Run k6 smoke, baseline, spike, soak and reconnect-storm tests.
- Record median/p95/p99 latency, throughput, error rate, PostgreSQL CPU/I/O/connections/locks, Realtime throughput/lag and cache hit ratio.
- Validate actual egress, storage growth and provider limits.
