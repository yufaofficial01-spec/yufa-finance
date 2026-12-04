# YUFA Finance Web Push setup

The installed PWA receives agenda reminders from a server-side dispatcher. Browser timers are not used for closed-app delivery. The dispatcher reads only the minimum agenda fields through a restricted database function; it never receives the complete financial-state document.

## Secret placement

The Cloudflare scheduled handler runs the one-minute Cron and authenticates directly to the Supabase Edge Function. It is an internal scheduler only; it does not call the application hostname. The Edge Function performs the database scan and Web Push signing.

Configure these values as **Supabase Edge Function secrets** for `agenda-push-dispatch`:

- `YUFA_VAPID_PUBLIC_KEY`: URL-safe Base64 public VAPID key.
- `YUFA_VAPID_PRIVATE_KEY`: URL-safe Base64 private VAPID key.
- `YUFA_VAPID_SUBJECT`: contact URI, such as a mailto URI.
- `YUFA_AGENDA_CRON_SECRET`: high-entropy shared secret used only between the internal Cloudflare Cron scheduler and this Edge Function.

Configure the same `YUFA_AGENDA_CRON_SECRET` as a **Cloudflare Worker secret** named `YUFA_AGENDA_CRON_SECRET` for the internal scheduled handler. The public application must be served from Pages; the scheduler must not rely on the `workers.dev` hostname.

The VAPID private key remains in the Edge Function secret store because that component performs the cryptographic Web Push signing. It must never be placed in browser code, Git, build artifacts, or Worker logs. Only the public VAPID key belongs in `cloud/supabase-config.js` as `pushVapidPublicKey`.

Do not paste secret values into source files, SQL migrations, issue comments, or chat messages.

## Cloudflare scheduling

The internal scheduler configuration declares the Cron Trigger `* * * * *`. Its `scheduled()` handler invokes:

`/functions/v1/agenda-push-dispatch`

The Edge Function validates the shared secret before accessing service-role data. Do not also enable a Supabase `pg_cron` schedule for this dispatcher; running two schedulers would create unnecessary duplicate invocations. Database uniqueness constraints remain a second line of defense against duplicate deliveries.

Cloudflare Cron runs at minute granularity. The reminder delivery target is therefore the minute containing the scheduled reminder, not second-level precision.

## Database migration and Edge Function

Apply migrations in order:

1. `20261203101055_agenda_web_push_persistence.sql` — original additive baseline, already present in production migration history and restored to source control from the recorded migration statements.
2. `20261203120000_yufa_web_push_agenda_reminders.sql` — extends the existing subscription and delivery-ledger tables with device binding, endpoint-specific idempotency, service-role grants, and a least-privilege agenda-only RPC. It does not create parallel push tables or grant the dispatcher broad SELECT access to financial state.
3. `20261203130000_yufa_device_session_revocation.sql` — adds device-session enforcement and per-device revocation while preserving pre-migration Auth sessions during gradual enrollment; explicitly revoked sessions do not receive this compatibility fallback. It also restricts each push subscription to its owning active device session.
4. `20261203140000_yufa_guard_current_cloud_save_rpc.sql` — guards the four-argument cloud-save RPC used by the current app.
5. `20261204120000_yufa_cross_device_activity_push.sql` — queues privacy-minimal account activity events and sends them only to other currently enrolled devices.
6. `20261204130000_yufa_active_agenda_push_recipients.sql` — applies the same active-device and valid-Auth-session requirement to agenda reminder recipients.

These migrations are additive and do not rewrite financial records.

Deploy `agenda-push-dispatch` with gateway JWT verification disabled **only because** the function validates `x-yufa-cron-secret` itself. Keep that secret mandatory; an empty or missing secret must fail closed.

## Device enrollment

On each supported device:

1. Install YUFA Finance as a PWA where the platform requires it.
2. Sign in and allow notifications.
3. Open Settings and press **Aktifkan notifikasi agenda di perangkat ini**.
4. Confirm that the device appears in Device History and its subscription is stored against the same device ID.

iOS/iPadOS Web Push requires an eligible Home Screen web app on a supported OS version and notification permission granted for that installed app. Focus / Do Not Disturb may still suppress visible alerts.

## Reminder behavior

- A valid agenda with a start time receives reminders 30 minutes before and at its start time.
- Agenda records store an IANA timezone. Older records without a timezone default to `Asia/Jakarta`.
- The dispatcher scans once per minute; delivery is minute-precision.
- The existing delivery ledger tracks status and attempts; its idempotency key is extended to prevent duplicate sends to the same endpoint for the same agenda reminder and start time.
- Changing an agenda's date or time changes the reminder key. Deleted or cancelled agendas are skipped.
- Subscriptions with invalid or expired endpoints are deactivated.
- Disabling notifications in app settings prevents new reminder sends.
- Push bodies contain the agenda title and start time only; free-form notes are intentionally omitted from lock-screen previews.

## Automated production release gates

