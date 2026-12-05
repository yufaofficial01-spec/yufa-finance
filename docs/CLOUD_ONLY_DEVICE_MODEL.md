# Cloud-only device model

## Authoritative data model

- Supabase `public.yufa_user_data` is the only authoritative persistent store for financial state, report archives, and onboarding completion.
- A browser or installed PWA is an authenticated access client, not a separate financial-data owner.
- The application keeps the active cloud snapshot in JavaScript memory only while the authenticated cloud session is valid.
- The production entrypoint is `index.html`. There is no second production HTML copy.

## Session and hydration

1. The unauthenticated screen is shown while no verified cloud session is available.
2. After sign-in, the app registers and validates the device session.
3. It fetches the authenticated account snapshot from Supabase.
4. It applies and verifies the full snapshot in memory.
5. Only then does it reveal the financial application shell and enable cloud sync.

An empty account receives a validated empty document in the cloud. A device never seeds a new cloud account from an unverified legacy local snapshot.

## Writes and multi-device updates

- Financial changes are represented in memory and observed by the cloud-sync coordinator.
- A write is sent to the revision-guarded Supabase RPC. A revision conflict is reconciled; it is never blindly overwritten.
- A transient or permanent write failure is surfaced and the unconfirmed in-memory change is rolled back to the last cloud-confirmed snapshot.
- Supabase Realtime changes are scoped to the authenticated user row. Connected devices pull and verify the newer cloud snapshot; polling remains a recovery path.
- A successful cloud commit is the only event that makes a change authoritative for every device.

## Offline behavior

- Financial reads and writes require a live, verified cloud connection.
- Offline writes are rejected. The active client does not enqueue financial snapshots into IndexedDB or Local Storage for later replay.
- When cloud connectivity is unavailable, the financial UI is locked/read-only and no local copy is promoted to primary data.

## Device storage boundary

The application shell, browser runtime, authentication session, and non-financial device/session metadata are separate from financial data. The app may use transient memory to render the active view, but financial state and report archives are not persisted as a device-owned database.

Legacy Local Storage keys from older releases may still exist on devices. They are not used by cloud-only boot and must not be silently uploaded, merged, overwritten, or deleted. Any future one-time legacy transfer must validate the source, check the destination revision, preserve a verified backup, read back the committed cloud payload, and only then offer explicit cleanup.

## Release gates

- Keep all financial database rows and RLS policies intact.
- Never truncate, reset, or replace production financial data.
- Run the full automated suite, Deno checks, Wrangler dry-run, and CodeQL before merge.
- Deploy only from `main` after all required checks pass.
- Verify fresh-device login, existing-device login, cloud write/read-back, two-device Realtime convergence, offline lock, reconnect hydration, and legacy-data preservation in real browsers before claiming production acceptance.
