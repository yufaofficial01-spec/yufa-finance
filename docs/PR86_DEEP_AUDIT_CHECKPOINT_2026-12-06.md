# PR #86 — Deep Audit Checkpoint
Tanggal: 6 Desember 2026

## Identitas dan batas kerja

- Repository: `yufaofficial01-spec/yufa-finance`
- PR: #86
- Branch: `feat/transaction-management-investment-ai`
- Base: `main`
- Status saat checkpoint dibuat: OPEN · DRAFT · NOT MERGED
- HEAD sebelum commit dokumentasi: `67f6acad379bce30985e26eaa6b52ba2faed6772`
- Semua perubahan dalam checkpoint ini hanya berada di branch PR. Tidak ada merge ke `main`, deployment produksi, perubahan database, atau operasi pada data produksi.

## Perubahan pada sesi audit ini

| Commit | Pesan | Perubahan | Verifikasi |
|---|---|---|---|
| `9456a6a94b6a6cb44988bf7b46da1f6476d329f5` | `test: return to transactions before resetting smoke filters` | Browser smoke kembali ke halaman Transaksi sebelum menggunakan filter transaksi setelah pemeriksaan Dompet. | Automated tests dan browser smoke PASS pada run `47650205799`; CodeQL PASS pada `47650205795`. |
| `17648e89a2454fa304d62d317fd65a189aa52c66` | `test: cover transfer edit delete balance replay` | Menambah E2E create/edit/delete transfer, biaya admin, anti-duplikasi, dan replay saldo kedua dompet. | Browser smoke PASS pada run `47650709043`; log menyatakan `PASS transfer E2E`. CodeQL PASS pada `47650709060`. |
| `6372437c215a40f7d4bab25d89f6c7f7d6ac7481` | `test: cover transaction type and wallet changes` | Menambah E2E perubahan Expense menjadi Income bersamaan dengan perpindahan dompet, edit tanpa duplikasi, dan delete replay. | Browser smoke pertama gagal karena assertion test mengharapkan `E2E Bank`, sementara helper normalisasi mengubah teks menjadi `E2EBank`. Log menunjukkan UI sudah menampilkan nominal, tipe, dan dompet yang benar. Ini kegagalan assertion test, bukan bug aplikasi yang terkonfirmasi. |
| `2f72bbc0d9eb458a5c5b7522a1b0ae453f325bbf` | `test: align normalized wallet text assertion` | Mengoreksi assertion agar sesuai dengan hasil `normalizeVisibleText()`; tidak mengubah kode aplikasi. | Job test PASS; CodeQL PASS. Browser smoke pada commit ini belum dijadikan bukti final karena run berikutnya dipicu setelahnya. |
| `ce4aa6a90b102475c75f9bf0b49e4dd3958a68c8` | `ci: upgrade CodeQL action to v4` | Mengganti `github/codeql-action/init` dan `analyze` dari v3 ke v4. | Automated tests, browser smoke, required-status, dan CodeQL PASS. Deployment produksi SKIPPED. Log browser membuktikan transfer E2E dan perubahan jenis/dompet PASS. SARIF berhasil diunggah. |
| `59339476181d693a18c06d560554d8e1beab1036` | `ci: upgrade checkout and setup-node actions` | Memutakhirkan semua referensi `actions/checkout@v4` dan `actions/setup-node@v4` di workflow test menjadi v7. | Job test pada run `47652165531` PASS: 212 test Node PASS, 0 FAIL; Deno timezone test/type-check dan Wrangler dry-run build PASS. |
| `67f6acad379bce30985e26eaa6b52ba2faed6772` | `ci: use current checkout action in security workflow` | Memutakhirkan `actions/checkout@v4` ke v7 di workflow keamanan. CodeQL tetap v4. | CodeQL run `47652165547` PASS dan SARIF upload complete. Browser smoke run `47652165531` masih IN PROGRESS saat checkpoint dibuat. |

## Bukti audit fungsional

### Transaction Management

- Browser smoke memeriksa create/edit/delete transaksi biasa dan konfirmasi penghapusan.
- Filter dompet, tipe, pencarian, dan rentang tanggal inklusif diuji bersama.
- E2E perubahan jenis transaksi dan perpindahan dompet sudah PASS pada run `47651820183`.
- Log memeriksa bahwa edit mempertahankan satu baris dan saldo dompet lama/baru direplay tepat satu kali.
- Unit test riwayat/filter dan validasi dompet investasi termasuk dalam test suite 212/212 yang lulus pada run `47652165531`.

