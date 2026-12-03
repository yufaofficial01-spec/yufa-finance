# YUFA Finance Web Push setup

This feature sends agenda reminders from Supabase even when the installed PWA is closed.

## Required server secrets

Configure these Edge Function secrets in the target Supabase project. Never commit the private key or cron secret.

- `YUFA_VAPID_PUBLIC_KEY`: public VAPID key (URL-safe Base64).
- `YUFA_VAPID_PRIVATE_KEY`: private VAPID key (URL-safe Base64).
- `YUFA_VAPID_SUBJECT`: contact URI, e.g. `mailto:admin@example.com`.
- `YUFA_AGENDA_CRON_SECRET`: long random secret used only by the database scheduler.

The public VAPID key must also be placed in `cloud/supabase-config.js` as `pushVapidPublicKey`. This key is public by design; never put the private key there.

Generate a VAPID pair using the pinned Web Push library's key generator in a trusted local environment. Store the private key only in Supabase Edge Function secrets.

## Database scheduler

The project must have `pg_cron`, `pg_net`, and Vault enabled. Store the project URL and the same cron secret in Vault, then schedule the dispatcher:

```sql
select vault.create_secret('https://YOUR_PROJECT_REF.supabase.co', 'yufa_project_url');
select vault.create_secret('YOUR_YUFA_AGENDA_CRON_SECRET', 'yufa_agenda_cron_secret');

select cron.schedule(
  'yufa-agenda-push-every-minute',
  '* * * * *',
  $$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'yufa_project_url')
        || '/functions/v1/agenda-push-dispatch',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-yufa-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'yufa_agenda_cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    );
  $$
);
```

Do not run this scheduler setup against production until the migration, function, secrets, and end-to-end push tests have been reviewed.

## Device enrollment

Users must install YUFA Finance as a PWA where required by the operating system, sign in, allow notifications, and press **Aktifkan notifikasi agenda di perangkat ini** on each device. The subscription is stored per account and endpoint under RLS.

iOS/iPadOS Web Push requires an eligible Home Screen web app and OS notification permission. Focus / Do Not Disturb can still suppress visible alerts.

## Reminder behavior

- Every agenda with a valid date and start time gets a reminder 30 minutes before and at its start time.
- Agenda times are stored with the device's IANA timezone. Older agenda records without a timezone default to Asia/Jakarta.
- The dispatcher runs once per minute. Delivery is therefore minute-precision, not second-precision.
- A unique delivery key prevents duplicate delivery to the same subscription for the same agenda reminder.
- Agenda records without a start time are not scheduled; the UI now requires a start time.
- If the user disables notifications in settings, the dispatcher skips that user's agendas.
