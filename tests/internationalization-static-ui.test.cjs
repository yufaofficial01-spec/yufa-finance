'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','internationalization.js'),'utf8');

function loadForLanguage(language) {
  const window={navigator:{language},Intl,Date,Map,WeakMap,Set,Object,String,Array,Math,RegExp};
  const context={window};
  vm.runInNewContext(source,context);
  return window.YufaInternationalization;
}

test('central static UI translations cover navigation and common finance controls in English',()=>{
  const i18n=loadForLanguage('en-US');
  assert.equal(i18n.getLanguage(),'en');
  assert.equal(i18n.translateUiText('Beranda'),'Home');
  assert.equal(i18n.translateUiText('Transaksi'),'Transactions');
  assert.equal(i18n.translateUiText('Dompet'),'Wallets');
  assert.equal(i18n.translateUiText('Tambah Transaksi'),'Add Transaction');
  assert.equal(i18n.translateUiText('Kata sandi'),'Password');
});

test('central static UI translations cover navigation and common finance controls in Arabic',()=>{
  const i18n=loadForLanguage('ar');
  assert.equal(i18n.getLanguage(),'ar');
  assert.equal(i18n.translateUiText('Beranda'),'الرئيسية');
  assert.equal(i18n.translateUiText('Transaksi'),'المعاملات');
  assert.equal(i18n.translateUiText('Dompet'),'المحافظ');
  assert.equal(i18n.translateUiText('Tambah Transaksi'),'إضافة معاملة');
  assert.equal(i18n.translateUiText('Kata sandi'),'كلمة المرور');
});

test('expanded finance modules, onboarding, report and empty-state labels have English and Arabic translations',()=>{
  const id=loadForLanguage('id-ID');
  const en=loadForLanguage('en-US');
  const ar=loadForLanguage('ar');
  const labels=[
    'Kembali ke Menu','Jenis kelamin','Total pemasukan','Total pengeluaran','Nama dompet',
    'Jenis transaksi','Pilih dompet tujuan','Surplus / defisit','Terlambat','Nama impian',
    'Perbandingan Periode Sebelumnya','Cetak / Simpan PDF','Mata uang pelaporan:',
    'Tambah Progres','Masuk untuk melanjutkan ke ruang keuanganmu.','Kenali profil Anda',
    'Belum ada agenda pada tanggal ini.','Belum ada laporan yang tersimpan.',
    'Kelola pemasukan, pengeluaran, dan transfer antar-dompet.','Kesehatan Keuangan'
  ];
  for(const label of labels){
    assert.equal(id.translateUiText(label),label);
    assert.notEqual(en.translateUiText(label),label,'English translation missing: '+label);
    assert.notEqual(ar.translateUiText(label),label,'Arabic translation missing: '+label);
  }
});

test('profile, report, backup, wallet, bill and calendar UI labels are localized',()=>{
  const en=loadForLanguage('en-US');
  const ar=loadForLanguage('ar');
  const labels=[
    'Edit Profil','Laporan Keuangan','Laporan mingguan, bulanan, tahunan, dan ekspor.',
    'Konfirmasi Bayar','Konfirmasi Restore — Ganti Data Aktif','Foto struk','Hapus foto',
    'Saldo Dompet','Saldo per mata uang:','Ringkasan Keuangan','Riwayat Semua Transaksi',
    'Belum ada laporan yang tersimpan.','Belum ada pembayaran untuk tagihan ini.',
    'Pengaturan tagihan','Pilih file backup HTML / JSON','Pratinjau Laporan',
    'Privasi dan data','Rencana setoran bulanan','Rentang tanggal tidak valid. Tanggal awal harus sama dengan atau sebelum tanggal akhir.',
    'Saldo aktual dihitung oleh Financial Engine dari saldo dasar dan transaksi valid.',
    'Saldo ditampilkan menurut mata uang asal tiap dompet.',
    'Tagihan aktif dan pembayaran mendatang','Tambah atau perbarui anggaran',
    'Transfer data ke iPhone / perangkat lain (JSON)','Utang Piutang'
  ];
  for(const label of labels){
    assert.notEqual(en.translateUiText(label),label,'English translation missing: '+label);
    assert.notEqual(ar.translateUiText(label),label,'Arabic translation missing: '+label);
  }
});

