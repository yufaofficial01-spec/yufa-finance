# PR #17 / #27 / #28 Integration Audit Checkpoint

Date: 2026-12-03
Repository: yufaofficial01-spec/yufa-finance
Integration branch: integration/pr-17-27-28-20261203
Baseline: main @ 95b7607c01d0f7384a52cda8d6cd35c623999f85

## Scope and safety state

This branch was created directly from the verified main SHA above. At this checkpoint it contains no feature-code changes. main, production data, Supabase migrations, secrets, and deployment configuration have not been modified. No merge, deployment, force-push, or production operation has been performed.

PR head refs reviewed:
- PR #17: stage1/account-session-revocation-20261202 @ 958986edb6fb3b1933be21936d8d6edfda299eb3
- PR #27: feature/server-push-specific-notifications-20261203 @ 07ac3c64340da018b3847a85b56d4c1d711e77a3
- PR #28: feat/agenda-web-push-reminders @ 21514eeebdf8f701644992479c243858f1e1bb76

All three PRs diverge from current main. PR #17 reports a base SHA of edb939004352ff5bc991c2f368e0f3f0c6094fe2; PR #27 and #28 report 7cf80babcaa057a9db09a3750479b81cb6d1a624. They must be reconciled against the current baseline, not merged by branch order.

## Supabase migration ledger evidence

The connected development project is yufa-finance-dev (ref hepnfyfyxjytwvwmwbqo). Its migration ledger contains:
- 20261130000650 yufa_account_devices
- 20261203101055 agenda_web_push_persistence

The repository main migration filename for account devices is 20261130090000_yufa_account_devices.sql, so the database ledger and repository filename are not identical. Do not rename, replay, or attempt to repair this history automatically.

PR #27's 20261203101055_agenda_web_push_persistence.sql and PR #28's 20261203101000_agenda_web_push_persistence.sql have identical SQL blob content, but different migration versions. The development database already records version 20261203101055. Retain that applied migration as the canonical history and exclude the duplicate 20261203101000 file from any final migration set.

Development schema inspection showed:
- public.yufa_account_devices: RLS enabled, 12 rows.
- public.yufa_push_subscriptions: RLS enabled, 0 rows.
- public.yufa_push_delivery_ledger: RLS enabled, 0 rows.
- public.yufa_user_data: RLS enabled, 6 rows.

The schema includes delivery-ledger endpoint_hash and push-subscription device_id/is_active/revoked_at columns. These facts describe development only and do not establish production migration state.

## Security and dispatcher findings

1. PR #27 is the stronger candidate for per-device session registry and database authorization checks. Its restrictive RLS policy and explicit current-session checks are materially stronger than a UI-only device-history deletion.
2. PR #17's signOut({scope: 'others'}) is not a substitute for per-device revocation. Keep only independently reviewed changes that do not duplicate or weaken PR #27.
3. Deleting auth.sessions rows and enforcing private.yufa_current_device_session_active() at database/RLS boundaries can deny access to protected database resources even while a previously issued JWT remains cryptographically valid. Do not describe this as universal immediate JWT invalidation. Audit every sensitive RPC, table, Storage policy, and Edge Function separately.
4. PR #27 creates a two-argument yufa_save_my_data overload in its device migration, while the current frontend contract is the four-argument RPC. PR #27's later migration redefines the four-argument RPC. Before integration, audit grants/default privileges and all callers of both signatures; preserve the four-argument response and optimistic-revision contract.
5. PR #27's Edge Function obtains only agenda candidate fields through yufa_get_agenda_push_candidates(), avoiding a full read of financial state. It is a better least-privilege dispatcher candidate than PR #28's Worker dispatcher.
6. PR #28's Worker dispatcher scans public.yufa_user_data with select=user_id,state, which transfers complete financial JSON state into the Worker although only calendarAgendas is needed. Do not adopt this dispatcher as written.
7. PR #28's Worker subscription query filters by user_id but does not filter is_active=true or device_id. This can attempt delivery to revoked/inactive subscriptions after PR #27's revocation migration marks them inactive.
8. PR #27's reminder migration changes ledger idempotency uniqueness to include endpoint_hash. PR #28's Worker still uses the older four-column on_conflict target without endpoint_hash. These implementations are incompatible as written.
9. PR #28's Worker subscription registration route writes subscriptions without device_id. PR #27's Edge dispatcher selects only active subscriptions with non-null device_id. Do not combine these registration and dispatch paths without a single consistent device-bound contract.
10. PR #27 Edge Function uses a three-minute lookback. This can send late reminders and does not meet the strict one-minute timing bucket represented by PR #28's agenda-reminders.mjs. Reuse the calculator only after adding per-agenda timezone handling and aligning the Edge dispatcher to the same deterministic bucket semantics.

## Provisional architecture direction (not yet implemented)

- Device/session registry and restrictive authorization: PR #27, after a full security and RPC audit.
- Reminder time calculation: PR #28's deterministic calculator, adapted to honor each agenda's explicit timeZone (falling back to Asia/Jakarta).
- Dispatcher: one least-privilege Supabase Edge Function based on PR #27.
- Scheduler: one Cloudflare Worker Cron trigger that invokes the Edge Function using a server-only cron secret. The Worker must not independently scan financial state or send push notifications.
- Delivery ledger: one schema and one idempotency key including endpoint_hash.
- Subscription registration: one path that always binds the subscription to the active device_id and sets active state consistently.

This is a design direction only. It is not a completed implementation or approval to add production secrets/configuration.

## Required blockers before code integration

- Obtain a Git CLI working tree with authenticated remote access and fetch current main and all three PR heads.
- Rebase/cherry-pick selectively on the integration branch and inspect actual three-way conflicts.
- Audit all SQL definitions, grants, policies, function overloads, Storage authorization, and JWT/session behavior.
- Confirm migration state separately for development and production; never replay an applied migration.
- Implement a single scheduler-to-dispatcher call path and consistent subscription schema.
- Run full repository tests, SQL/migration checks, Deno typecheck, Wrangler dry-run, offline/cloud recovery tests, revocation authorization tests, reminder timezone/deduplication tests, and production asset/entrypoint parity tests.
- Create a draft integration PR only after a coherent code change exists; do not merge or deploy until every required gate passes.

## Current result

Audit checkpoint committed to this integration branch only. No feature PR has been integrated, no tests are represented as passing, no integration PR has been opened, and no production action has been taken.