### Transfer antar-dompet

- Transfer murni memindahkan kas tanpa mengubah total net worth.
- Biaya transfer mengurangi dompet sumber; penerima mendapat nominal pokok saja.
- E2E membuat transfer, mengedit nominal/biaya, memastikan tidak ada transaksi ganda, lalu menghapus dan memulihkan saldo dua dompet.
- Browser log run `47650709043` menyatakan `PASS transfer E2E: create, edit without duplicates, fee treatment, and delete balance replay`.

### Future-dated transactions

- `tests/future-dated-transactions.test.cjs` menguji saldo/summary as-of, anggaran, laporan periode terbuka, grafik bulanan, dan status transaksi yang dikecualikan.
- Hasil unit test termasuk dalam test suite PASS.
- Pengujian kalender/perangkat nyata untuk berbagai zona waktu belum dinyatakan lengkap.

### Investment Transaction Ledger

- Browser E2E telah menguji dua pembelian, penjualan parsial, weighted-average cost, realized P/L, cash settlement, dan valuasi basis biaya satu kali.
- E2E edit tanggal pembelian, delete penjualan dan pembelian, lalu date replay untuk gram tersisa, basis biaya, P/L, dan saldo kas.
- Log terbaru pada run `47651820183` memuat PASS untuk skenario tersebut.

### Smart Finance Assistant

- Draft parsing tidak disimpan langsung; penyimpanan melalui validasi dan konfirmasi pengguna.
- Unit test memeriksa parser lokal, ambiguitas, identitas sesi, pergantian akun saat request berlangsung, serta local fallback.
- Isolasi akun dan perilaku fallback diuji; tidak ada bug aplikasi baru yang terbukti dalam inspeksi sesi ini.
- Nama fitur tetap Smart Finance Assistant.

### Offline dan Cloud Sync

- Kontrak branch saat ini adalah cloud-only device model: Supabase menjadi sumber persisten; ketika offline aplikasi bersifat read-only/terkunci dan penulisan offline ditolak.
- Snapshot localStorage lama tidak otomatis diunggah atau dihapus.
- Unit tests memeriksa perlindungan offline, validasi akun, dan pencegahan overwrite/duplikasi.
- Uji dua perangkat fisik dengan akun nyata, pergantian perangkat, dan recovery online/offline belum dilakukan pada sesi ini.

## Security dan CodeQL

- Browser smoke pada run `47651820183` memuat `PASS DOMPurify: malicious HTML is sanitized before DOM insertion`.
- Pemeriksaan statis pada sejumlah sink HTML memeriksa escaping data pengguna pada toast, Smart Finance Assistant, laporan, hasil test, dan financial charts. Tidak dilakukan refactor massal.
- CodeQL v4 berhasil menjalankan JavaScript/TypeScript dan Java/Kotlin, menggabungkan SARIF, mengunggah hasil, dan menyatakan upload complete pada run `47652165547`.
- **Status lima alert HIGH individual belum dapat diverifikasi dari integrasi GitHub yang tersedia dalam sesi ini.** PASS workflow CodeQL tidak membuktikan alert individual telah ditutup. Daftar alert dan lokasi detail perlu diperiksa melalui halaman Code Scanning/API dengan akses yang sesuai.
- Java analysis menghasilkan diagnostic quality: 63% calls dengan call target (ambang 85%) dan 89% expressions dengan known type. Log menyatakan tidak ada build tool Java yang dapat digunakan; satu-satunya file Java yang terdeteksi adalah `android-wrapper/MainActivity.java`, tanpa konfigurasi Gradle/Maven. Karena itu hasil Java analysis memiliki keterbatasan dan potensi false-positive/missed-result. Tidak dibuat build system baru hanya untuk menghilangkan diagnostic.

## Status CI pada saat checkpoint

- Run automated tests `47652165531`: job `test` PASS; job `browser-smoke` IN PROGRESS.
- Run security analysis `47652165547`: job `codeql` PASS; SARIF upload complete.
- Pada run sebelumnya `47651820183`: job test, browser-smoke, publish-required-status, dan CodeQL PASS; deployment produksi SKIPPED.
- PR masih OPEN · DRAFT · NOT MERGED. Jangan merge atau deploy tanpa instruksi eksplisit.

