# PR #93 — Smart Finance Assistant & UI/UX theme enhancement

## Scope

This change set is deliberately limited to the two requested product outcomes:

1. Preserve and regression-test the existing Smart Finance Assistant unified experience.
2. Upgrade the app appearance controls with system-aware theme mode and selectable accent palettes.

## Smart Finance Assistant contract

- The transaction page continues to expose one unified assistant input for natural-language chat, transaction parsing, and receipt scanning.
- Receipt image processing remains transient; images are not written into financial state.
- The assistant uses authenticated account context from the Worker. It must not trust a client-supplied user ID or access another account's data.
- Parsed transactions and proposed actions remain drafts until the user reviews and explicitly confirms them through the normal mutation path.
- The AI endpoint does not directly write financial records. Local deterministic fallback remains available when the external provider is unavailable.
- Existing tests in `tests/smart-finance-assistant.test.cjs` remain part of the required Node test suite. A PR #93 regression contract is added in `tests/pr93-smart-assistant-theme-ui.test.cjs`.

## Theme behavior

- Supported modes: `dark`, `light`, and `system`.
- System mode resolves from `prefers-color-scheme` and responds to operating-system appearance changes while preserving the stored `system` preference.
- Supported accent palettes: `blue`, `emerald`, `violet`, `rose`, and `amber`.
- Theme mode and accent palette are reflected in `appState.ui.theme` and `appState.ui.themePalette`, but persisted separately under `yufa_finance_ui_preferences_v1` in device-local storage. They are deliberately excluded from the cloud financial-state fingerprint and are overlaid after cloud hydration.
- Settings exposes accessible selectors and a live preview. Theme-only changes update the open settings controls without rebuilding the settings page or collapsing its accordion.
- Financial semantic colors (income/expense/warning/status) remain separate from the user-selectable accent palette.
- The existing quick-toggle remains available and switches between the currently resolved light/dark modes.

## Safety and release boundaries

- No Supabase migration, production data mutation, account reset, or financial-ledger rewrite is included.
- AI provider secrets remain server-side Worker secrets; none are added to browser code or repository source.
- The service-worker shell cache is incremented to invalidate stale cached UI assets.
- CI, browser smoke, staging deployment, cross-device testing, PR review, merge, and production-domain verification are release gates. This document does not claim those gates passed until their run results are recorded.
- Production Pages domain remains `https://yufa-finance-access.pages.dev/`; staging remains isolated from production.