test('unmapped user-generated text is preserved and unsupported languages fall back to Indonesian',()=>{
  const i18n=loadForLanguage('fr-FR');
  assert.equal(i18n.getLanguage(),'id');
  const userText='Catatan khusus milik pengguna 17';
  assert.equal(i18n.translateUiText(userText),userText);
  assert.equal(i18n.translateUiText('Beranda'),'Beranda');
});

test('static localization uses mutation observers and applies translations to dynamic UI',()=>{
  assert.ok(source.includes('new MutationObserver(function ()'));
  assert.ok(source.includes('applyStaticDomTranslations(root.document.body)'));
  assert.ok(source.includes('attributeFilter:[\'placeholder\',\'title\',\'aria-label\']'));
  assert.ok(source.includes('html.dir = direction'));
});

test('financial status, error, backup, reminder and AI messages have English and Arabic translations',()=>{
  const id=loadForLanguage('id-ID');
  const en=loadForLanguage('en-US');
  const ar=loadForLanguage('ar');
  const labels=[
    'Koneksi cloud belum terverifikasi. Data keuangan hanya dapat dilihat sampai cloud tersambung.',
    'Masuk dan hubungkan akun sebelum mengubah data keuangan.',
    'Perubahan data tidak valid dan dibatalkan.',
    'Profil dan pengaturan awal berhasil disimpan serta dikonfirmasi oleh cloud.',
    'Nominal berhasil diverifikasi sesuai mata uang yang dipilih.',
    'Format input tidak valid. Periksa kembali angka Anda.',
    'Draft berhasil dianalisis. Konfirmasi dan periksa sebelum menyimpan.',
    'Sesi akun belum dapat diverifikasi. Draft tidak disimpan.',
    'Backup cloud terverifikasi siap diunduh.',
    'Import gagal validasi. Data aktif tidak berubah.',
    'Pembayaran tagihan berhasil dicatat.',
    'Tagihan dihapus. Transaksi historis tetap dipertahankan.'
  ];
  for(const label of labels){
    assert.equal(id.translateUiText(label),label);
    assert.notEqual(en.translateUiText(label),label,'English translation missing: '+label);
    assert.notEqual(ar.translateUiText(label),label,'Arabic translation missing: '+label);
  }
});