## Temuan terbuka / belum diverifikasi

1. Status individual lima alert CodeQL HIGH dan lokasi source-to-sink: BLOCKED oleh keterbatasan akses daftar alert dalam integrasi sesi ini.
2. Java CodeQL quality rendah: perlu keputusan teknis apakah menyediakan build context Gradle/Maven yang benar atau menerima keterbatasan build-mode none. Jangan menghapus Java analysis untuk menyembunyikan diagnostic.
3. Uji perangkat nyata Android/iOS dan sinkronisasi cloud lintas perangkat: NOT RUN.
4. Kelengkapan semua kasus input invalid, nominal batas, kategori, tanggal masa depan lintas halaman, dan semua laporan perlu dilanjutkan secara terstruktur; jangan menyamakan PASS unit suite dengan seluruh kasus UI sudah teruji.

## Langkah audit berikutnya

1. Tunggu dan periksa kesimpulan browser smoke untuk run `47652165531`; cek log E2E lengkap.
2. Dapatkan daftar Code Scanning alert individual (termasuk rule, file, line, state, dan source/sink) dan selesaikan alert HIGH yang masih terbuka satu per satu dengan regression test.
3. Lanjutkan audit validasi nominal/kategori, future-dated transaction lintas kalender/laporan, dan validasi sinkronisasi multi-perangkat pada akun uji yang tidak berisi data produksi.
4. Pertahankan branch ini sebagai draft; tidak ada merge, main edit, atau deployment produksi.


---

## Addendum — Production PWA packaging and release verification (6 Dec 2026)

### New source changes after the earlier checkpoint

| Commit | Summary |
|---|---|
| `12d9b966c83157d178e229a37db79def1b5e83cf` | Added shared DOMPurify sanitization for dynamic rendering paths. |
| `6137189831d910d6879e50bc8d061d3f82b8f42a` | Added security regression tests for dynamic HTML rendering. |
| `5f67a1bd1382b9eaedd184612bdea214b2f76522` | Corrected sanitization test expectations. |
| `169e221a63ca2287eda6f69d1acb339d85692478` | Preserved CodeQL SARIF evidence as a workflow artifact. |
| `c40dc7591be58f5d2d4f288dbbaf25f7f77e23db` | Hardened Worker HTML entity decoding and parser checks. |
| `07c31b391196de0a1ebaa6a124a694c827aef818` | Fixed Node test scanner handling for inline script parsing. |
| `13e7d1b13dbf707ff2a8eea65eee61a7e77e1fa7` | Upgraded test workflow artifact upload to v7.0.2. |
| `430918cbcd76539d0e2d78632982bb599bb56877` | Upgraded `actions/github-script` to v9. |
| `0adc418cc2170c05c7de893b806cdcc2887b0bea` | Fixed production Pages bundling and service-worker precache for DOMPurify; cache v57 → v58. |
| `cc58c9ed811d0b8377c55cc8e8c5bf65c2cbfbed` | Added regression guards for DOMPurify production/offline packaging. |
| `a25a4c041df099535de7e9a7fb489a0258aa2aa9` | Updated seven legacy PWA tests from cache v57 to v58; no tests removed. |

### Production packaging defect found and fixed

**Root cause:** `index.html` loaded `./vendor/purify.min.js`, but `scripts/build-pages.sh` did not copy this file into `dist/vendor`, and `service-worker.js` did not include it in `APP_SHELL`. Source-tree/browser smoke tests could pass while a deployed Pages bundle omitted the sanitizer and a newly installed offline PWA did not precache it.

**Fix in commit `0adc418c...`:**
- Copy `vendor/purify.min.js` to `dist/vendor/purify.min.js`.
- Fail the Pages build if the output file is absent.
- Precache `./vendor/purify.min.js` in the service-worker app shell.
- Increment service-worker cache from `yufa-finance-shell-v57` to `yufa-finance-shell-v58`.

**Regression coverage:** `tests/pwa-package.test.cjs` and `tests/dom-xss-sanitization.test.cjs` now assert the HTML import, production copy, output file, and offline precache.

The first CI attempt after this change ran 216 tests with 209 passing and 7 failing because seven older test suites still asserted v57. Their cache-version expectations were updated in `a25a4c04...`; no failing test was deleted or bypassed.

