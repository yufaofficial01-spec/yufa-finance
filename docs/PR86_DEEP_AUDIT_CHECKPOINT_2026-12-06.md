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