test('dynamic finance and export notifications translate fixed labels without altering user-provided details',()=>{
  const app=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  const id=loadForLanguage('id-ID');
  const en=loadForLanguage('en-US');
  const ar=loadForLanguage('ar');
  for(const key of ['investmentWalletRequired','recorded','modified','received','fee','noteLabel','withoutNote','dateLabel','sourceLabel','fromLabel','toLabel','transactionDeleted','balanceUpdated','pdfCreationFailed','restoreFailed']){
    assert.notEqual(id.t(key),key,'Indonesian message missing: '+key);
    if(key === 'recorded') assert.equal(en.t(key),'recorded');
    else assert.notEqual(en.t(key),key,'English message missing: '+key);
    assert.notEqual(ar.t(key),key,'Arabic message missing: '+key);
  }
  assert.match(app,/window\.YufaInternationalization\?\.t\?\.\('investmentWalletRequired', \{ currency:investmentCurrency \}\)/);
  assert.match(app,/showToast\(t\(activityTypeKey\) \+ ' ' \+ t\(tx \? 'modified' : 'recorded'\)/);
  assert.match(app,/t\('transactionDeleted'\).*t\('balanceUpdated'\)/);
  assert.match(app,/window\.YufaInternationalization\?\.t\?\.\('pdfCreationFailed', \{ detail \}\)/);
  assert.match(app,/window\.YufaInternationalization\?\.t\?\.\('restoreFailed',\{detail\}\)/);
});

test('authentication, account approval and cloud recovery messages have English and Arabic translations',()=>{
  const id=loadForLanguage('id-ID');
  const en=loadForLanguage('en-US');
  const ar=loadForLanguage('ar');
  const labels=[
    'Akun YUFA Finance',
    'Masuk untuk mengakses akun dan sinkronisasi pribadi.',
    'Masuk menggunakan email dan kata sandi akun YUFA Finance.',
    'Pendaftaran terbuka untuk siapa pun. Masukkan nama, email aktif, dan kata sandi; verifikasi email diperlukan sebelum mengajukan persetujuan akun.',
    'Gunakan email aktif. Verifikasi email hanya diperlukan satu kali saat membuat akun baru.',
    'Kata sandi minimal 8 karakter. Tidak ada persyaratan tambahan untuk huruf besar, huruf kecil, angka, atau simbol.',
    'Simpan kata sandi baru',
    'Sudah punya akun? Masuk',
    'Kami akan meminta Supabase mengirim tautan pemulihan ke email.',
    'Lengkapi nama, email, dan kata sandi yang diperlukan.',
    'Kata sandi baru minimal 8 karakter.',
    'Konfirmasi kata sandi belum cocok.',
    'Akun baru berhasil dibuat dan sesi tersedia.',
    'Pendaftaran pertama diterima. Verifikasi email satu kali diperlukan sebelum login. Jika email tidak masuk, periksa folder spam atau pengaturan SMTP.',
    'Jika alamat tersebut terdaftar, instruksi pemulihan akan dikirim melalui email.',
    'Email atau kata sandi tidak cocok. Jika email sudah terdaftar, tetap gunakan menu Masuk, bukan Buat akun.',
    'Tautan pemulihan diterima. Atur kata sandi baru untuk melanjutkan.',
    'Kamu sudah keluar dari akun.',
    'Periksa status persetujuan',
    'Menunggu verifikasi email',
    'Menunggu persetujuan pengembang',
    'Status belum dapat diverifikasi',
    'Akses perangkat ini telah dicabut. Masuk kembali menggunakan email dan kata sandi untuk mendaftarkan sesi baru.',
    'Login berhasil, tetapi sesi perangkat belum dapat diverifikasi. Aplikasi tetap terkunci.',
    'Login berhasil. Seluruh data terbaru telah dimuat dari cloud dan sinkronisasi antarperangkat aktif.',
    'Pemulihan belum selesai. Periksa koneksi lalu tekan Masuk untuk mencoba kembali.',
    'Perangkat yang login',
    'Daftar browser dan perangkat yang pernah digunakan untuk masuk ke akun terverifikasi ini.',
    'Belum ada riwayat perangkat. Perangkat ini akan tercatat setelah login terverifikasi.',
    'Notifikasi Agenda',
    'Aktifkan notifikasi pada perangkat ini agar pengingat agenda tetap diterima ketika YUFA Finance ditutup.'
  ];
  for(const label of labels){
    assert.equal(id.translateUiText(label),label);
    assert.notEqual(en.translateUiText(label),label,'English authentication translation missing: '+label);
    assert.notEqual(ar.translateUiText(label),label,'Arabic authentication translation missing: '+label);
  }
  assert.equal(en.translateUiText('Login gagal: AUTH_TEMPORARY_FAILURE'),'Sign-in failed: AUTH_TEMPORARY_FAILURE');
  assert.equal(ar.translateUiText('Login gagal: AUTH_TEMPORARY_FAILURE'),'تعذّر تسجيل الدخول: AUTH_TEMPORARY_FAILURE');
});

test('calendar reminder messages are available in all official application languages',()=>{
  const id=loadForLanguage('id-ID');
  const en=loadForLanguage('en-US');
  const ar=loadForLanguage('ar');
  const keys=['agendaAdded','agendaUpdated','agendaDeleted','atTime','defaultAgenda'];
  for(const key of keys){
    assert.notEqual(id.t(key),key,'Indonesian calendar message missing: '+key);
    assert.notEqual(en.t(key),key,'English calendar message missing: '+key);
    assert.notEqual(ar.t(key),key,'Arabic calendar message missing: '+key);
  }
});

test('account lifecycle, cloud sync, device management and push statuses are localized',()=>{
  const id=loadForLanguage('id-ID');
  const en=loadForLanguage('en-US');
  const ar=loadForLanguage('ar');
  const labels=[
  "Sesi akun tidak lagi valid. Masuk dengan email dan kata sandi untuk melanjutkan.",
  "Tautan pemulihan terverifikasi. Buat kata sandi baru untuk akun ini.",
  "Memverifikasi sesi akun dan memulihkan data cloud…",
  "Akun masih terhubung. Tekan Masuk untuk mengulang verifikasi sesi dan pemulihan data cloud.",
  "Memproses permintaan sinkronisasi…",
  "Proses sinkronisasi perlu diperiksa kembali.",
  "Koneksi ke cloud gagal diverifikasi melalui request jaringan. Fitur perubahan dikunci sampai koneksi pulih.",
  "Koneksi realtime sedang dipulihkan. Sinkronisasi tetap berjalan melalui pemeriksaan berkala.",
  "Realtime belum tersambung. Sinkronisasi otomatis tetap berjalan melalui pemeriksaan berkala.",
  "Menghubungkan data akun langsung ke cloud…",
  "Memverifikasi koneksi cloud…",
  "Data lokal dipertahankan. Perubahan gabungan menunggu konfirmasi penyimpanan cloud.",
  "Terhubung ke cloud. Perubahan yang dikonfirmasi disinkronkan ke akun ini.",
  "Cloud belum dapat dijangkau. Perubahan lokal tetap dipertahankan dan menunggu sinkronisasi ulang saat koneksi pulih.",
  "Data akun dikelola langsung oleh cloud. Status koneksi mengikuti request cloud yang berhasil diverifikasi.",
  "Buat kata sandi baru untuk menyelesaikan pemulihan akun.",
  "Memeriksa persetujuan akun sebelum membuka YUFA Finance.",
  "Akun cloud baru berhasil diinisialisasi. Data awal kosong telah disimpan dan dikonfirmasi di cloud.",
  "Login berhasil, tetapi pemulihan data cloud gagal. Aplikasi tetap terkunci sampai verifikasi selesai.",
  "Sesi akun belum dapat diperiksa. Aplikasi tetap terkunci.",
  "Browser atau perangkat ini belum mendukung Web Push.",
  "Buka menu Bagikan Safari, pilih Tambahkan ke Layar Utama, lalu buka YUFA Finance dari ikon Home Screen.",
  "Konfigurasi push server belum selesai. Tombol akan aktif setelah konfigurasi administrator.",
  "Memeriksa dukungan dan izin notifikasi…",
  "Menunggu keputusan izin browser (maksimal 30 detik)…",
  "Memastikan layanan latar belakang siap…",
  "Memverifikasi perangkat dan sesi akun…",
  "Memeriksa langganan Push perangkat…",
  "Memastikan langganan Push masih aktif di server…",
  "Langganan lama sudah tidak aktif. Memperbarui langganan perangkat…",
  "Mendaftarkan perangkat ke layanan Push…",
  "Menyimpan langganan secara aman ke akun…",
  "Notifikasi agenda dan aktivitas antarperangkat aktif pada perangkat ini.",
  "Perbarui langganan notifikasi agenda & aktivitas",
  "Perangkat tidak diketahui",
  "PERANGKAT INI",
  "PERANGKAT",
  "Pertama login:",
  "Terakhir aktif:",
  "Status: logout/akses dicabut · login ulang diperlukan",
  "Status: aktif",
  "Keluar dari perangkat ini",
  "Keluarkan perangkat ini",
  "Pencabutan perangkat gagal. Coba kembali setelah koneksi stabil.",
  "Hapus dari daftar",
  "Perangkat belum dapat dihapus dari daftar. Pastikan aksesnya sudah dicabut.",
  "Riwayat perangkat belum dapat dimuat. Periksa koneksi dan konfigurasi tabel perangkat.",
  "Daftar perangkat tersedia setelah akun terverifikasi dan login.",
  "Memuat daftar perangkat…",
  "Perbarui",
  "iPhone/iPad: tambahkan YUFA Finance ke Layar Utama, buka dari ikon Home Screen, lalu izinkan notifikasi. Web Push memerlukan iOS/iPadOS 16.4 atau lebih baru.",
  "Aktifkan notifikasi agenda & aktivitas antarperangkat",
  "Memuat YUFA Admin Center… Memverifikasi akun pemilik dan sesi perangkat.",
  "Layanan Admin Center belum siap. Coba muat ulang halaman atau periksa koneksi.",
  "Tampilkan kata sandi",
  "Sembunyikan kata sandi",
  "Lihat",
  "Sembunyikan",
  "Ajukan persetujuan melalui WhatsApp",
  "Hubungi pengembang",
  "Pendaftaran sesi perangkat gagal",
  "Pemeriksaan gagal"
];
  for(const label of labels){
    assert.equal(id.translateUiText(label),label);
    assert.notEqual(en.translateUiText(label),label,'English account/device translation missing: '+label);
    assert.notEqual(ar.translateUiText(label),label,'Arabic account/device translation missing: '+label);
  }
  const dynamic=[
    ['Pemulihan belum berhasil pada tahap auth/session [FX_RATE_PROOF_INVALID]. Detail','Recovery could not be completed during auth/session [FX_RATE_PROOF_INVALID]. Detail','تعذّرت الاستعادة أثناء مرحلة المصادقة/الجلسة [FX_RATE_PROOF_INVALID]. Detail'],
    ['Sinkronisasi gagal [CLOUD_READ_FAILED] network','Synchronization failed [CLOUD_READ_FAILED] network','فشلت المزامنة [CLOUD_READ_FAILED] network'],
    ['Pemeriksaan snapshot cloud gagal [REVISION_CONFLICT]','Cloud snapshot check failed [REVISION_CONFLICT]','فشل التحقق من لقطة السحابة [REVISION_CONFLICT]'],
    ['Login gagal: AUTH_TEMPORARY_FAILURE','Sign-in failed: AUTH_TEMPORARY_FAILURE','تعذّر تسجيل الدخول: AUTH_TEMPORARY_FAILURE']
  ];
  for(const [original,english,arabic] of dynamic){
    assert.equal(id.translateUiText(original),original);
    assert.equal(en.translateUiText(original),english);
    assert.equal(ar.translateUiText(original),arabic);
  }
});

test('remaining sign-in, recovery, and admin account messages are localized',()=>{
  const id=loadForLanguage('id-ID');
  const en=loadForLanguage('en-US');
  const ar=loadForLanguage('ar');
  const labels=[
  "Permintaan pengiriman ulang email verifikasi diterima. Periksa kotak masuk dan folder spam.",
  "Sesi akun perlu diverifikasi ulang. Silakan masuk menggunakan email dan kata sandi.",
  "Permintaan masuk berhasil. Membuka ruang keuangan…",
  "Login berhasil. Menyiapkan sesi perangkat dan memulihkan data cloud…",
  "Email ini sudah terdaftar. Tidak perlu membuat akun atau verifikasi ulang. Silakan masuk menggunakan kata sandi akun yang sudah ada.",
  "Kata sandi berhasil diperbarui. Akun siap digunakan.",
  "Akun ini belum menyelesaikan verifikasi email saat pendaftaran pertama. Akun yang sudah terverifikasi tidak perlu verifikasi lagi untuk login.",
  "Permintaan pengiriman ulang diterima. Periksa kotak masuk dan folder spam. Jika email tidak tiba, pengiriman SMTP Supabase perlu diperiksa.",
  "Login belum dapat menjangkau server autentikasi. Sistem sudah mencoba ulang tiga kali. Periksa jaringan perangkat dan coba kembali; akun dan data tidak diubah.",
  "Pendaftaran belum berhasil. Jika email sudah terdaftar, pilih “Sudah punya akun? Masuk”. Verifikasi hanya dilakukan satu kali saat pendaftaran pertama.",
  "Pengiriman tautan reset dibatasi sementara karena terlalu banyak permintaan. Tunggu beberapa menit, lalu coba kembali.",
  "Permintaan reset belum dapat terhubung ke layanan autentikasi. Periksa koneksi internet dan coba kembali.",
  "Kata sandi baru belum berhasil disimpan. Periksa koneksi lalu coba lagi.",
  "Belum berhasil keluar. Coba lagi.",
  "Masuk untuk mengakses akun YUFA Finance.",
  "Audit log tindakan admin",
  "Belum ada tindakan persetujuan yang tercatat.",
  "Data diperbarui:",
  "Coba muat Admin Center lagi",
  "Akses pengelola terverifikasi · pemantauan akun platform",
  "Kirim ulang email verifikasi",
  "Kirim ulang verifikasi pendaftaran",
  "Konfirmasi kata sandi baru",
  "Batalkan pemulihan",
  "Kembali ke masuk"
];
  for(const label of labels){
    assert.equal(id.translateUiText(label),label);
    assert.notEqual(en.translateUiText(label),label,'English sign-in/admin translation missing: '+label);
    assert.notEqual(ar.translateUiText(label),label,'Arabic sign-in/admin translation missing: '+label);
  }
});

test('known authentication fallback fragments are localized without rewriting dynamic provider details',()=>{
  const id=loadForLanguage('id-ID');
  const en=loadForLanguage('en-US');
  const ar=loadForLanguage('ar');
  const cases=[
    ['Email verifikasi belum dapat dikirim: kesalahan layanan email','Verification email could not be sent: email service error','تعذّر إرسال رسالة تأكيد البريد الإلكتروني: خطأ في خدمة البريد الإلكتروني'],
    ['Login gagal: periksa koneksi dan coba lagi.','Sign-in failed: check your connection and try again.','تعذّر تسجيل الدخول: تحقق من الاتصال وحاول مجدداً.'],
    ['Permintaan reset belum berhasil: coba lagi nanti.','Password reset request failed: try again later.','فشل طلب إعادة تعيين كلمة المرور: حاول مجدداً لاحقاً.'],
    ['Tindakan admin gagal: periksa izin server dan koneksi.','Admin action failed: check server permissions and the connection.','فشل إجراء المسؤول: تحقق من أذونات الخادم والاتصال.']
  ];
  for(const [original,english,arabic] of cases){
    assert.equal(id.translateUiText(original),original);
    assert.equal(en.translateUiText(original),english);
    assert.equal(ar.translateUiText(original),arabic);
  }
  const providerDetail='Login gagal: AUTH_TIMEOUT Supabase upstream unavailable';
  assert.equal(en.translateUiText(providerDetail),'Sign-in failed: AUTH_TIMEOUT Supabase upstream unavailable');
  assert.equal(ar.translateUiText(providerDetail),'تعذّر تسجيل الدخول: AUTH_TIMEOUT Supabase upstream unavailable');
});


test('Smart Finance Assistant greeting is translated in every supported app language', () => {
  const id = loadForLanguage('id-ID');
  const en = loadForLanguage('en-US');
  const ar = loadForLanguage('ar');
  assert.equal(id.t('sfaGreetingNamed', { name: 'YUFA' }), 'Halo, YUFA! Ada yang bisa saya bantu hari ini?');
  assert.equal(en.t('sfaGreetingNamed', { name: 'YUFA' }), 'Hello, YUFA! How can I help you today?');
  assert.equal(ar.t('sfaGreetingNamed', { name: 'YUFA' }), 'مرحباً، YUFA! كيف يمكنني مساعدتك اليوم؟');
  assert.equal(id.t('sfaGreetingFallback'), 'Halo! Ada yang ingin kamu bahas hari ini?');
  assert.equal(en.t('sfaGreetingFallback'), 'Hello! What would you like to discuss today?');
  assert.equal(ar.t('sfaGreetingFallback'), 'مرحباً! ما الذي تود مناقشته اليوم؟');
});

test('Arabic uses Arabic-Indic digits for system numbers, dates and times while English and Indonesian retain their locales',()=>{
  const id=loadForLanguage('id-ID');
  const en=loadForLanguage('en-US');
  const ar=loadForLanguage('ar');
  const arabicNumber=ar.formatNumber(1234567.89,{maximumFractionDigits:2});
  assert.match(arabicNumber,/[\u0660-\u0669]/);
  assert.doesNotMatch(arabicNumber,/[0-9]/);
  assert.match(en.formatNumber(1234567.89),/[0-9]/);
  assert.match(id.formatNumber(1234567.89),/[0-9]/);
  const arabicDate=ar.formatDateTime('2026-12-13T14:05:00.000Z',{timeZone:'UTC'});
  assert.match(arabicDate,/[\u0660-\u0669]/);
  assert.equal(ar.getLocale(),'ar-u-nu-arab');
});

test('core finance UI labels visible in transaction, wallet and international settings stay fully localized',()=>{
  const en=loadForLanguage('en-US');
  const ar=loadForLanguage('ar');
  const labels=[
    'Semua jenis','Riwayat transaksi','Transaksi hari ini','Jumlah transaksi',
    'Tanggal transaksi','Dompet tujuan','Pilih dompet tujuan','Semua kategori',
    'Semua dompet','Simpan Transaksi','Mata uang dasar akun','Mata uang laporan',
    'Mata uang tampilan kekayaan','Pilih secara manual','Cari kota, negara, atau zona waktu',
    'Zona waktu aktif','Waktu lokal saat ini','Pilih Foto (Galeri)','Ambil Foto (Kamera)',
    'Membaca struk…','Yang bisa dilakukan','Catat transaksi dari teks','“Cek kondisi keuanganku.”','“Catat makan siang Rp35.000 hari ini.”','“Tambah anggaran makan Rp800.000 bulan ini.”','“Tambah tagihan internet Rp250.000 setiap tanggal 10.”','“Buat impian laptop target Rp8.000.000.”'
  ];
  for(const label of labels){
    assert.notEqual(en.translateUiText(label),label,'English translation missing: '+label);
    assert.notEqual(ar.translateUiText(label),label,'Arabic translation missing: '+label);
  }
});

test('visible date and numeric formatters do not hardcode Indonesian locale in other language modes',()=>{
  const app=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  const auth=fs.readFileSync(path.join(__dirname,'..','cloud','auth-panel.js'),'utf8');
  assert.doesNotMatch(app,/toLocaleString\(['"]id-ID/);
  assert.doesNotMatch(app,/toLocaleTimeString\(['"]id-ID/);
  assert.doesNotMatch(auth,/toLocaleString\(['"]id-ID/);
  assert.match(app,/formatNumberLocalized/);
  assert.match(auth,/YufaInternationalization\?\.formatDateTime/);
});

test('dashboard financial recommendations are localized in all supported languages',()=>{
  const id=loadForLanguage('id-ID');
  const en=loadForLanguage('en-US');
  const ar=loadForLanguage('ar');
  const keys=['adviceTrackingHabit','adviceLoggedCount','advicePositiveCashflow','adviceExpenseOnly',
    'adviceCompleteRecords','adviceNoIndicators','adviceSavingsNegative','adviceSavingsLow',
    'adviceSavingsPositive','adviceBudgetExceeded','adviceBudgetNearLimit','adviceBudgetOnTrack',
    'adviceNoActiveBudget','adviceOverdueBills','adviceNoOverdueBills','adviceTopExpense',
    'adviceIncompleteHistory','adviceTransfers','adviceGoals','adviceWallets',
    'adviceIncomeTransactions','adviceEmergencyFund','adviceAnalysisScope'];
  for(const key of keys){
    assert.notEqual(en.t(key),key,'English recommendation missing: '+key);
    assert.notEqual(ar.t(key),key,'Arabic recommendation missing: '+key);
  }
  assert.match(en.t('adviceLoggedCount',{count:'12'}),/12/);
  assert.match(ar.t('adviceLoggedCount',{count:'١٢'}),/١٢/);
});