### Latest verified CI — HEAD a25a4c04

Workflow runs:
- Automated tests: [47659899084](https://github.com/yufaofficial01-spec/yufa-finance/actions/runs/47659899084)
- Security analysis: [47659898990](https://github.com/yufaofficial01-spec/yufa-finance/actions/runs/47659898990)

Results:
- Node test suite: 216 tests, 216 PASS, 0 FAIL.
- Deno agenda timezone tests: PASS.
- Deno Edge Function type-check: PASS.
- Pages/Worker build and Wrangler dry-run: PASS. This includes the production output check that `dist/vendor/purify.min.js` exists.
- Browser smoke: PASS.
- Required commit status `test`: PASS.
- CodeQL: PASS; SARIF uploaded.
- Production deploy job on the PR workflow: SKIPPED as intended. PRs do not deploy production.

Browser log explicitly records:
- DOMPurify sanitization PASS.
- Dashboard, Transactions, Menu, Calendar, Reports, Settings routes PASS.
- Investment purchase/sale, weighted-average cost, realized P/L, cash settlement and one-time portfolio basis PASS.
- Investment edit/delete/date replay PASS.
- Transaction create/edit/delete and confirmation PASS.
- Transfer create/edit/delete, no duplicates and fee treatment PASS.
- Expense → Income and wallet-switch edit/delete replay PASS.
- Backend routes fenced; no backend write attempted.
- No JavaScript page or console errors.

### Final CodeQL SARIF evidence

Artifact: `codeql-sarif-results-47659898990` (artifact ID `15992107600`).

- JavaScript/TypeScript SARIF: 0 findings; 103 source artifacts extracted; execution successful.
- The CodeQL query pack contained enabled XSS rules, including `js/xss-through-dom` (security severity 7.8), `js/xss`, `js/stored-xss`, and HTML-construction rules. These were not disabled.
- JavaScript scan produced no results. This means the five previously reported DOM HTML HIGH paths did not reproduce in the latest completed analysis.
- Java/Kotlin SARIF: 0 results, but analysis quality is still limited: 63% calls with identified call targets (threshold 85%), 89% expressions with known types (threshold 85%), and extraction errors in the optional Android wrapper because the repository has no Gradle/Maven build context. This remains a residual analysis limitation, not proof that Java is risk-free.
- The GitHub connector does not expose individual Code Scanning alert state in this session. The SARIF evidence establishes zero current findings in the uploaded analysis; individual historical alert closure state was not independently queried.

### Release gate and current PR status

At the time of this addendum:
- PR #86 remained OPEN · DRAFT · NOT MERGED.
- Branch was 156 commits ahead of main and 0 behind at the previous comparison; compare again before release.
- Main protection ruleset `YUFA Finance — Protect Production Main` is active:
  - PR required.
  - Required status context: `test`, strict.
  - Review threads must be resolved.
  - Linear history required.
  - Approval count required: 0.
  - Allowed merge methods include squash/rebase; use a linear method.
- No review submissions or unresolved review threads were present at the prior check.
- User has now requested the PR work be completed and deployed. Deployment still must happen by marking the PR ready, satisfying checks, merging through the protected PR path, and confirming the main-branch Worker/Pages release and live smoke verification.
- The PR workflow deliberately skips production deployment. The actual Worker deployment runs on main and checks `CLOUDFLARE_API_TOKEN` and `YUFA_VAPID_PUBLIC_KEY` before any deployment. It does not run Supabase migrations, alter database schema, or mutate financial data.
- Pages production verification targets `https://yufa-finance-access.pages.dev`, checks exact deployed commit, public VAPID configuration, Worker health, static assets, Supabase proxy, agenda dispatcher authentication, and gold/silver market endpoint.

### Remaining risks and release constraints

1. Java CodeQL analysis quality remains below target due to missing Android build context. Retain this limitation in the release notes and do not suppress the Java language scan.
2. Five historical DOM-related HIGH alerts do not reproduce in latest JavaScript SARIF, but the connector cannot read individual alert state. Re-check the Security → Code scanning dashboard after merge.
3. Real-device Android/iOS and cross-device account sync tests are not performed by CI/browser smoke. They remain post-deployment/manual acceptance checks using test accounts, never production data.
4. Confirm the Pages commit and Worker deploy jobs on main after merge; a green PR pipeline is not itself proof of production deployment.