The GitHub Actions deployment job runs only from `main`, after the complete test job passes. Before changing production, it requires these repository Actions secrets:

- `CLOUDFLARE_API_TOKEN` — scoped to Workers Scripts Write and Workers Secrets Write for the configured account.
- `SUPABASE_ACCESS_TOKEN` — Supabase personal access token with project deployment access.
- `SUPABASE_DB_PASSWORD` — database password for the linked project.
- `YUFA_AGENDA_CRON_SECRET` — high-entropy shared secret; use the same value for the Edge Function and Worker.
- `YUFA_VAPID_PUBLIC_KEY` — public VAPID key.
- `YUFA_VAPID_PRIVATE_KEY` — private VAPID key; stored only as an Actions secret and Supabase Edge Function secret.
- `YUFA_VAPID_SUBJECT` — valid contact URI, normally a `mailto:` URI.

Add them under GitHub repository **Settings → Secrets and variables → Actions**. Never commit them or send them in chat.

The release sequence is fail-closed: validate all required secrets, link Supabase, apply ordered migrations, set Edge Function secrets, deploy the Edge Function, set the Cloudflare Worker cron secret, inject only the public VAPID key into the built browser config, then retain the internal one-minute Cron Trigger. The Pages Git integration, not a public Worker deployment, releases the application. Post-deploy checks verify the public key is present and that an unauthenticated dispatcher request receives HTTP 401; the check does not send a test notification.

If any required secret is absent or any step fails, the deployment job stops. The database migration step is additive and preserves legacy sessions during enrollment; financial data is not rewritten.


## Read-only production audit — 2026-12-03

- Remote migration history already contains `20261203101055 agenda_web_push_persistence`. Its exact recorded SQL statements were restored to source control as `20261203101055_agenda_web_push_persistence.sql` so local and remote migration histories agree.
- Production currently has `yufa_push_subscriptions` and `yufa_push_delivery_ledger`; both contain **0 rows**. `yufa_account_devices` contains **12 device records**. Existing device history is preserved.
- Supabase currently reports **no deployed Edge Functions** for this project.
- Cloudflare Worker `yufa-finance` currently has **no Cron schedules**. Its listed secret binding is `YUFA_VAPID_PRIVATE_JWK`; do not remove or overwrite it. The new `YUFA_AGENDA_CRON_SECRET` binding is absent.
- No migration from PR #27 has been applied. This audit performed read-only database queries and made no production schema or financial-data changes.


## Cross-device activity notifications

The same dispatcher also sends a generic account-update push to other enrolled devices when a verified device saves a new cloud revision.

- A database trigger writes only the account ID, source device ID, and cloud revision to a server-only event queue. It never copies transaction amounts, wallet names, balances, merchants, or notes.
- The source device is excluded from the activity recipient query. Only a different device with an active device record, an active registered Auth session, a valid Auth session, an active push subscription, and a subscription created before the event can receive the push.
- Agenda reminders use the same active-device and valid-Auth-session gate. A stale push subscription cannot receive agenda reminders after its Auth session expires, is deleted, or its device is revoked.
- The event and per-endpoint delivery ledger are inaccessible to browser roles; only the service role can read or mutate them.
- A unique event/revision key and unique event/endpoint delivery key prevent duplicate sends. Transient failures are retried a bounded number of times; expired endpoints are deactivated.
- Turning off the account notification setting suppresses activity and agenda push delivery.
- Explicitly signing out unregisters the current device session and disables that device's push subscription before local sign-out. Revoking a device continues to disable all its subscriptions and sessions.
- The lock-screen message is deliberately generic: **“YUFA Finance diperbarui — Ada perubahan data akun dari perangkat lain.”** Detailed financial data remains inside the authenticated app.

Each device must independently grant browser notification permission and enable **Notifikasi Agenda & Aktivitas Antarperangkat** in Account & Security. A permission grant on one device does not grant permission on another. Existing accounts and device records are not automatically subscribed.

## Two-device acceptance test

This final check requires two real browsers or devices signed in to the same test account; source-level CI cannot prove browser push delivery or cross-device Realtime behavior.

1. Sign in on both devices and confirm both are registered as active devices with active Auth sessions.
2. Enable push independently on each device and grant its browser notification permission.
3. On device A, change a benign non-financial profile or preference field. Confirm device B receives the generic activity notification and its visible app data converges to the same cloud revision.
4. Confirm device A does not receive its own activity push.
5. Log out or revoke device B, then make another benign change on A. Confirm B is excluded from both agenda and activity push delivery.
6. Sign B back in, re-enable push if needed, then repeat the benign update test.
7. For offline recovery, make a benign local preference change while A is offline, reconnect it, and verify the queued revision reaches cloud without overwriting a newer cloud revision.

Do not create fake financial transactions or modify production financial records for this test. Record the cloud revision, device-session eligibility counts, and delivery status only; never record push endpoints, auth tokens, or subscription key material.
