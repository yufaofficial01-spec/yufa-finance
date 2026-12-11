# YUFA Finance — Open Registration & Developer Approval

Status: implemented in the PR branch; migration applied and verified on Supabase staging on 2026-12-11. It has not been applied to development or production.

## User flow

1. The ordinary public YUFA Finance application link opens the same public registration/login screen for everyone. There is no invitation, access code, personal invitation URL, payment, or checkout.
2. Registration uses Supabase Auth email/password with the user's display name stored as Auth user metadata. The existing minimum password length is eight characters.
3. Supabase email confirmation is required. An unverified account cannot read or write the central finance snapshot.
4. After email confirmation, a new account has status `pending_developer_approval`. The app shows name, email, Auth user ID, email verification status, account status, and a WhatsApp application link.
5. The WhatsApp link opens the developer number `+6285168168331` and pre-fills the user/account details. Opening or sending the message does not grant access.
6. The developer manually approves or rejects the request using the existing **Pengaturan → YUFA Admin Center** section.
7. Only an Authenticated, email-verified account whose database approval status is `approved` can pass the app shell and finance data RLS gate.

## Status lifecycle

- `pending_email_verification`: new registration has not completed Supabase email verification.
- `pending_developer_approval`: email is verified; developer approval is still required.
- `approved`: administrator has authorized access.
- `rejected`: the request was rejected.
- `suspended`: the account is temporarily blocked.
- Revoking an approved account returns it to `pending_developer_approval`; it does not delete the account or financial snapshot.

The Auth trigger creates the initial pending status and moves it to developer approval when `email_confirmed_at` changes. The trigger intentionally leaves newly inserted accounts pending email verification even if an Auth configuration would auto-confirm them; this fails closed rather than silently bypassing the required email-confirmation step. Supabase email confirmation must therefore remain enabled for normal public registration.

Existing users whose email was already confirmed before this migration are grandfathered as `approved` to avoid a mass lockout. Existing unverified users remain pending email verification. The backfill changes account-access metadata only; it never modifies finance records.

## Admin Center

The existing owner-only Admin Center is extended; no second dashboard is created. All privileged RPCs check the current authenticated user, verified `yusrulfalahh@gmail.com` allowlisted email, and active device session on the server/database. The administrator identity is email-based rather than pinned to a project-specific Auth UUID, so the same migration works in dev, staging, and production. A newly registered account using this exact email is automatically approved only after Supabase confirms that email; all other new accounts still require developer approval. Frontend checks are only presentation controls.

The Admin Center provides total registered accounts and status counts; user identity and timestamps; approve, reject, suspend, revoke approval, and separate account deletion actions; and an audit log. It does not expose balances, transactions, financial snapshots, passwords, access tokens, or refresh tokens.

Account deletion requires a separate confirmation and exact typed email. The database deletes only the selected Auth account; its Auth-linked finance snapshot, device/session and related account-owned records follow existing foreign-key cascade behavior. An account that owns a Family Workspace is blocked from deletion until ownership is transferred, preventing deletion from cascading into other members' data. Audit history retains a non-FK target ID/email snapshot.

## Security and operational boundary

- `public.yufa_account_approvals` is RLS enabled; users can select only their own approval status; client writes are revoked.
- `public.yufa_account_approval_audit` is RLS enabled and not directly exposed to authenticated users.
- The central `public.yufa_user_data` table receives an additional restrictive RLS policy that requires a verified email and `approved` status, alongside existing account/device/owner policies.
- The app checks approval before device registration and before cloud finance hydration. It rechecks approval during the existing device heartbeat so a revoked/suspended account is returned to the locked gate without deleting data.
- If an already-approved user loses email verification (for example, after an email-address change), the Auth trigger returns the account to `pending_email_verification`; after re-verification, it moves to `pending_developer_approval` so the developer must approve the newly verified address again.
- The server-side push dispatcher reads the approved-account list from the approval table and filters agenda, financial-reminder, active subscriptions, and cross-device activity notifications. If approval metadata cannot be read, dispatch fails closed with HTTP 503 rather than sending notifications.
- A network failure never clears local persistent data or signs out the account. Access remains fail-closed until server status can be verified.
- No Supabase service-role key is placed in the browser or repository.
- No payment gateway, payment webhook, membership activation, license grant, or invitation system is part of this design.

## Database and release

Migration: `20261211085655_yufa_open_signup_account_approval.sql`.

This migration is recorded in staging as version `20261211085655` and was verified after application: one existing Auth user remained approved, the existing finance row count remained unchanged, the approval gate returned `true` for the approved account and `false` for an unknown/pending identity, and the approval-status RPC returned `approved`. The staging project currently has no account using the allowlisted administrator email; that account must be registered and email-verified in the staging app to complete live Admin Center tests. No migration has been applied to development or production. Before production release, test the complete signup/email confirmation/WhatsApp/approval/revocation/deletion journey in staging, review security-advisor findings, and obtain separate approval for production migration and deployment.

This PR remains a Draft and must not be merged or deployed without CEO approval.
