# Stage 1F-C8 — Async Boot Boundary Verification

Date: 2026-11-29  
Status: **BOOT/HYDRATION CONTRACT TESTED; NOT INTEGRATED INTO PRODUCTION ENTRYPOINT**

## Scope

This increment adds focused regression coverage for the isolated async boot coordinator and hydration gate. It does not switch the production app away from LocalStorage, load the IndexedDB runtime from `index.html`, or alter user data.

## Verified contracts

1. IndexedDB is preferred when open/read succeeds and the state snapshot plus reports validate.
2. Concurrent startup calls share one boot operation and one set of repository reads.
3. An IndexedDB open failure falls back only to a validated legacy snapshot and report archive.
4. If both stores fail validation, boot rejects with `NO_VALID_STORAGE`; a later call can retry.
5. The boot coordinator has no delete/reset operation and does not mutate either storage source.
6. The hydration gate remains in `loading` while the host's snapshot application is pending; it becomes `ready` only after that promise resolves.
7. Concurrent hydration callers are coalesced; a ready gate does not apply the snapshot twice.
8. Boot failures are surfaced and a later retry can succeed.

## Test result

`node --test tests/stage1f-c8-async-boot.test.cjs`

**8/8 tests passed.**

## Explicit limitations

- The production HTML entrypoints still use synchronous LocalStorage state APIs.
- The hydration gate is not wired to application startup or route rendering.
- Domain mutation coverage, async state API conversion, report atomicity, browser quota/interruption/multi-tab testing, and production cutover remain outstanding.
- This test suite is a contract test with in-memory fakes, not proof of IndexedDB behavior in a real browser.

## Safety decision

Do not enable IndexedDB as the production source of truth until all synchronous state callers and mutation publishers have been converted to awaited durable commits and the required browser-level recovery tests pass. Keep LocalStorage data and verified backups intact until post-migration read-back is proven.
