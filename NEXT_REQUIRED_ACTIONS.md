# Next required actions — 1.4.3

1. Confirm the canonical GitHub repository and compare its current branch with this ZIP before pushing any changes.
2. Verify the Supabase Auth Google provider and redirect allow-list for the final HTTPS app origin.
3. Verify the app URL and test login/logout, family membership, and Auto Sync in an authenticated browser.
4. Deploy this 1.4.3 package to the existing Cloudflare Worker `yufa-finance` only after review/approval. Do not overwrite another Worker.
5. Confirm the service worker installs `yufa-finance-shell-v6`, then test both light and dark themes on a real phone.
6. Connect Sentry (or provide an authorized monitoring path) and configure release/environment monitoring.
7. Enable Supabase leaked-password protection after reviewing the auth policy.

No database migration is included or required for this UI-only revision.
