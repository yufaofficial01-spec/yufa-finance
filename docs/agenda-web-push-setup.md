# Agenda Web Push — deployment checklist

This feature sends two browser push reminders for timed agenda rows in `state.calendarAgendas`:
- `30_MINUTES`: 30 minutes before the agenda starts.
- `AT_START`: at the agenda start time.

The scheduled Worker runs once per minute and interprets agenda date/time values in `Asia/Jakarta`. The delivery ledger provides an idempotency key and bounded retries.

## Required Worker secrets

Configure these in the Cloudflare Worker named `yufa-finance`, under **Settings → Variables and Secrets**. Add them as encrypted secrets, not plain-text variables:

| Secret name | Value source |
| --- | --- |
| `SUPABASE_PUBLISHABLE_KEY` | The project's public/publishable API key from Supabase project API settings. This is not a Supabase personal access token. |
| `SUPABASE_SERVICE_ROLE_KEY` | The project's service-role secret from Supabase API settings. Server-only; never expose it in browser code, GitHub files, logs, or chat. |
| `VAPID_PUBLIC_KEY` | Public key from the VAPID key pair. |
| `VAPID_PRIVATE_KEY` | Private key from the VAPID key pair. Keep this secret server-side. |
| `VAPID_SUBJECT` | A contact URI for the application server, for example a monitored `mailto:` address. |

Generate a VAPID key pair in a trusted local terminal, not in the repository. One option is the `web-push` CLI's `generate-vapid-keys` command. Copy the public and private values directly into the corresponding Cloudflare encrypted secrets. Never commit either key.

## Database environments

The additive migration is `supabase/migrations/20261203101000_agenda_web_push_persistence.sql`.

It creates:
- `yufa_push_subscriptions`, with user-scoped RLS policies.
- `yufa_push_delivery_ledger`, with RLS enabled and no client policies; trusted server-side operations use the service-role key.

The migration has been applied and verified in the development Supabase project. Do not apply it to production until the production release is explicitly approved.

## Deployment and verification

1. Confirm the migration exists in the intended Supabase environment.
2. Configure all five Worker secrets above.
3. Deploy only from the approved `main` branch after CI passes and release approval is recorded.
4. Confirm the Worker Cron Trigger is `* * * * *`.
5. In an installed PWA on a supported browser, sign in and select **Aktifkan pengingat agenda di perangkat ini**.
6. Create a test agenda with a future date and time; verify both reminder types and the corresponding rows in `yufa_push_delivery_ledger`.
7. Verify that an expired push endpoint is removed and that duplicate Cron executions do not create duplicate deliveries.

## Operational notes

- The Worker only accepts HTTPS subscription endpoints from known browser push-service hostnames to avoid turning the endpoint into an arbitrary server-side request proxy.
- A failed delivery can be retried up to three attempts. A partially successful retry can re-send to already-successful endpoints; the stable notification tag is intended to replace the same reminder in the notification tray.
- The scheduled scan currently pages through `yufa_user_data` because agenda rows are embedded in the account JSON state. This is suitable for the current small deployment but should be replaced with indexed agenda scheduling before the account count grows substantially.
- iOS Web Push requires the web app to be installed on the Home Screen and notification permission to be granted.
