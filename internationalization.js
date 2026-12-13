(function (root) {
  'use strict';

  const LANGUAGE_LOCALES = Object.freeze({ id: 'id-ID', en: 'en-US', ar: 'ar' });
  const LANGUAGE_NAMES = Object.freeze({ id: 'Bahasa Indonesia', en: 'English', ar: 'العربية' });
  const COUNTRY_RECOMMENDATIONS = Object.freeze([
    Object.freeze({ label: 'Indonesia', aliases: ['indonesia', 'indonesian', 'republik indonesia', 'إندونيسيا'], city: 'Jakarta', timeZone: 'Asia/Jakarta', currency: 'IDR' }),
    Object.freeze({ label: 'Egypt', aliases: ['egypt', 'mesir', 'kairo', 'cairo', 'مصر', 'القاهرة'], city: 'Cairo', timeZone: 'Africa/Cairo', currency: 'EGP' }),
    Object.freeze({ label: 'Morocco', aliases: ['morocco', 'maroko', 'المغرب', 'الدار البيضاء'], city: 'Casablanca', timeZone: 'Africa/Casablanca', currency: 'MAD' }),
    Object.freeze({ label: 'Lebanon', aliases: ['lebanon', 'libanon', 'لبنان', 'بيروت'], city: 'Beirut', timeZone: 'Asia/Beirut', currency: 'LBP' }),
    Object.freeze({ label: 'United Kingdom', aliases: ['united kingdom', 'uk', 'britain', 'inggris', 'المملكة المتحدة'], city: 'London', timeZone: 'Europe/London', currency: 'GBP' }),
    Object.freeze({ label: 'United States', aliases: ['united states', 'usa', 'us', 'amerika serikat', 'الولايات المتحدة'], city: 'New York', timeZone: 'America/New_York', currency: 'USD' })
  ]);
  const STATIC_TEXT = Object.freeze({
    'Beranda': ['Home','الرئيسية'],
    'Transaksi': ['Transactions','المعاملات'],
    'Impian': ['Goals','الأهداف'],
    'Analisis': ['Analysis','التحليلات'],
    'Analisis Keuangan': ['Financial Analysis','التحليل المالي'],
    'Menu': ['Menu','القائمة'],
    'Dompet': ['Wallets','المحافظ'],
    'Kelola Dompet': ['Manage Wallets','إدارة المحافظ'],
    'Anggaran': ['Budgets','الميزانيات'],
    'Tagihan': ['Bills','الفواتير'],
    'Laporan': ['Reports','التقارير'],
    'Kategori': ['Categories','الفئات'],
    'Kurs Mata Uang': ['Currency Exchange','صرف العملات'],
    'Konversi dan pantau nilai tukar antar mata uang.': ['Convert and monitor exchange rates between currencies.','حوّل وتابع أسعار الصرف بين العملات.'],
    'Kalender': ['Calendar','التقويم'],
    'Investasi': ['Investments','الاستثمارات'],
    'Utang & Piutang': ['Debts & Receivables','الديون والمستحقات'],
    'Pengaturan': ['Settings','الإعدادات'],
    'Profil': ['Profile','الملف الشخصي'],
    'Profil dan Keamanan Akun': ['Profile & Account Security','الملف الشخصي وأمان الحساب'],
    'Keamanan Akun': ['Account Security','أمان الحساب'],
    'Akun dan Keamanan': ['Account & Security','الحساب والأمان'],
    'Tampilan': ['Appearance','المظهر'],
    'Tema': ['Theme','السمة'],
    'Mode tampilan': ['Display mode','وضع العرض'],
    'Sistem (ikuti perangkat)': ['System (follow device)','النظام (حسب الجهاز)'],
    'Terang': ['Light','فاتح'],
    'Gelap': ['Dark','داكن'],
    'Warna aksen': ['Accent color','لون التمييز'],
    'Notifikasi perangkat': ['Device notifications','إشعارات الجهاز'],
    'Backup, Export & Restore': ['Backup, Export & Restore','النسخ الاحتياطي والتصدير والاستعادة'],
    'Informasi aplikasi': ['App information','معلومات التطبيق'],
    'Masuk': ['Sign in','تسجيل الدخول'],
    'Daftar': ['Sign up','إنشاء حساب'],
    'Buat akun': ['Create account','إنشاء حساب'],
    'Nama pengguna': ['Display name','اسم العرض'],
    'Email': ['Email','البريد الإلكتروني'],
    'Kata sandi': ['Password','كلمة المرور'],
    "Akun YUFA Finance": ["YUFA Finance account","حساب YUFA Finance"],
    "kesalahan layanan email": ["email service error","خطأ في خدمة البريد الإلكتروني"],
    "coba kembali.": ["try again.","حاول مجدداً."],
    "periksa koneksi dan coba lagi.": ["check your connection and try again.","تحقق من الاتصال وحاول مجدداً."],
    "coba lagi nanti.": ["try again later.","حاول مجدداً لاحقاً."],
    "periksa izin server dan koneksi.": ["check server permissions and the connection.","تحقق من أذونات الخادم والاتصال."],
    "Permintaan pengiriman ulang email verifikasi diterima. Periksa kotak masuk dan folder spam.": ["The request to resend the verification email was accepted. Check your inbox and spam folder.","تم قبول طلب إعادة إرسال رسالة التحقق. تحقق من صندوق الوارد ومجلد البريد العشوائي."],
    "Sesi akun perlu diverifikasi ulang. Silakan masuk menggunakan email dan kata sandi.": ["The account session must be verified again. Please sign in with your email and password.","يجب التحقق من جلسة الحساب مرة أخرى. يُرجى تسجيل الدخول باستخدام بريدك الإلكتروني وكلمة المرور."],
    "Permintaan masuk berhasil. Membuka ruang keuangan…": ["Sign-in request accepted. Opening your finance workspace…","تم قبول طلب تسجيل الدخول. جارٍ فتح مساحة إدارة أموالك…"],
    "Login berhasil. Menyiapkan sesi perangkat dan memulihkan data cloud…": ["Sign-in successful. Preparing the device session and restoring cloud data…","تم تسجيل الدخول بنجاح. جارٍ إعداد جلسة الجهاز واستعادة بيانات السحابة…"],
    "Email ini sudah terdaftar. Tidak perlu membuat akun atau verifikasi ulang. Silakan masuk menggunakan kata sandi akun yang sudah ada.": ["This email is already registered. You do not need to create another account or verify again. Sign in with the existing account password.","هذا البريد الإلكتروني مسجّل بالفعل. لا حاجة لإنشاء حساب آخر أو إعادة التحقق. سجّل الدخول باستخدام كلمة مرور الحساب الحالية."],
    "Kata sandi berhasil diperbarui. Akun siap digunakan.": ["Password updated successfully. Your account is ready to use.","تم تحديث كلمة المرور بنجاح. حسابك جاهز للاستخدام."],
    "Akun ini belum menyelesaikan verifikasi email saat pendaftaran pertama. Akun yang sudah terverifikasi tidak perlu verifikasi lagi untuk login.": ["This account has not completed email verification for its initial registration. Verified accounts do not need to verify again to sign in.","لم يُكمل هذا الحساب تأكيد البريد الإلكتروني عند التسجيل الأول. لا تحتاج الحسابات التي تم التحقق منها إلى إعادة التأكيد لتسجيل الدخول."],
    "Permintaan pengiriman ulang diterima. Periksa kotak masuk dan folder spam. Jika email tidak tiba, pengiriman SMTP Supabase perlu diperiksa.": ["The resend request was accepted. Check your inbox and spam folder. If the email does not arrive, Supabase SMTP delivery must be checked.","تم قبول طلب إعادة الإرسال. تحقق من صندوق الوارد ومجلد البريد العشوائي. إذا لم تصل الرسالة، فيجب التحقق من تسليم البريد عبر SMTP في Supabase."],
    "Login belum dapat menjangkau server autentikasi. Sistem sudah mencoba ulang tiga kali. Periksa jaringan perangkat dan coba kembali; akun dan data tidak diubah.": ["Sign-in could not reach the authentication server. The system retried three times. Check the device network and try again; your account and data were not changed.","تعذّر على تسجيل الدخول الوصول إلى خادم المصادقة. أعاد النظام المحاولة ثلاث مرات. تحقق من شبكة الجهاز وحاول مجدداً؛ لم يتم تغيير الحساب أو البيانات."],
    "Pendaftaran belum berhasil. Jika email sudah terdaftar, pilih “Sudah punya akun? Masuk”. Verifikasi hanya dilakukan satu kali saat pendaftaran pertama.": ["Registration was unsuccessful. If the email is already registered, choose “Already have an account? Sign in”. Verification is required only once during the first registration.","لم يكتمل التسجيل بنجاح. إذا كان البريد الإلكتروني مسجلاً بالفعل، فاختر «لديك حساب بالفعل؟ سجّل الدخول». يلزم التحقق مرة واحدة فقط عند التسجيل الأول."],
    "Pengiriman tautan reset dibatasi sementara karena terlalu banyak permintaan. Tunggu beberapa menit, lalu coba kembali.": ["Password reset links are temporarily rate-limited because too many requests were made. Wait a few minutes, then try again.","تم تقييد إرسال روابط إعادة تعيين كلمة المرور مؤقتاً بسبب كثرة الطلبات. انتظر بضع دقائق ثم حاول مجدداً."],
    "Permintaan reset belum dapat terhubung ke layanan autentikasi. Periksa koneksi internet dan coba kembali.": ["The reset request could not connect to the authentication service. Check your internet connection and try again.","تعذّر على طلب إعادة التعيين الاتصال بخدمة المصادقة. تحقق من اتصال الإنترنت وحاول مجدداً."],
    "Kata sandi baru belum berhasil disimpan. Periksa koneksi lalu coba lagi.": ["The new password could not be saved. Check your connection and try again.","تعذّر حفظ كلمة المرور الجديدة. تحقق من الاتصال وحاول مجدداً."],
    "Belum berhasil keluar. Coba lagi.": ["Sign-out was unsuccessful. Try again.","تعذّر تسجيل الخروج. حاول مجدداً."],
    "Masuk untuk mengakses akun YUFA Finance.": ["Sign in to access your YUFA Finance account.","سجّل الدخول للوصول إلى حساب YUFA Finance الخاص بك."],
    "Audit log tindakan admin": ["Admin action audit log","سجل تدقيق إجراءات المسؤول"],
    "Belum ada tindakan persetujuan yang tercatat.": ["No account approval actions have been recorded yet.","لم يتم تسجيل أي إجراءات للموافقة على الحسابات بعد."],
    "Data diperbarui:": ["Data updated:","تم تحديث البيانات:"],
    "Coba muat Admin Center lagi": ["Try loading the Admin Center again","حاول تحميل مركز الإدارة مرة أخرى"],
    "Akses pengelola terverifikasi · pemantauan akun platform": ["Verified administrator access · platform account monitoring","وصول مسؤول تم التحقق منه · مراقبة حسابات المنصة"],
    "Kirim ulang email verifikasi": ["Resend verification email","إعادة إرسال رسالة التحقق"],
    "Kirim ulang verifikasi pendaftaran": ["Resend signup verification","إعادة إرسال تأكيد التسجيل"],
    "Batalkan pemulihan": ["Cancel recovery","إلغاء الاستعادة"],
    "Kembali ke masuk": ["Back to sign in","العودة إلى تسجيل الدخول"],
    "Sesi akun tidak lagi valid. Masuk dengan email dan kata sandi untuk melanjutkan.": ["The account session is no longer valid. Sign in with your email and password to continue.","انتهت صلاحية جلسة الحساب. سجّل الدخول باستخدام بريدك الإلكتروني وكلمة المرور للمتابعة."],
    "Tautan pemulihan terverifikasi. Buat kata sandi baru untuk akun ini.": ["The recovery link is verified. Create a new password for this account.","تم التحقق من رابط الاستعادة. أنشئ كلمة مرور جديدة لهذا الحساب."],
    "Memverifikasi sesi akun dan memulihkan data cloud…": ["Verifying the account session and restoring cloud data…","جارٍ التحقق من جلسة الحساب واستعادة بيانات السحابة…"],
    "Akun masih terhubung. Tekan Masuk untuk mengulang verifikasi sesi dan pemulihan data cloud.": ["The account is still connected. Select Sign in to retry session verification and cloud data recovery.","لا يزال الحساب متصلاً. اضغط على تسجيل الدخول لإعادة محاولة التحقق من الجلسة واستعادة بيانات السحابة."],
    "Memproses permintaan sinkronisasi…": ["Processing the synchronization request…","جارٍ معالجة طلب المزامنة…"],
    "Proses sinkronisasi perlu diperiksa kembali.": ["The synchronization process needs to be reviewed.","يلزم التحقق من عملية المزامنة."],
    "Koneksi ke cloud gagal diverifikasi melalui request jaringan. Fitur perubahan dikunci sampai koneksi pulih.": ["The cloud connection could not be verified through a network request. Editing remains locked until the connection is restored.","تعذّر التحقق من اتصال السحابة عبر طلب الشبكة. سيظل التعديل مقفلاً حتى استعادة الاتصال."],
    "Koneksi realtime sedang dipulihkan. Sinkronisasi tetap berjalan melalui pemeriksaan berkala.": ["The Realtime connection is being restored. Synchronization continues through periodic checks.","جارٍ استعادة اتصال Realtime. تستمر المزامنة عبر عمليات تحقق دورية."],
    "Realtime belum tersambung. Sinkronisasi otomatis tetap berjalan melalui pemeriksaan berkala.": ["Realtime is not connected yet. Automatic synchronization continues through periodic checks.","لم يتم اتصال Realtime بعد. تستمر المزامنة التلقائية عبر عمليات تحقق دورية."],
    "Menghubungkan data akun langsung ke cloud…": ["Connecting account data directly to the cloud…","جارٍ ربط بيانات الحساب مباشرة بالسحابة…"],
    "Memverifikasi koneksi cloud…": ["Verifying the cloud connection…","جارٍ التحقق من اتصال السحابة…"],
    "Data lokal dipertahankan. Perubahan gabungan menunggu konfirmasi penyimpanan cloud.": ["Local data has been preserved. Combined changes are waiting for cloud-save confirmation.","تم الاحتفاظ بالبيانات المحلية. تنتظر التغييرات المجمّعة تأكيد الحفظ في السحابة."],
    "Terhubung ke cloud. Perubahan yang dikonfirmasi disinkronkan ke akun ini.": ["Connected to the cloud. Confirmed changes are synchronized to this account.","تم الاتصال بالسحابة. تتم مزامنة التغييرات المؤكدة مع هذا الحساب."],
    "Cloud belum dapat dijangkau. Perubahan lokal tetap dipertahankan dan menunggu sinkronisasi ulang saat koneksi pulih.": ["The cloud is unreachable. Local changes are preserved and will be synchronized again when the connection is restored.","يتعذّر الوصول إلى السحابة. تم الاحتفاظ بالتغييرات المحلية وستتم إعادة مزامنتها عند استعادة الاتصال."],
    "Data akun dikelola langsung oleh cloud. Status koneksi mengikuti request cloud yang berhasil diverifikasi.": ["Account data is managed directly by the cloud. Connection status reflects successfully verified cloud requests.","تتم إدارة بيانات الحساب مباشرة عبر السحابة. وتعكس حالة الاتصال طلبات السحابة التي تم التحقق منها بنجاح."],
    "Buat kata sandi baru untuk menyelesaikan pemulihan akun.": ["Create a new password to complete account recovery.","أنشئ كلمة مرور جديدة لإكمال استعادة الحساب."],
    "Memeriksa persetujuan akun sebelum membuka YUFA Finance.": ["Checking account approval before opening YUFA Finance.","جارٍ التحقق من الموافقة على الحساب قبل فتح YUFA Finance."],
    "Akun cloud baru berhasil diinisialisasi. Data awal kosong telah disimpan dan dikonfirmasi di cloud.": ["The new cloud account was initialized successfully. The empty initial state was saved and confirmed in the cloud.","تم إعداد حساب السحابة الجديد بنجاح. تم حفظ الحالة الأولية الفارغة وتأكيدها في السحابة."],
    "Login berhasil, tetapi pemulihan data cloud gagal. Aplikasi tetap terkunci sampai verifikasi selesai.": ["Sign-in succeeded, but cloud data recovery failed. The app remains locked until verification is complete.","تم تسجيل الدخول، لكن تعذّرت استعادة بيانات السحابة. سيظل التطبيق مقفلاً حتى اكتمال التحقق."],
    "Sesi akun belum dapat diperiksa. Aplikasi tetap terkunci.": ["The account session could not be checked. The app remains locked.","تعذّر التحقق من جلسة الحساب. سيظل التطبيق مقفلاً."],
    "Browser atau perangkat ini belum mendukung Web Push.": ["This browser or device does not support Web Push.","هذا المتصفح أو الجهاز لا يدعم إشعارات الويب الفورية."],
    "Buka menu Bagikan Safari, pilih Tambahkan ke Layar Utama, lalu buka YUFA Finance dari ikon Home Screen.": ["Open Safari's Share menu, select Add to Home Screen, then open YUFA Finance from the Home Screen icon.","افتح قائمة المشاركة في Safari، واختر إضافة إلى الشاشة الرئيسية، ثم افتح YUFA Finance من أيقونة الشاشة الرئيسية."],
    "Konfigurasi push server belum selesai. Tombol akan aktif setelah konfigurasi administrator.": ["The server push configuration is incomplete. This control will become available after administrator setup.","لم يكتمل إعداد الإشعارات الفورية على الخادم. سيتاح هذا الخيار بعد إكمال إعدادات المسؤول."],
    "Memeriksa dukungan dan izin notifikasi…": ["Checking notification support and permission…","جارٍ التحقق من دعم الإشعارات والأذونات…"],
    "Menunggu keputusan izin browser (maksimal 30 detik)…": ["Waiting for the browser permission decision (up to 30 seconds)…","بانتظار قرار إذن المتصفح (حتى 30 ثانية)…"],
    "Memastikan layanan latar belakang siap…": ["Checking that the background service is ready…","جارٍ التأكد من جاهزية خدمة الخلفية…"],
    "Memverifikasi perangkat dan sesi akun…": ["Verifying the device and account session…","جارٍ التحقق من الجهاز وجلسة الحساب…"],
    "Memeriksa langganan Push perangkat…": ["Checking the device's Push subscription…","جارٍ التحقق من اشتراك الإشعارات الفورية للجهاز…"],
    "Memastikan langganan Push masih aktif di server…": ["Checking that the Push subscription is still active on the server…","جارٍ التأكد من أن اشتراك الإشعارات الفورية لا يزال نشطاً على الخادم…"],
    "Langganan lama sudah tidak aktif. Memperbarui langganan perangkat…": ["The previous subscription is no longer active. Updating the device subscription…","لم يعد الاشتراك السابق نشطاً. جارٍ تحديث اشتراك الجهاز…"],
    "Mendaftarkan perangkat ke layanan Push…": ["Registering the device with the Push service…","جارٍ تسجيل الجهاز في خدمة الإشعارات الفورية…"],
    "Menyimpan langganan secara aman ke akun…": ["Securely saving the subscription to the account…","جارٍ حفظ الاشتراك في الحساب بشكل آمن…"],
    "Notifikasi agenda dan aktivitas antarperangkat aktif pada perangkat ini.": ["Agenda and cross-device activity notifications are active on this device.","إشعارات المواعيد والأنشطة بين الأجهزة مفعّلة على هذا الجهاز."],
    "Perbarui langganan notifikasi agenda & aktivitas": ["Refresh agenda and activity notification subscription","تحديث اشتراك إشعارات المواعيد والأنشطة"],
    "Perangkat tidak diketahui": ["Unknown device","جهاز غير معروف"],
    "PERANGKAT INI": ["THIS DEVICE","هذا الجهاز"],
    "PERANGKAT": ["DEVICE","جهاز"],
    "Pertama login:": ["First signed in:","أول تسجيل دخول:"],
    "Terakhir aktif:": ["Last active:","آخر نشاط:"],
    "Status: logout/akses dicabut · login ulang diperlukan": ["Status: signed out/access revoked · sign-in required","الحالة: تم تسجيل الخروج/إلغاء الوصول · يلزم تسجيل الدخول مجدداً"],
    "Status: aktif": ["Status: active","الحالة: نشط"],
    "Keluar dari perangkat ini": ["Sign out this device","تسجيل الخروج من هذا الجهاز"],
    "Keluarkan perangkat ini": ["Sign out this device remotely","تسجيل الخروج من هذا الجهاز عن بُعد"],
    "Pencabutan perangkat gagal. Coba kembali setelah koneksi stabil.": ["Device revocation failed. Try again when the connection is stable.","تعذّر إلغاء صلاحية الجهاز. حاول مجدداً بعد استقرار الاتصال."],
    "Hapus dari daftar": ["Remove from list","إزالة من القائمة"],
    "Perangkat belum dapat dihapus dari daftar. Pastikan aksesnya sudah dicabut.": ["The device could not be removed from the list. Make sure its access has been revoked.","تعذّرت إزالة الجهاز من القائمة. تأكد من إلغاء صلاحية الوصول إليه."],
    "Riwayat perangkat belum dapat dimuat. Periksa koneksi dan konfigurasi tabel perangkat.": ["Device history could not be loaded. Check the connection and device-table configuration.","تعذّر تحميل سجل الأجهزة. تحقق من الاتصال وإعدادات جدول الأجهزة."],
    "Daftar perangkat tersedia setelah akun terverifikasi dan login.": ["The device list is available after the account is verified and signed in.","تتوفر قائمة الأجهزة بعد التحقق من الحساب وتسجيل الدخول."],
    "Memuat daftar perangkat…": ["Loading device list…","جارٍ تحميل قائمة الأجهزة…"],
    "Perbarui": ["Refresh","تحديث"],
    "iPhone/iPad: tambahkan YUFA Finance ke Layar Utama, buka dari ikon Home Screen, lalu izinkan notifikasi. Web Push memerlukan iOS/iPadOS 16.4 atau lebih baru.": ["iPhone/iPad: add YUFA Finance to the Home Screen, open it from its icon, then allow notifications. Web Push requires iOS/iPadOS 16.4 or later.","iPhone/iPad: أضف YUFA Finance إلى الشاشة الرئيسية، وافتحه من الأيقونة، ثم اسمح بالإشعارات. تتطلب إشعارات الويب الفورية إصدار iOS/iPadOS 16.4 أو أحدث."],
    "Aktifkan notifikasi agenda & aktivitas antarperangkat": ["Enable agenda and cross-device activity notifications","تفعيل إشعارات المواعيد والأنشطة بين الأجهزة"],
    "Memuat YUFA Admin Center… Memverifikasi akun pemilik dan sesi perangkat.": ["Loading YUFA Admin Center… Verifying the owner account and device session.","جارٍ تحميل مركز إدارة YUFA… والتحقق من حساب المالك وجلسة الجهاز."],
    "Layanan Admin Center belum siap. Coba muat ulang halaman atau periksa koneksi.": ["The Admin Center service is not ready. Reload the page or check the connection.","خدمة مركز الإدارة غير جاهزة. أعد تحميل الصفحة أو تحقق من الاتصال."],
    "Tampilkan kata sandi": ["Show password","إظهار كلمة المرور"],
    "Sembunyikan kata sandi": ["Hide password","إخفاء كلمة المرور"],
    "Lihat": ["Show","إظهار"],
    "Sembunyikan": ["Hide","إخفاء"],
    "Ajukan persetujuan melalui WhatsApp": ["Request approval through WhatsApp","طلب الموافقة عبر WhatsApp"],
    "Hubungi pengembang": ["Contact the developer","تواصل مع المطوّر"],
    "Pendaftaran sesi perangkat gagal": ["Device session registration failed","فشل تسجيل جلسة الجهاز"],
    "Pemeriksaan gagal": ["Check failed","فشل التحقق"],
    "Masuk untuk mengakses akun dan sinkronisasi pribadi.": ["Sign in to access your personal account and synchronization.","سجّل الدخول للوصول إلى حسابك الشخصي ومزامنته."],
    "Masuk menggunakan email dan kata sandi akun YUFA Finance.": ["Sign in with your YUFA Finance account email and password.","سجّل الدخول باستخدام البريد الإلكتروني وكلمة مرور حساب YUFA Finance."],
    "Pendaftaran terbuka untuk siapa pun. Masukkan nama, email aktif, dan kata sandi; verifikasi email diperlukan sebelum mengajukan persetujuan akun.": ["Registration is open to everyone. Enter your name, an active email address, and a password; email verification is required before requesting account approval.","التسجيل متاح للجميع. أدخل الاسم والبريد الإلكتروني النشط وكلمة المرور؛ يلزم تأكيد البريد الإلكتروني قبل طلب الموافقة على الحساب."],
    "Gunakan email aktif. Verifikasi email hanya diperlukan satu kali saat membuat akun baru.": ["Use an active email address. Email verification is required only once when creating a new account.","استخدم بريداً إلكترونياً نشطاً. يلزم تأكيد البريد الإلكتروني مرة واحدة فقط عند إنشاء حساب جديد."],
    "Kata sandi minimal 8 karakter. Tidak ada persyaratan tambahan untuk huruf besar, huruf kecil, angka, atau simbol.": ["Passwords must be at least 8 characters long. No additional uppercase, lowercase, number, or symbol requirements apply.","يجب ألا تقل كلمة المرور عن 8 أحرف. لا توجد متطلبات إضافية للأحرف الكبيرة أو الصغيرة أو الأرقام أو الرموز."],
    "Simpan kata sandi baru": ["Save new password","حفظ كلمة المرور الجديدة"],
    "Sudah punya akun? Masuk": ["Already have an account? Sign in","لديك حساب بالفعل؟ سجّل الدخول"],
    "Kami akan meminta Supabase mengirim tautan pemulihan ke email.": ["We will ask Supabase to send a recovery link to your email.","سنطلب من Supabase إرسال رابط استعادة إلى بريدك الإلكتروني."],
    "Lengkapi nama, email, dan kata sandi yang diperlukan.": ["Complete the required name, email, and password fields.","أكمل الاسم والبريد الإلكتروني وكلمة المرور المطلوبة."],
    "Kata sandi baru minimal 8 karakter.": ["The new password must be at least 8 characters long.","يجب ألا تقل كلمة المرور الجديدة عن 8 أحرف."],
    "Konfirmasi kata sandi belum cocok.": ["The password confirmation does not match.","تأكيد كلمة المرور غير مطابق."],
    "Akun baru berhasil dibuat dan sesi tersedia.": ["Your new account was created and a session is available.","تم إنشاء الحساب الجديد وأصبحت الجلسة متاحة."],
    "Pendaftaran pertama diterima. Verifikasi email satu kali diperlukan sebelum login. Jika email tidak masuk, periksa folder spam atau pengaturan SMTP.": ["Your initial registration was received. One-time email verification is required before signing in. If the email does not arrive, check your spam folder or SMTP settings.","تم استلام طلب التسجيل الأول. يلزم تأكيد البريد الإلكتروني مرة واحدة قبل تسجيل الدخول. إذا لم تصلك الرسالة، فتحقق من مجلد البريد العشوائي أو إعدادات SMTP."],
    "Jika alamat tersebut terdaftar, instruksi pemulihan akan dikirim melalui email.": ["If the address is registered, recovery instructions will be sent by email.","إذا كان عنوان البريد الإلكتروني مسجلاً، فسيتم إرسال تعليمات الاستعادة عبر البريد الإلكتروني."],
    "Email atau kata sandi tidak cocok. Jika email sudah terdaftar, tetap gunakan menu Masuk, bukan Buat akun.": ["The email or password does not match. If the email is already registered, use Sign in instead of Create account.","البريد الإلكتروني أو كلمة المرور غير صحيحين. إذا كان البريد مسجلاً بالفعل، فاستخدم خيار تسجيل الدخول بدلاً من إنشاء حساب."],
    "Tautan pemulihan diterima. Atur kata sandi baru untuk melanjutkan.": ["The recovery link was received. Set a new password to continue.","تم استلام رابط الاستعادة. أنشئ كلمة مرور جديدة للمتابعة."],
    "Kamu sudah keluar dari akun.": ["You have signed out of your account.","تم تسجيل خروجك من الحساب."],
    "Periksa status persetujuan": ["Check approval status","تحقق من حالة الموافقة"],
    "Menunggu verifikasi email": ["Awaiting email verification","بانتظار تأكيد البريد الإلكتروني"],
    "Menunggu persetujuan pengembang": ["Awaiting developer approval","بانتظار موافقة المطوّر"],
    "Status belum dapat diverifikasi": ["Status cannot be verified yet","تعذّر التحقق من الحالة حتى الآن"],
    "Akses perangkat ini telah dicabut. Masuk kembali menggunakan email dan kata sandi untuk mendaftarkan sesi baru.": ["Access from this device has been revoked. Sign in again with your email and password to register a new session.","تم إلغاء صلاحية الوصول من هذا الجهاز. سجّل الدخول مجدداً بالبريد الإلكتروني وكلمة المرور لتسجيل جلسة جديدة."],
    "Login berhasil, tetapi sesi perangkat belum dapat diverifikasi. Aplikasi tetap terkunci.": ["Sign-in succeeded, but this device session could not be verified. The app remains locked.","تم تسجيل الدخول، ولكن تعذّر التحقق من جلسة هذا الجهاز. سيظل التطبيق مقفلاً."],
    "Login berhasil. Seluruh data terbaru telah dimuat dari cloud dan sinkronisasi antarperangkat aktif.": ["Sign-in successful. The latest data has been loaded from the cloud and cross-device sync is active.","تم تسجيل الدخول بنجاح. تم تحميل أحدث البيانات من السحابة وتفعيل المزامنة بين الأجهزة."],
    "Pemulihan belum selesai. Periksa koneksi lalu tekan Masuk untuk mencoba kembali.": ["Recovery is not complete. Check your connection, then press Sign in to try again.","لم تكتمل الاستعادة بعد. تحقق من الاتصال ثم اضغط على تسجيل الدخول للمحاولة مجدداً."],
    "Perangkat yang login": ["Signed-in devices","الأجهزة المسجّل دخولها"],
    "Daftar browser dan perangkat yang pernah digunakan untuk masuk ke akun terverifikasi ini.": ["List of browsers and devices previously used to sign in to this verified account.","قائمة المتصفحات والأجهزة التي استُخدمت سابقاً لتسجيل الدخول إلى هذا الحساب المُتحقق منه."],
    "Belum ada riwayat perangkat. Perangkat ini akan tercatat setelah login terverifikasi.": ["There is no device history yet. This device will be recorded after verified sign-in.","لا يوجد سجل للأجهزة بعد. سيتم تسجيل هذا الجهاز بعد إتمام تسجيل الدخول والتحقق منه."],
    "Notifikasi Agenda": ["Agenda notifications","إشعارات المواعيد"],
    "Aktifkan notifikasi pada perangkat ini agar pengingat agenda tetap diterima ketika YUFA Finance ditutup.": ["Enable notifications on this device to keep receiving agenda reminders while YUFA Finance is closed.","فعّل الإشعارات على هذا الجهاز لمواصلة تلقي تذكيرات المواعيد عند إغلاق YUFA Finance."],
    'Kata sandi sekarang': ['Current password','كلمة المرور الحالية'],
    'Kata sandi baru': ['New password','كلمة المرور الجديدة'],
    'Konfirmasi kata sandi baru': ['Confirm new password','تأكيد كلمة المرور الجديدة'],
    'Lupa kata sandi?': ['Forgot password?','هل نسيت كلمة المرور؟'],
    'Reset Kata Sandi': ['Reset Password','إعادة تعيين كلمة المرور'],
    'Kirim tautan reset': ['Send reset link','إرسال رابط إعادة التعيين'],
    'Keluar dari akun': ['Sign out','تسجيل الخروج'],
    'Keluar': ['Sign out','تسجيل الخروج'],
    'Simpan': ['Save','حفظ'],
    'Simpan Perubahan': ['Save changes','حفظ التغييرات'],
    'Batal': ['Cancel','إلغاء'],
    'Hapus': ['Delete','حذف'],
    'Edit': ['Edit','تعديل'],
    'Tambah': ['Add','إضافة'],
    'Tambah Dompet': ['Add Wallet','إضافة محفظة'],
    'Tambah Transaksi': ['Add Transaction','إضافة معاملة'],
    'Tambah Anggaran': ['Add Budget','إضافة ميزانية'],
    'Tambah Tagihan': ['Add Bill','إضافة فاتورة'],
    'Tambah Impian': ['Add Goal','إضافة هدف'],
    'Pemasukan': ['Income','دخل'],
    'Pengeluaran': ['Expense','مصروف'],
    'Transfer': ['Transfer','تحويل'],
    'Transfer Antar Dompet': ['Wallet Transfer','تحويل بين المحافظ'],
    'Nominal': ['Amount','المبلغ'],
    'Jumlah': ['Amount','المبلغ'],
    'Saldo': ['Balance','الرصيد'],
    'Saldo awal': ['Opening balance','الرصيد الافتتاحي'],
    'Tanggal': ['Date','التاريخ'],
    'Waktu': ['Time','الوقت'],
    'Kategori transaksi': ['Transaction category','فئة المعاملة'],
    'Pilih kategori': ['Choose category','اختر الفئة'],
    'Dompet sumber': ['Source wallet','محفظة المصدر'],
    'Dompet tujuan': ['Destination wallet','محفظة الوجهة'],
    'Catatan': ['Note','ملاحظة'],
    'Keterangan': ['Description','الوصف'],
    'Cari': ['Search','بحث'],
    'Cari transaksi': ['Search transactions','البحث عن المعاملات'],
    'Semua': ['All','الكل'],
    'Hari ini': ['Today','اليوم'],
    'Kemarin': ['Yesterday','أمس'],
    'Minggu ini': ['This week','هذا الأسبوع'],
    'Bulan ini': ['This month','هذا الشهر'],
    'Tahun ini': ['This year','هذا العام'],
    'Total Kekayaan Bersih': ['Total net worth','إجمالي صافي الثروة'],
    'Total aset terukur': ['Measured assets','الأصول المقاسة'],
    'Arus Kas Bulan Ini': ['Cash flow this month','التدفق النقدي لهذا الشهر'],
    'Belum Ada Transaksi': ['No transactions yet','لا توجد معاملات بعد'],
    'Belum ada transaksi': ['No transactions yet','لا توجد معاملات بعد'],
    'Belum ada dompet': ['No wallets yet','لا توجد محافظ بعد'],
    'Belum ada data': ['No data yet','لا توجد بيانات بعد'],
    'Memuat…': ['Loading…','جارٍ التحميل…'],
    'Memuat...': ['Loading...','جارٍ التحميل...'],
    'Sedang memuat…': ['Loading…','جارٍ التحميل…'],
    'Tidak tersedia': ['Unavailable','غير متاح'],
    'Belum ditentukan': ['Not set','غير محدد'],
    'Pilih dompet': ['Choose a wallet','اختر محفظة'],
    'Pilih tanggal': ['Choose a date','اختر تاريخاً'],
    'Impor': ['Import','استيراد'],
    'Ekspor': ['Export','تصدير'],
    'Pulihkan': ['Restore','استعادة'],
    'Backup lengkap': ['Full backup','نسخة احتياطية كاملة'],
    'Status sinkronisasi': ['Sync status','حالة المزامنة'],
    'Tersinkronisasi': ['Synced','تمت المزامنة'],
    'Offline': ['Offline','غير متصل'],
    'Coba lagi': ['Try again','حاول مرة أخرى'],
    'Koneksi internet tidak tersedia': ['No internet connection','لا يوجد اتصال بالإنترنت'],
    'Hari sebelumnya': ['Previous day','اليوم السابق'],
    'Bulan sebelumnya': ['Previous month','الشهر السابق'],
    'Bulan berikutnya': ['Next month','الشهر التالي'],
    'Agenda Saya': ['My agenda','جدولي'],
    'Hari Besar': ['Observances','المناسبات'],
    'Tambah agenda': ['Add agenda','إضافة موعد'],
    'Simpan Agenda': ['Save agenda','حفظ الموعد'],
    'Judul agenda': ['Agenda title','عنوان الموعد'],
    'Sepanjang hari': ['All day','طوال اليوم'],
    'Aset': ['Assets','الأصول'],
    'Kewajiban': ['Liabilities','الالتزامات'],
    'Nilai investasi': ['Investment value','قيمة الاستثمار'],
    'Emas': ['Gold','ذهب'],
    'Perak': ['Silver','فضة'],
    'Mata uang': ['Currency','العملة'],
    'Mata uang dompet': ['Wallet currency','عملة المحفظة'],
    'Mata uang dasar akun': ['Account base currency','العملة الأساسية للحساب'],
    'Mata uang tampilan': ['Display currency','عملة العرض'],
    'Biaya Admin Transfer': ['Transfer fee','رسوم التحويل'],
    'Biaya transfer': ['Transfer fee','رسوم التحويل'],
    'Pemasukan bulan ini': ['Income this month','الدخل هذا الشهر'],
    'Pengeluaran bulan ini': ['Expenses this month','المصروفات هذا الشهر'],
    'Arus kas bersih': ['Net cash flow','صافي التدفق النقدي'],
    'Informasi pasar mata uang': ['Currency market information','معلومات سوق العملات'],
    'Konversi dan bandingkan kurs indikatif menggunakan sumber data yang tersedia.': ['Convert and compare indicative rates using the available data source.','حوّل وقارن أسعار الصرف الإرشادية باستخدام مصدر البيانات المتاح.'],
    'Konverter mata uang': ['Currency converter','محول العملات'],
    'Perbarui kurs': ['Refresh rates','تحديث أسعار الصرف'],
    'Mata uang sumber': ['From currency','العملة المصدر'],
    'Mata uang tujuan': ['To currency','العملة المستهدفة'],
    'Tukar mata uang': ['Swap currencies','تبديل العملات'],
    'Konversi': ['Convert','تحويل'],
    'Hasil konversi': ['Conversion result','نتيجة التحويل'],
    'Kurs belum dimuat.': ['Rates have not loaded.','لم يتم تحميل أسعار الصرف.'],
    'Bandingkan kurs': ['Compare exchange rates','قارن أسعار الصرف'],
    'Nilai per satu unit mata uang sumber.': ['Value per one unit of the source currency.','القيمة لكل وحدة واحدة من العملة المصدر.'],
    'Cari mata uang': ['Search currencies','ابحث عن العملات'],
    'Cari kode atau nama mata uang': ['Search currency code or name','ابحث عن رمز العملة أو اسمها'],
    'Memuat kurs…': ['Loading exchange rates…','جارٍ تحميل أسعار الصرف…'],
    'Sumber data:': ['Data source:','مصدر البيانات:'],
    'Terakhir diperbarui:': ['Last updated:','آخر تحديث:'],
    'Kurs bersifat indikatif dan dapat tertunda. Bukan kuotasi transaksi langsung.': ['Rates are indicative and may be delayed. They are not live transaction quotes.','أسعار الصرف إرشادية وقد تتأخر، وليست أسعار تنفيذ مباشرة.'],
    'Kurs belum tersedia. Perbarui data saat koneksi tersedia.': ['Rates are unavailable. Refresh when a connection is available.','أسعار الصرف غير متاحة. حدّثها عند توفر الاتصال.'],
    'Mata uang sumber tidak valid.': ['Invalid source currency.','العملة المصدر غير صالحة.'],
    'Tidak ada mata uang yang cocok.': ['No matching currencies found.','لم يتم العثور على عملات مطابقة.'],
    'Kurs tidak tersedia': ['Rate unavailable','سعر الصرف غير متاح'],
    'Nominal tidak valid untuk mata uang sumber.': ['Amount is invalid for the source currency.','المبلغ غير صالح للعملة المصدر.'],
    'Kurs untuk pasangan ini belum tersedia.': ['Rates for this currency pair are unavailable.','أسعار هذا الزوج من العملات غير متاحة.'],
    'Pembulatan HALF_UP sesuai presisi mata uang.': ['HALF_UP rounding using the currency precision.','تقريب HALF_UP وفق دقة العملة.'],
    'Offline: belum ada kurs tersimpan untuk ditampilkan.': ['Offline: no cached rates are available to display.','غير متصل: لا توجد أسعار مخزنة مؤقتاً لعرضها.'],
    'Sumber kurs tidak tersedia dan cache tidak dapat digunakan.': ['The rate source is unavailable and no usable cache exists.','مصدر أسعار الصرف غير متاح ولا توجد بيانات مخزنة صالحة.'],
    'Data diperbarui dari sumber. Nilai bersifat indikatif, bukan real-time.': ['Data refreshed from the provider. Rates are indicative, not real-time.','تم تحديث البيانات من المصدر. الأسعار إرشادية وليست فورية.'],
    'Menampilkan cache kedaluwarsa. Jangan gunakan sebagai kurs terkini.': ['Showing expired cache. Do not use as current rates.','يتم عرض بيانات مخزنة منتهية الصلاحية. لا تستخدمها كأسعار حالية.'],
    'Menampilkan data cache. Waktu pembaruan ditampilkan di bawah.': ['Showing cached data. The update time is shown below.','يتم عرض بيانات مخزنة مؤقتاً. يظهر وقت التحديث أدناه.'],
    'Buka halaman Kurs Mata Uang': ['Open Currency Exchange page','افتح صفحة صرف العملات'],
    'Kembali ke Pengaturan': ['Back to Settings','العودة إلى الإعدادات'],
    'Konversi & bandingkan kurs': ['Convert and compare exchange rates','حوّل وقارن أسعار الصرف'],
    'Harga per gram': ['Price per gram','سعر الغرام'],
    'Subtotal nilai logam': ['Metal value subtotal','الإجمالي الفرعي لقيمة المعدن'],
    'Biaya pembelian / penjualan': ['Purchase / sale fee','رسوم الشراء / البيع'],
    'Ubah gram atau harga untuk menghitung subtotal; biaya dicatat terpisah.': ['Change the grams or price to calculate the subtotal; fees are recorded separately.','غيّر الغرامات أو السعر لحساب المجموع الفرعي؛ تُسجّل الرسوم بشكل منفصل.'],
    'Pembelian menambah harga perolehan; penjualan mengurangi hasil bersih.': ['Purchases increase cost basis; sales reduce net proceeds.','تزيد المشتريات تكلفة الاقتناء؛ وتقلل المبيعات صافي العائد.'],
    'Catatan Utang Piutang': ['Debt and Receivables','الديون والمستحقات'],
    'Kelola utang, piutang, jatuh tempo, dan riwayat pembayaran.': ['Manage debts, receivables, due dates, and payment history.','إدارة الديون والمستحقات ومواعيد الاستحقاق وسجل المدفوعات.'],
    'Piutang tersisa': ['Outstanding receivables','المستحقات المتبقية'],
    'Utang tersisa': ['Outstanding debts','الديون المتبقية'],
    'Nominal awal': ['Original amount','المبلغ الأصلي'],
    'Terbayar': ['Paid','المدفوع'],
    'Riwayat pembayaran': ['Payment history','سجل المدفوعات'],
    'Catat bayar': ['Record payment','تسجيل دفعة'],
    'Nama pihak': ['Counterparty','اسم الطرف'],
    'Piutang — orang lain berutang kepada saya': ['Receivable — someone owes me','مستحقات — شخص مدين لي'],
    'Utang — saya berutang kepada orang lain': ['Debt — I owe someone','دين — أنا مدين لشخص'],
    'Jatuh tempo': ['Due date','تاريخ الاستحقاق'],
    'Batal edit': ['Cancel edit','إلغاء التعديل'],
    'Hapus catatan?': ['Delete record?','حذف السجل؟'],
    'Catatan dan riwayat pembayarannya akan dihapus.': ['This record and its payment history will be deleted.','سيتم حذف هذا السجل وسجل مدفوعاته.'],
    'Belum ada catatan.': ['No records yet.','لا توجد سجلات بعد.'],
    'Nama pihak wajib diisi.': ['Counterparty name is required.','اسم الطرف مطلوب.'],
    'Nominal tidak valid untuk mata uang yang dipilih.': ['The amount is invalid for the selected currency.','المبلغ غير صالح للعملة المحددة.'],
    'Nominal pembayaran tidak valid.': ['The payment amount is invalid.','مبلغ الدفعة غير صالح.'],
    'Nominal pembayaran tidak valid untuk mata uang ': ['The payment amount is invalid for currency ','مبلغ الدفعة غير صالح للعملة '],
    'Nominal tagihan tidak valid untuk mata uang ': ['The bill amount is invalid for currency ','مبلغ الفاتورة غير صالح للعملة '],
    'Pembayaran melebihi sisa utang/piutang.': ['The payment exceeds the outstanding balance.','تتجاوز الدفعة الرصيد المتبقي.'],
    'Nominal harus positif.': ['The amount must be positive.','يجب أن يكون المبلغ موجباً.'],
    'Nominal tidak boleh lebih kecil dari pembayaran yang sudah tercatat.': ['The amount cannot be lower than the payments already recorded.','لا يمكن أن يكون المبلغ أقل من المدفوعات المسجلة بالفعل.'],
    'Catatan tersimpan.': ['Record saved.','تم حفظ السجل.'],
    'Catatan dihapus.': ['Record deleted.','تم حذف السجل.'],
    'Pembayaran dicatat.': ['Payment recorded.','تم تسجيل الدفعة.'],
    'Gagal menyimpan. Pastikan cloud terhubung.': ['Could not save. Check your cloud connection.','تعذر الحفظ. تحقق من اتصال السحابة.'],
    'Gagal menyimpan pembayaran.': ['Could not save the payment.','تعذر حفظ الدفعة.'],
    'Data kurs belum lengkap': ['Exchange-rate data incomplete','بيانات أسعار الصرف غير مكتملة'],
    'Konversi historis belum lengkap': ['Historical conversion is incomplete','التحويل التاريخي غير مكتمل'],
    'Sebagian transaksi tidak memiliki snapshot kurs historis yang valid. Realisasi dan sisa tidak dihitung agar mata uang tidak tercampur.': ['Some transactions do not have valid historical rate snapshots. Spending and remaining amounts are not calculated to avoid mixing currencies.','بعض المعاملات لا تحتوي على لقطات أسعار تاريخية صالحة. لن يتم حساب الإنفاق والمبالغ المتبقية لتجنب خلط العملات.'],
    "Detail Aset Investasi": ["Investment asset details", "تفاصيل الأصل الاستثماري"],
    "Jenis logam": ["Metal type", "نوع المعدن"],
    "Identitas aset (isi manual)": ["Asset identity (manual entry)", "بيانات تعريف الأصل (إدخال يدوي)"],
    "Berat (gram)": ["Weight (grams)", "الوزن (غرام)"],
    "Kadar / kemurnian (‰)": ["Purity (‰)", "النقاوة (‰)"],
    "Harga beli per gram": ["Purchase price per gram", "سعر الشراء لكل غرام"],
    "Mata uang harga sekarang": ["Current valuation currency", "عملة التقييم الحالية"],
    "Harga sekarang per gram": ["Current price per gram", "السعر الحالي لكل غرام"],
    "Harga perolehan memakai mata uang aset/dompet. Transaksi beli dan jual diselesaikan melalui dompet dengan mata uang yang sama.": ["Acquisition cost uses the asset/wallet currency. Purchases and sales settle through a wallet in the same currency.", "تُسجّل تكلفة الاقتناء بعملة الأصل/المحفظة. وتتم تسوية عمليات الشراء والبيع عبر محفظة بالعملة نفسها."],
    "Boleh berbeda dari mata uang pembelian. Sistem menyimpan harga asli, kurs, sumber, dan waktu konversi.": ["This may differ from the purchase currency. The original price, exchange rate, source, and conversion time are stored.", "يمكن أن تختلف عن عملة الشراء. يحتفظ النظام بالسعر الأصلي وسعر الصرف والمصدر ووقت التحويل."],
    "Harga dimasukkan dalam mata uang pilihan di atas dan dikonversi ke mata uang aset untuk valuasi. Harga pasar tidak diambil otomatis.": ["Enter the price in the selected currency above. It is converted into the asset currency for valuation. Market prices are not fetched automatically.", "أدخل السعر بالعملة المحددة أعلاه. ويُحوّل إلى عملة الأصل لأغراض التقييم. لا يتم جلب أسعار السوق تلقائياً."],
    "Masukkan harga beli": ["Enter purchase price", "أدخل سعر الشراء"],
    "Perbarui sendiri saat harga berubah": ["Update manually when the price changes", "حدّث السعر يدوياً عند تغيّره"],
    "Harga valuasi tidak valid untuk mata uang yang dipilih.": ["The valuation price is invalid for the selected currency.", "سعر التقييم غير صالح للعملة المحددة."],
    "Kurs terbaru yang valid belum tersedia. Hubungkan internet atau gunakan mata uang valuasi yang sama dengan mata uang aset.": ["A valid current exchange rate is unavailable. Connect to the internet or use the asset currency for valuation.", "لا يتوفر سعر صرف حديث وصالح. اتصل بالإنترنت أو استخدم عملة الأصل للتقييم."],
    "Memvalidasi kurs…": ["Validating exchange rate…", "جارٍ التحقق من سعر الصرف…"],
    "Menyimpan…": ["Saving…", "جارٍ الحفظ…"],
    "Harga beli / gram": ["Purchase price / gram", "سعر الشراء / غرام"],
    "Harga sekarang / gram": ["Current price / gram", "السعر الحالي / غرام"],
    "Nilai saat ini": ["Current value", "القيمة الحالية"],
    "Modal pembelian": ["Purchase cost", "تكلفة الشراء"],
    "P/L terealisasi": ["Realized P/L", "الربح/الخسارة المحققة"],
    "Harga manual diperbarui:": ["Manual price updated:", "تم تحديث السعر اليدوي:"],
    "Konversi:": ["Conversion:", "التحويل:"],
    "Valuasi tersimpan:": ["Stored valuation:", "التقييم المحفوظ:"],
    "Catat aset dan perbarui harga beli maupun harga sekarang secara manual.": ["Record assets and update purchase and current prices manually.", "سجّل الأصول وحدّث أسعار الشراء والأسعار الحالية يدوياً."],
    "Estimasi realized P/L:": ["Estimated realized P/L:", "تقدير الربح/الخسارة المحققة:"],
    "Masukkan gram dan harga jual untuk melihat estimasi hasil penjualan.": ["Enter grams and a sale price to estimate the sale proceeds.", "أدخل عدد الغرامات وسعر البيع لتقدير حصيلة البيع."],
    "Dompet sumber dana": ["Funding wallet", "محفظة مصدر الأموال"],
    "penerima hasil penjualan": ["receiving sale proceeds", "استلام حصيلة البيع"],
    "Edit Profil": ["Edit Profile", "تعديل الملف الشخصي"],
    "Export transaksi (CSV)": ["Export transactions (CSV)", "تصدير المعاملات (CSV)"],
    "File ditolak.": ["File rejected.", "تم رفض الملف."],
    "File valid dan siap dipulihkan.": ["File is valid and ready to restore.", "الملف صالح وجاهز للاستعادة."],
    "Foto struk": ["Receipt photo", "صورة الإيصال"],
    "Foto terlampir dan siap diproses": ["Photo attached and ready to process", "الصورة مرفقة وجاهزة للمعالجة"],
    "Hapus foto": ["Remove photo", "إزالة الصورة"],
    "Informasi dasar akun yang digunakan untuk personalisasi YUFA Finance.": ["Basic account information used to personalize YUFA Finance.", "المعلومات الأساسية للحساب المستخدمة لتخصيص YUFA Finance."],
    "Isi nama merek, produk, atau keterangan aset sendiri.": ["Enter the brand, product, or asset description yourself.", "أدخل اسم العلامة التجارية أو المنتج أو وصف الأصل بنفسك."],
    "Jenis kelamin (opsional)": ["Gender (optional)", "الجنس (اختياري)"],
    "Kelola profil, kata sandi, sesi akun, dan perangkat yang terhubung.": ["Manage your profile, password, account sessions, and connected devices.", "إدارة ملفك الشخصي وكلمة المرور وجلسات الحساب والأجهزة المتصلة."],
    "Kelola status sesi, perangkat, dan sinkronisasi akun YUFA Finance.": ["Manage session status, devices, and YUFA Finance account sync.", "إدارة حالة الجلسة والأجهزة ومزامنة حساب YUFA Finance."],
    "Kondisi finansial Anda berdasarkan data aktual YUFA Finance.": ["Your financial position based on actual YUFA Finance data.", "وضعك المالي بناءً على بيانات YUFA Finance الفعلية."],
    "Konfirmasi Bayar": ["Confirm Payment", "تأكيد الدفع"],
    "Konfirmasi Restore — Ganti Data Aktif": ["Confirm Restore — Replace Active Data", "تأكيد الاستعادة — استبدال البيانات النشطة"],
    "Konsultasi dan evaluasi keuangan": ["Financial consultation and review", "استشارة ومراجعة مالية"],
    "Kontrol pengeluaran bulanan": ["Monthly expense control", "التحكم في المصروفات الشهرية"],
    "LANGKAH 3 DARI 3": ["STEP 3 OF 3", "الخطوة 3 من 3"],
    "Laporan Keuangan": ["Financial Reports", "التقارير المالية"],
    "Laporan mingguan, bulanan, tahunan, dan ekspor.": ["Weekly, monthly, yearly reports, and export.", "تقارير أسبوعية وشهرية وسنوية وتصدير."],
    "Lihat / PDF": ["View / PDF", "عرض / PDF"],
    "Lihat semua": ["View all", "عرض الكل"],
    "Mata uang catatan lama tidak dapat diubah.": ["The currency of an existing record cannot be changed.", "لا يمكن تغيير عملة السجل الحالي."],
    "Mata uang dasar akun:": ["Account base currency:", "العملة الأساسية للحساب:"],
    "Mode Ringkas (Compact)": ["Compact mode", "الوضع المختصر"],
    "Mulai tanggal": ["Start date", "تاريخ البدء"],
    "Nama kategori": ["Category name", "اسم الفئة"],
    "Nama tagihan": ["Bill name", "اسم الفاتورة"],
    "Nilai akan ditambahkan ke": ["Value will be added to", "ستتم إضافة القيمة إلى"],
    "Nominal pembayaran ·": ["Payment amount ·", "مبلغ الدفعة ·"],
    "Pantau batas dan realisasi berdasarkan kategori.": ["Track limits and actual spending by category.", "متابعة الحدود والإنفاق الفعلي حسب الفئة."],
    "Pemasukan · Pengeluaran · transaksi": ["Income · Expenses · Transactions", "الدخل · المصروفات · المعاملات"],
    "Pengaturan awal": ["Initial setup", "الإعداد الأولي"],
    "Pengaturan tagihan": ["Bill settings", "إعدادات الفواتير"],
    "Pengelolaan kategori": ["Category management", "إدارة الفئات"],
    "Pengeluaran Hari Ini": ["Today's Expenses", "مصروفات اليوم"],
    "Pengeluaran termasuk biaya admin": ["Expenses include administrative fees", "تشمل المصروفات الرسوم الإدارية"],
    "Pengeluaran termasuk biaya transfer": ["Expenses include transfer fees", "تشمل المصروفات رسوم التحويل"],
    "Penyimpanan lokal dan status aplikasi.": ["Local storage and application status.", "التخزين المحلي وحالة التطبيق."],
    "Perbarui kata sandi melalui verifikasi ulang Supabase Auth.": ["Update your password through Supabase Auth re-verification.", "حدّث كلمة المرور من خلال إعادة التحقق في Supabase Auth."],
    "Periode analisis": ["Analysis period", "فترة التحليل"],
    "Perlindungan data": ["Data protection", "حماية البيانات"],
    "Pilih bulan": ["Choose month", "اختر الشهر"],
    "Pilih file backup HTML / JSON": ["Choose an HTML / JSON backup file", "اختر ملف نسخة احتياطية HTML / JSON"],
    "Pilih fitur yang ingin dibuka.": ["Choose the feature you want to open.", "اختر الميزة التي تريد فتحها."],
    "Pilih Foto (Galeri)": ["Choose Photo (Gallery)", "اختر صورة (المعرض)"],
    "Pilih tanggal mulai dan akhir laporan keuangan.": ["Choose the start and end dates for the financial report.", "اختر تاريخ بداية ونهاية التقرير المالي."],
    "Pilih warna berdasarkan nama dan contoh bulatan warnanya.": ["Choose a color by its name and color swatch.", "اختر اللون حسب اسمه وعينة اللون."],
    "Pratinjau Laporan": ["Report Preview", "معاينة التقرير"],
    "Pratinjau tema": ["Theme preview", "معاينة السمة"],
    "Privasi dan data": ["Privacy and data", "الخصوصية والبيانات"],
    "Profil Pengguna (appState.profile)": ["User Profile (appState.profile)", "ملف المستخدم (appState.profile)"],
    "Profil tersimpan pada data akun dan mengikuti sinkronisasi cloud setelah sesi terverifikasi aktif.": ["The profile is stored with account data and syncs to the cloud after the session is verified.", "يُحفظ الملف الشخصي ضمن بيانات الحساب ويُزامن مع السحابة بعد التحقق من الجلسة."],
    "Pusat tujuan finansial": ["Financial goals hub", "مركز الأهداف المالية"],
    "Rasio pengeluaran": ["Expense ratio", "نسبة المصروفات"],
    "Rasio surplus": ["Surplus ratio", "نسبة الفائض"],
    "Realisasi ditahan karena snapshot kurs historis belum lengkap.": ["Actual spending is withheld because historical exchange-rate snapshots are incomplete.", "تم إيقاف حساب الإنفاق الفعلي لأن لقطات أسعار الصرف التاريخية غير مكتملة."],
    "Rencana bulanan": ["Monthly plan", "الخطة الشهرية"],
    "Rencana setoran bulanan": ["Monthly contribution plan", "خطة المساهمة الشهرية"],
    "Rentang tanggal manual tidak dibandingkan dengan periode lain.": ["A custom date range is not compared with another period.", "لا تتم مقارنة النطاق الزمني المخصص بفترة أخرى."],
    "Rentang tanggal tidak valid. Tanggal awal harus sama dengan atau sebelum tanggal akhir.": ["Invalid date range. The start date must be on or before the end date.", "النطاق الزمني غير صالح. يجب أن يكون تاريخ البدء في أو قبل تاريخ الانتهاء."],
    "Reset filter": ["Reset filters", "إعادة تعيين عوامل التصفية"],
    "Review berkala": ["Periodic review", "مراجعة دورية"],
    "Review berkala tersimpan": ["Periodic review saved", "تم حفظ المراجعة الدورية"],
    "Rincian nominal asli per mata uang": ["Original amounts by currency", "تفاصيل المبالغ الأصلية حسب العملة"],
    "Rincian Seluruh Aktivitas Keuangan": ["All Financial Activity Details", "تفاصيل جميع الأنشطة المالية"],
    "Ringkasan Keuangan": ["Financial Summary", "الملخص المالي"],
    "Ringkasan sejak awal pencatatan": ["Summary since tracking began", "ملخص منذ بدء التسجيل"],
    "Riwayat Pembayaran": ["Payment History", "سجل المدفوعات"],
    "Riwayat Semua Transaksi": ["All Transaction History", "سجل جميع المعاملات"],
    "Riwayat transaksi": ["Transaction history", "سجل المعاملات"],
    "Saldo aktual dihitung oleh Financial Engine dari saldo dasar dan transaksi valid.": ["The Financial Engine calculates the actual balance from opening balances and valid transactions.", "يحسب المحرك المالي الرصيد الفعلي من الأرصدة الافتتاحية والمعاملات الصالحة."],
    "Saldo ditampilkan menurut mata uang asal tiap dompet.": ["Balances are shown in each wallet's original currency.", "تُعرض الأرصدة بعملة كل محفظة الأصلية."],
    "Saldo dompet": ["Wallet balance", "رصيد المحفظة"],
    "Saldo Dompet": ["Wallet Balance", "رصيد المحفظة"],
    "Saldo per mata uang:": ["Balance by currency:", "الرصيد حسب العملة:"],
    "Scan foto struk": ["Scan receipt photo", "مسح صورة الإيصال"],
    "Selamat datang.": ["Welcome.", "مرحباً."],
    "Semua dompet": ["All wallets", "جميع المحافظ"],
    "Semua dompet terdaftar": ["All registered wallets", "جميع المحافظ المسجلة"],
    "Semua Menu": ["All Menu", "كل القوائم"],
    "Simpan atau pulihkan data finansial.": ["Save or restore financial data.", "حفظ البيانات المالية أو استعادتها."],
    "Simpan Kata Sandi Baru": ["Save New Password", "حفظ كلمة المرور الجديدة"],
    "Simpan Transaksi Terpilih": ["Save Selected Transactions", "حفظ المعاملات المحددة"],
    "Sisa anggaran": ["Budget remaining", "المتبقي من الميزانية"],
    "Skor arus kas, anggaran, dan tagihan": ["Cash flow, budget, and bill score", "درجة التدفق النقدي والميزانية والفواتير"],
    "Smart Finance Assistant": ["Smart Finance Assistant", "المساعد المالي الذكي"],
    "Status tenggat": ["Deadline status", "حالة الموعد النهائي"],
    "Tagihan aktif": ["Active bills", "الفواتير النشطة"],
    "Tagihan aktif dan pembayaran mendatang": ["Active bills and upcoming payments", "الفواتير النشطة والمدفوعات القادمة"],
    "Tagihan Rutin": ["Recurring Bills", "الفواتير المتكررة"],
    "Tambah atau perbarui anggaran": ["Add or update budget", "إضافة ميزانية أو تحديثها"],
    "Tambah tagihan": ["Add bill", "إضافة فاتورة"],
    "Tambah transaksi": ["Add transaction", "إضافة معاملة"],
    "Tambahan progres": ["Additional progress", "تقدم إضافي"],
    "Tampilkan laporan": ["Show report", "عرض التقرير"],
    "Tanggal berakhir": ["End date", "تاريخ الانتهاء"],
    "Tanggal Lokal Aktif": ["Active Local Date", "التاريخ المحلي النشط"],
    "Tanggal mulai": ["Start date", "تاريخ البدء"],
    "Tanggal pembayaran": ["Payment date", "تاريخ الدفع"],
    "Target dana": ["Target amount", "المبلغ المستهدف"],
    "Target keuangan": ["Financial goal", "الهدف المالي"],
    "Tema Aktif (appState.ui.theme)": ["Active Theme (appState.ui.theme)", "السمة النشطة (appState.ui.theme)"],
    "Tema dan kenyamanan penggunaan.": ["Theme and usability.", "السمة وسهولة الاستخدام."],
    "Tentang Smart Finance Assistant": ["About Smart Finance Assistant", "حول المساعد المالي الذكي"],
    "Terus catat transaksi untuk evaluasi berikutnya.": ["Keep recording transactions for the next review.", "واصل تسجيل المعاملات للمراجعة القادمة."],
    "Tidak mengubah total aset": ["Does not change total assets", "لا يغيّر إجمالي الأصول"],
    "Total aset": ["Total assets", "إجمالي الأصول"],
    "Total target": ["Total target", "إجمالي الهدف"],
    "Transaksi Terbaru": ["Latest Transactions", "أحدث المعاملات"],
    "Transaksi valid": ["Valid transactions", "المعاملات الصالحة"],
    "Transfer antar dompet": ["Transfer between wallets", "تحويل بين المحافظ"],
    "Transfer data ke iPhone / perangkat lain (JSON)": ["Transfer data to iPhone / another device (JSON)", "نقل البيانات إلى iPhone / جهاز آخر (JSON)"],
    "Transfer internal dan transaksi tidak valid dikecualikan.": ["Internal transfers and invalid transactions are excluded.", "يتم استبعاد التحويلات الداخلية والمعاملات غير الصالحة."],
    "Umur (opsional)": ["Age (optional)", "العمر (اختياري)"],
    "Utang Piutang": ["Debts and Receivables", "الديون والمستحقات"],
    "Visualisasi berdasarkan transaksi valid dan perhitungan Financial Engine.": ["Visualizations are based on valid transactions and Financial Engine calculations.", "تعتمد التصورات على المعاملات الصالحة وحسابات المحرك المالي."],
    "Wallet Management": ["Wallet Management", "إدارة المحافظ"],
    "Warna identitas": ["Identity color", "لون الهوية"],
    "Yang bisa dilakukan": ["What you can do", "ما يمكنك فعله"],
    "Kembali ke Menu": ["Back to Menu", "العودة إلى القائمة"],
    "Jenis": ["Type", "النوع"],
    "Umur": ["Age", "العمر"],
    "Jenis kelamin": ["Gender", "الجنس"],
    "Total pemasukan": ["Total income", "إجمالي الدخل"],
    "Total pengeluaran": ["Total expenses", "إجمالي المصروفات"],
    "Aktif": ["Active", "نشط"],
    "Pilih (opsional)": ["Choose (optional)", "اختر (اختياري)"],
    "Laki-laki": ["Male", "ذكر"],
    "Perempuan": ["Female", "أنثى"],
    "Tidak ingin menyebutkan": ["Prefer not to say", "أفضل عدم الإفصاح"],
    "Nama": ["Name", "الاسم"],
    "Nama dompet": ["Wallet name", "اسم المحفظة"],
    "Jenis transaksi": ["Transaction type", "نوع المعاملة"],
    "Sampai tanggal": ["To date", "حتى التاريخ"],
    "Pilih dompet tujuan": ["Choose destination wallet", "اختر محفظة الوجهة"],
    "Surplus / defisit": ["Surplus / deficit", "فائض / عجز"],
    "Kelola": ["Manage", "إدارة"],
    "Terlambat": ["Overdue", "متأخر"],
    "Deskripsi": ["Description", "الوصف"],
    "Nama impian": ["Goal name", "اسم الهدف"],
    "Perbandingan Periode Sebelumnya": ["Previous period comparison", "مقارنة بالفترة السابقة"],
    "Cetak / Simpan PDF": ["Print / Save PDF", "طباعة / حفظ PDF"],
    "Mata uang pelaporan:": ["Reporting currency:", "عملة التقارير:"],
    "Sisa": ["Remaining", "المتبقي"],
    "Dana terkumpul": ["Funds saved", "الأموال المدخرة"],
    "Tenggat": ["Deadline", "الموعد النهائي"],
    "Tambah Progres": ["Add progress", "إضافة تقدم"],
    "Sisa target": ["Target remaining", "المتبقي من الهدف"],
    "Realisasi": ["Actual spending", "الإنفاق الفعلي"],
    "Selamat datang": ["Welcome", "مرحباً"],
    "Masuk untuk melanjutkan ke ruang keuanganmu.": ["Sign in to continue to your finance space.", "سجّل الدخول للمتابعة إلى مساحتك المالية."],
    "Menyiapkan halaman masuk…": ["Preparing sign-in page…", "جارٍ إعداد صفحة تسجيل الدخول…"],
    "Your Ultimate Finance Assistant": ["Your Ultimate Finance Assistant", "مساعدك المالي الشامل"],
    "Mulai konfigurasi": ["Start setup", "ابدأ الإعداد"],
    "LANGKAH 2 DARI 3": ["STEP 2 OF 3", "الخطوة 2 من 3"],
    "Kenali profil Anda": ["Set up your profile", "تعرّف على ملفك الشخصي"],
    "Isi nama Anda. Umur dan jenis kelamin bersifat opsional.": ["Enter your name. Age and gender are optional.", "أدخل اسمك. العمر والجنس اختياريان."],
    "Kembali": ["Back", "رجوع"],
    "Akan datang": ["Upcoming", "قادم"],
    "Ambil Foto (Kamera)": ["Take Photo (Camera)", "التقط صورة (الكاميرا)"],
    "Analisis kondisi": ["Analyze status", "تحليل الحالة"],
    "Anggaran aktif digunakan untuk pemantauan dan Financial Engine.": ["Active budgets are used for monitoring and the Financial Engine.", "تُستخدم الميزانيات النشطة للمتابعة والمحرك المالي."],
    "Anggaran terlampaui": ["Budget exceeded", "تم تجاوز الميزانية"],
    "Anggaran vs Realisasi": ["Budget vs Actual", "الميزانية مقابل الفعلي"],
    "Aset dengan valuasi tersedia": ["Assets with available valuations", "الأصول ذات التقييمات المتاحة"],
    "aset tercatat": ["recorded assets", "أصول مسجلة"],
    "Asisten keuangan dalam satu percakapan.": ["Your finance assistant in one conversation.", "مساعدك المالي في محادثة واحدة."],
    "Atur kategori pemasukan dan pengeluaran.": ["Manage income and expense categories.", "إدارة فئات الدخل والمصروفات."],
    "Backup Data Keuangan": ["Financial Data Backup", "نسخ احتياطي للبيانات المالية"],
    "Backup lengkap (mudah dibaca)": ["Full backup (readable)", "نسخة احتياطية كاملة (قابلة للقراءة)"],
    "Backup lengkap terverifikasi (mudah dibaca)": ["Verified full backup (readable)", "نسخة احتياطية كاملة موثقة (قابلة للقراءة)"],
    "Backup YUFA Finance": ["YUFA Finance backup", "نسخة احتياطية من YUFA Finance"],
    "Batas aktif": ["Active limit", "الحد النشط"],
    "Batas anggaran": ["Budget limit", "حد الميزانية"],
    "Batas pengeluaran": ["Spending limit", "حد الإنفاق"],
    "Bayar bulan ini": ["Paid this month", "المدفوع هذا الشهر"],
    "Belum ada agenda pada tanggal ini.": ["No agenda on this date yet.", "لا توجد مواعيد في هذا التاريخ بعد."],
    "Belum ada aset dengan valuasi tersedia.": ["No assets with available valuations yet.", "لا توجد أصول ذات تقييمات متاحة بعد."],
    "Belum ada aset yang dicatat.": ["No assets recorded yet.", "لم يتم تسجيل أصول بعد."],
    "Belum ada batas pengeluaran harian dari budget yang tersedia.": ["No daily spending limit is available from the current budgets.", "لا يوجد حد إنفاق يومي متاح من الميزانيات الحالية."],
    "Belum ada data untuk periode ini.": ["No data for this period yet.", "لا توجد بيانات لهذه الفترة بعد."],
    "Belum ada dompet tersedia.": ["No wallets available yet.", "لا توجد محافظ متاحة بعد."],
    "Belum ada hari besar yang tercatat pada bulan ini.": ["No observances recorded for this month yet.", "لا توجد مناسبات مسجلة لهذا الشهر بعد."],
    "Belum ada laporan yang tersimpan.": ["No saved reports yet.", "لا توجد تقارير محفوظة بعد."],
    "Belum ada pembayaran untuk tagihan ini.": ["No payments recorded for this bill yet.", "لا توجد مدفوعات مسجلة لهذه الفاتورة بعد."],
    "Belum ada pengeluaran kategori yang dapat dibandingkan.": ["No comparable category expenses yet.", "لا توجد مصروفات فئات قابلة للمقارنة بعد."],
    "Belum ada pengeluaran tercatat.": ["No expenses recorded yet.", "لم يتم تسجيل مصروفات بعد."],
    "Belum ada tagihan aktif mendatang.": ["No upcoming active bills yet.", "لا توجد فواتير نشطة قادمة بعد."],
    "Belum ada transaksi pada periode ini.": ["No transactions in this period yet.", "لا توجد معاملات في هذه الفترة بعد."],
    "Belum disimpan. Data hanya akan berubah setelah Anda mengonfirmasi.": ["Not saved. Data changes only after you confirm.", "لم يتم الحفظ. لن تتغير البيانات إلا بعد تأكيدك."],
    "Beralih cepat ke mode": ["Quickly switch mode", "التبديل السريع بين الأوضاع"],
    "Berdasarkan saldo positif dompet dengan valuasi tersedia.": ["Based on positive wallet balances with available valuations.", "بناءً على أرصدة المحافظ الإيجابية ذات التقييمات المتاحة."],
    "Biaya admin": ["Administrative fee", "الرسوم الإدارية"],
    "Biaya admin (opsional)": ["Administrative fee (optional)", "الرسوم الإدارية (اختياري)"],
    "Biru YUFA": ["YUFA Blue", "أزرق YUFA"],
    "Buat impian keuangan": ["Create a financial goal", "أنشئ هدفاً مالياً"],
    "Buat jadwal kalender": ["Create calendar schedule", "أنشئ موعداً في التقويم"],
    "Bulan anggaran": ["Budget month", "شهر الميزانية"],
    "Catat transaksi dari teks": ["Record transaction from text", "تسجيل معاملة من نص"],
    "Catat utang atau piutang": ["Record a debt or receivable", "تسجيل دين أو مستحق"],
    "Catatan (opsional)": ["Notes (optional)", "ملاحظات (اختياري)"],
    "Coba muat ulang halaman": ["Try reloading the page", "حاول إعادة تحميل الصفحة"],
    "Coba scan lagi": ["Try scanning again", "حاول المسح مرة أخرى"],
    "CSV Transaksi": ["Transaction CSV", "ملف CSV للمعاملات"],
    "Daftar Dompet": ["Wallet List", "قائمة المحافظ"],
    "Dana dialokasikan": ["Funds allocated", "الأموال المخصصة"],
    "Dari tanggal": ["From date", "من التاريخ"],
    "Ekspor berdasarkan rentang tanggal": ["Export by date range", "تصدير حسب نطاق التاريخ"],
    "Ekspor CSV": ["Export CSV", "تصدير CSV"],
    "Estimasi tercapai": ["Estimated completion", "موعد الإنجاز المتوقع"],
    "Ganti Kata Sandi": ["Change Password", "تغيير كلمة المرور"],
    "Gunakan angka atau format nominal Indonesia.": ["Use numbers or the Indonesian amount format.", "استخدم الأرقام أو تنسيق المبالغ الإندونيسي."],
    "Halaman belum berhasil dimuat": ["The page could not be loaded", "تعذر تحميل الصفحة"],
    "Hari pasaran Jawa · agenda pribadi · hari besar": ["Javanese market day · personal agenda · observances", "يوم السوق الجاوي · المواعيد الشخصية · المناسبات"],
    "Integritas saldo": ["Balance integrity", "سلامة الرصيد"],
    "Izin notifikasi browser dan sistem operasi.": ["Browser and operating-system notification permission.", "إذن الإشعارات في المتصفح ونظام التشغيل."],
    "Izinkan notifikasi": ["Allow notifications", "السماح بالإشعارات"],
    "Jatuh tempo pertama": ["First due date", "تاريخ الاستحقاق الأول"],
    "Jenis dompet": ["Wallet type", "نوع المحفظة"],
    "Jumlah dompet": ["Number of wallets", "عدد المحافظ"],
    "Jumlah gram": ["Number of grams", "عدد الغرامات"],
    "Jumlah impian": ["Number of goals", "عدد الأهداف"],
    "Kategori pengeluaran": ["Expense category", "فئة المصروفات"],
    "Kategori Pengeluaran Terbesar": ["Top Expense Category", "أكبر فئة للمصروفات"],
    "Kategori terbesar:": ["Largest category:", "أكبر فئة:"],
    "Kelola jadwal, pembayaran, dan riwayat tagihan rutin.": ["Manage schedules, payments, and recurring-bill history.", "إدارة الجداول والمدفوعات وسجل الفواتير المتكررة."],
    "Kelola pemasukan, pengeluaran, dan transfer antar-dompet.": ["Manage income, expenses, and transfers between wallets.", "إدارة الدخل والمصروفات والتحويلات بين المحافظ."],
    "Kelola target dan alokasi dana tanpa mengubah saldo aset.": ["Manage goals and fund allocations without changing asset balances.", "إدارة الأهداف وتخصيص الأموال دون تغيير أرصدة الأصول."],
    "Kesehatan Keuangan": ["Financial Health", "الصحة المالية"],
    "Keterangan (opsional)": ["Description (optional)", "الوصف (اختياري)"],
    "Komposisi aset saat ini": ["Current asset composition", "تكوين الأصول الحالي"],
    "Koneksi cloud belum terverifikasi. Data keuangan hanya dapat dilihat sampai cloud tersambung.": ["Cloud connection is not verified. Financial data is read-only until the cloud reconnects.", "لم يتم التحقق من اتصال السحابة. بياناتك المالية للعرض فقط حتى إعادة الاتصال."],
    "Masuk dan hubungkan akun sebelum mengubah data keuangan.": ["Sign in and connect your account before changing financial data.", "سجّل الدخول واربط حسابك قبل تعديل البيانات المالية."],
    "Perubahan data tidak valid dan dibatalkan.": ["The data change was invalid and has been cancelled.", "تغيير البيانات غير صالح وتم إلغاؤه."],
    "Gagal memperbarui data aplikasi.": ["Unable to update app data.", "تعذر تحديث بيانات التطبيق."],
    "Perubahan data tidak valid dan tidak diterapkan.": ["The invalid data change was not applied.", "لم يتم تطبيق تغيير البيانات غير الصالح."],
    "Data aplikasi berhasil direset ke pengaturan awal.": ["App data was reset to its initial settings.", "تمت إعادة بيانات التطبيق إلى الإعدادات الأولية."],
    "State direset di memori, tetapi gagal menyimpan ke penyimpanan browser.": ["The state was reset in memory but could not be saved to browser storage.", "تمت إعادة تعيين الحالة في الذاكرة، لكن تعذر حفظها في تخزين المتصفح."],
    "Profil dan pengaturan awal berhasil disimpan serta dikonfirmasi oleh cloud.": ["Profile and initial settings were saved and confirmed by the cloud.", "تم حفظ الملف الشخصي والإعدادات الأولية وتأكيدها من السحابة."],
    "Profil tersimpan pada perangkat ini. Sinkronisasi akun aktif setelah Anda login.": ["Profile saved on this device. Account synchronization will start after you sign in.", "تم حفظ الملف الشخصي على هذا الجهاز. ستبدأ مزامنة الحساب بعد تسجيل الدخول."],
    "Profil tersimpan pada perangkat. Cloud belum mengonfirmasi penyimpanan; perubahan akan tetap dipertahankan dan dicoba kembali.": ["Profile saved on this device. Cloud has not confirmed the save; changes are retained and will be retried.", "تم حفظ الملف الشخصي على هذا الجهاز. لم تؤكد السحابة الحفظ؛ ستظل التغييرات محفوظة وستتم إعادة المحاولة."],
    "State onboarding tidak valid dan tidak diterapkan.": ["The onboarding state is invalid and was not applied.", "حالة الإعداد الأولي غير صالحة ولم يتم تطبيقها."],
    "Dompet tidak ditemukan.": ["Wallet not found.", "لم يتم العثور على المحفظة."],
    "Dompet investasi tidak ditemukan.": ["Investment wallet not found.", "لم يتم العثور على محفظة الاستثمار."],
    "Transaksi investasi tidak ditemukan.": ["Investment transaction not found.", "لم يتم العثور على معاملة الاستثمار."],
    "Dompet berhasil dihapus.": ["Wallet deleted.", "تم حذف المحفظة."],
    "Transaksi tidak ditemukan.": ["Transaction not found.", "لم يتم العثور على المعاملة."],
    "Tambahkan dompet terlebih dahulu.": ["Add a wallet first.", "أضف محفظة أولاً."],
    "State profil diperbarui (autosave dijadwalkan 400 ms).": ["Profile state updated (autosave scheduled).", "تم تحديث حالة الملف الشخصي (تمت جدولة الحفظ التلقائي)."],
    "Data akun dimuat ulang dari cloud.": ["Account data reloaded from the cloud.", "تم إعادة تحميل بيانات الحساب من السحابة."],
    "Nominal berhasil diverifikasi sesuai mata uang yang dipilih.": ["Amount validation succeeded for the selected currency.", "تم التحقق من المبلغ وفقاً للعملة المحددة."],
    "Format input tidak valid. Periksa kembali angka Anda.": ["The input format is invalid. Check the number and try again.", "تنسيق الإدخال غير صالح. تحقق من الرقم وحاول مرة أخرى."],
    "Pengeluaran mendekati batas anggaran harian.": ["Spending is approaching the daily budget limit.", "الإنفاق يقترب من حد الميزانية اليومي."],
    "Tema tampilan tersinkronisasi melalui appState.ui.theme.": ["Display theme synchronized with your account preferences.", "تمت مزامنة سمة العرض مع تفضيلات حسابك."],
    "Contoh notifikasi hapus dengan tombol aksi Undo.": ["Example delete notification with an Undo action.", "مثال على إشعار حذف مع إجراء تراجع."],
    "Callback Undo berhasil dipicu.": ["Undo action was triggered.", "تم تشغيل إجراء التراجع."],
    "Hasil Promise: true (Konfirmasi diterima).": ["Result: true (confirmation accepted).", "النتيجة: true (تم قبول التأكيد)."],
    "Hasil Promise: false (Konfirmasi dibatalkan / ditutup).": ["Result: false (confirmation cancelled or closed).", "النتيجة: false (تم إلغاء التأكيد أو إغلاقه)."],
    "Perubahan berhasil dibatalkan dan dikonfirmasi cloud.": ["The change was reverted and confirmed by the cloud.", "تم التراجع عن التغيير وتأكيد ذلك من السحابة."],
    "Pertanyaan maksimal 1.800 karakter.": ["Questions may contain up to 1,800 characters.", "يجب ألا يتجاوز السؤال 1,800 حرف."],
    "Masukkan deskripsi transaksi terlebih dahulu.": ["Enter a transaction description first.", "أدخل وصف المعاملة أولاً."],
    "Input terlalu panjang.": ["The input is too long.", "الإدخال طويل جداً."],
    "Tidak ditemukan kandidat transaksi. Pisahkan transaksi menggunakan baris atau nomor daftar.": ["No transaction candidates found. Separate transactions using new lines or list numbers.", "لم يتم العثور على معاملات. افصل المعاملات باستخدام أسطر جديدة أو أرقام القوائم."],
    "Draft berhasil dianalisis. Konfirmasi dan periksa sebelum menyimpan.": ["Draft analysis completed. Review and confirm before saving.", "اكتمل تحليل المسودة. راجعها وأكدها قبل الحفظ."],
    "Input belum cukup jelas. Tentukan jenis transaksi dan dompet yang diperlukan, lalu coba lagi.": ["The input is not clear enough. Specify the transaction type and required wallet, then try again.", "الإدخال غير واضح بما يكفي. حدد نوع المعاملة والمحفظة المطلوبة ثم حاول مرة أخرى."],
    "Sesi akun berubah saat analisis berlangsung. Draft lama dibuang demi menjaga privasi.": ["The account session changed during analysis. The previous draft was discarded to protect privacy.", "تغيرت جلسة الحساب أثناء التحليل. تم التخلص من المسودة السابقة لحماية الخصوصية."],
    "AI tidak tersedia; draft dibuat dengan parser lokal. Periksa sebelum menyimpan.": ["AI is unavailable; a draft was created with the local parser. Review it before saving.", "الذكاء الاصطناعي غير متاح؛ تم إنشاء مسودة باستخدام المحلل المحلي. راجعها قبل الحفظ."],
    "Teks belum dapat dipahami. Coba tulis nominal dan keterangan dengan lebih jelas.": ["The text could not be understood. Enter the amount and description more clearly.", "تعذر فهم النص. اكتب المبلغ والوصف بوضوح أكبر."],
    "Struk berhasil dibaca. Periksa Draft Transaksi sebelum menyimpan.": ["Receipt scanned. Review the transaction draft before saving.", "تمت قراءة الإيصال. راجع مسودة المعاملة قبل الحفظ."],
    "Sedang memverifikasi sesi akun. Coba simpan kembali sebentar lagi.": ["Verifying your account session. Try saving again shortly.", "جارٍ التحقق من جلسة الحساب. حاول الحفظ مرة أخرى بعد قليل."],
    "Sesi akun belum dapat diverifikasi. Draft tidak disimpan.": ["The account session could not be verified. The draft was not saved.", "تعذر التحقق من جلسة الحساب. لم يتم حفظ المسودة."],
    "Draft dibersihkan karena akun berubah. Analisis ulang transaksi pada akun aktif.": ["The draft was cleared because the account changed. Analyze the transaction again in the active account.", "تم مسح المسودة بسبب تغيير الحساب. أعد تحليل المعاملة في الحساب النشط."],
    "Pilih minimal satu draft.": ["Select at least one draft.", "حدد مسودة واحدة على الأقل."],
    "Ada draft terpilih yang belum valid.": ["One or more selected drafts are invalid.", "توجد مسودة محددة واحدة أو أكثر غير صالحة."],
    "Koneksi cloud belum terverifikasi. Laporan belum dapat diperbarui.": ["Cloud connection is not verified. Reports cannot be updated yet.", "لم يتم التحقق من اتصال السحابة. لا يمكن تحديث التقارير بعد."],
    "Lembar berbagi terbuka. Pilih “Simpan ke File” untuk menyimpan PDF.": ["The share sheet is open. Choose “Save to Files” to save the PDF.", "قائمة المشاركة مفتوحة. اختر «حفظ في الملفات» لحفظ ملف PDF."],
    "Ekspor dibatalkan. Pratinjau tetap terbuka.": ["Export cancelled. The preview remains open.", "تم إلغاء التصدير. تظل المعاينة مفتوحة."],
    "Berkas PDF dibuat. Periksa Unduhan atau buka berkas lalu pilih Bagikan → Simpan ke File.": ["PDF created. Check Downloads, or open the file and choose Share → Save to Files.", "تم إنشاء ملف PDF. تحقق من التنزيلات أو افتح الملف واختر مشاركة ← حفظ في الملفات."],
    "Izin notifikasi aktif. Notifikasi agenda, efek suara, dan getaran diaktifkan otomatis.": ["Notification permission is active. Agenda notifications, sounds, and vibration are enabled automatically.", "إذن الإشعارات نشط. تم تفعيل إشعارات المواعيد والمؤثرات الصوتية والاهتزاز تلقائياً."],
    "Browser gagal meminta izin notifikasi.": ["The browser could not request notification permission.", "تعذر على المتصفح طلب إذن الإشعارات."],
    "Transfer gagal, data tidak valid.": ["Transfer failed because the data is invalid.", "فشل التحويل لأن البيانات غير صالحة."],
    "Export gagal, data tidak valid.": ["Export failed because the data is invalid.", "فشل التصدير لأن البيانات غير صالحة."],
    "Backup cloud terverifikasi siap diunduh.": ["Verified cloud backup is ready to download.", "النسخة الاحتياطية الموثقة من السحابة جاهزة للتنزيل."],
    "Backup terverifikasi gagal. Data aplikasi tidak diubah.": ["Verified backup failed. App data was not changed.", "فشل التحقق من النسخة الاحتياطية. لم تتغير بيانات التطبيق."],
    "Import gagal validasi. Data aktif tidak berubah.": ["Import validation failed. Active data was not changed.", "فشل التحقق من الاستيراد. لم تتغير البيانات النشطة."],
    "Backup berhasil dipulihkan.": ["Backup restored successfully.", "تمت استعادة النسخة الاحتياطية بنجاح."],
    "Belum berhasil keluar dari akun.": ["Sign-out has not completed.", "لم تكتمل عملية تسجيل الخروج."],
    "Profil berhasil diperbarui dan disinkronkan.": ["Profile updated and synchronized.", "تم تحديث الملف الشخصي ومزامنته."],
    "Kata sandi berhasil diubah setelah verifikasi akun.": ["Password changed after account verification.", "تم تغيير كلمة المرور بعد التحقق من الحساب."],
    "Impian tidak ditemukan.": ["Goal not found.", "لم يتم العثور على الهدف."],
    "Progres impian diperbarui. Saldo dompet tetap tidak berubah.": ["Goal progress updated. Wallet balances remain unchanged.", "تم تحديث تقدم الهدف. لم تتغير أرصدة المحافظ."],
    "Impian berhasil dihapus.": ["Goal deleted.", "تم حذف الهدف."],
    "Anggaran tidak ditemukan.": ["Budget not found.", "لم يتم العثور على الميزانية."],
    "Anggaran diaktifkan kembali.": ["Budget reactivated.", "تمت إعادة تفعيل الميزانية."],
    "Anggaran berhasil diarsipkan.": ["Budget archived.", "تمت أرشفة الميزانية."],
    "Anggaran berhasil dihapus.": ["Budget deleted.", "تم حذف الميزانية."],
    "Tagihan diaktifkan.": ["Bill activated.", "تم تفعيل الفاتورة."],
    "Tagihan tidak ditemukan.": ["Bill not found.", "لم يتم العثور على الفاتورة."],
    "Tambahkan dompet terlebih dahulu sebelum membuat tagihan.": ["Add a wallet before creating a bill.", "أضف محفظة قبل إنشاء فاتورة."],
    "Tagihan tidak aktif.": ["This bill is inactive.", "هذه الفاتورة غير نشطة."],
    "Pembayaran tagihan berhasil dicatat.": ["Bill payment recorded.", "تم تسجيل دفع الفاتورة."],
    "Tagihan dihapus. Transaksi historis tetap dipertahankan.": ["Bill deleted. Historical transactions are preserved.", "تم حذف الفاتورة. تم الاحتفاظ بالمعاملات السابقة."],
    "Nasional": ["National","وطنية"],
    "Internasional": ["International","دولية"],
    "Islam": ["Islamic","إسلامية"],
    "Kalender peringatan tahunan": ["Annual observance calendar","تقويم المناسبات السنوية"],
    "Peringatan tahunan": ["Annual observance","مناسبة سنوية"],
    "Tanggal Hijriah perkiraan": ["Estimated Hijri date","تاريخ هجري تقديري"],
    "Tahun Baru Masehi": ["New Year's Day","رأس السنة الميلادية"],
    "Hari Gizi Nasional": ["National Nutrition Day","اليوم الوطني للتغذية"],
    "Hari Pers Nasional": ["National Press Day","يوم الصحافة الوطني"],
    "Hari Bahasa Ibu Internasional": ["International Mother Language Day","اليوم الدولي للغة الأم"],
    "Hari Perempuan Internasional": ["International Women's Day","اليوم الدولي للمرأة"],
    "Hari Kebahagiaan Internasional": ["International Day of Happiness","اليوم الدولي للسعادة"],
    "Hari Hutan Sedunia": ["International Day of Forests","اليوم الدولي للغابات"],
    "Hari Air Sedunia": ["World Water Day","اليوم العالمي للمياه"],
    "Hari Kartini": ["Kartini Day","يوم كارتيني"],
    "Hari Bumi": ["Earth Day","يوم الأرض"],
    "Hari Buku Sedunia": ["World Book Day","اليوم العالمي للكتاب"],
    "Hari Buruh Internasional": ["International Workers' Day","عيد العمال العالمي"],
    "Hari Pendidikan Nasional": ["National Education Day","اليوم الوطني للتعليم"],
    "Hari Kebangkitan Nasional": ["National Awakening Day","يوم النهضة الوطنية"],
    "Hari Dialog dan Keberagaman Budaya": ["World Day for Cultural Diversity for Dialogue and Development","اليوم العالمي للحوار والتنوع الثقافي"],
    "Hari Lahir Pancasila": ["Pancasila Day","يوم بانشاسيلا"],
    "Hari Lingkungan Hidup Sedunia": ["World Environment Day","اليوم العالمي للبيئة"],
    "Hari Laut Sedunia": ["World Oceans Day","اليوم العالمي للمحيطات"],
    "Hari Penanggulangan Degradasi Lahan": ["World Day to Combat Desertification and Drought","اليوم العالمي لمكافحة التصحر والجفاف"],
    "Hari Anak Nasional": ["National Children's Day","يوم الطفل الوطني"],
    "Hari Veteran Nasional": ["National Veterans Day","يوم المحاربين القدامى الوطني"],
    "Hari Pramuka": ["Scout Day","يوم الكشافة"],
    "Hari Kemerdekaan Republik Indonesia": ["Indonesian Independence Day","عيد استقلال إندونيسيا"],
    "Hari Konstitusi Republik Indonesia": ["Constitution Day of Indonesia","يوم دستور إندونيسيا"],
    "Hari Aksara Internasional": ["International Literacy Day","اليوم الدولي لمحو الأمية"],
    "Hari Perdamaian Internasional": ["International Day of Peace","اليوم الدولي للسلام"],
    "Hari Kesaktian Pancasila": ["Pancasila Sanctity Day","يوم قدسية بانشاسيلا"],
    "Hari Batik Nasional": ["National Batik Day","يوم الباتيك الوطني"],
    "Hari Tentara Nasional Indonesia": ["Indonesian National Armed Forces Day","يوم القوات المسلحة الوطنية الإندونيسية"],
    "Hari Santri Nasional": ["National Santri Day","يوم السانتري الوطني"],
    "Hari Sumpah Pemuda": ["Youth Pledge Day","يوم قسم الشباب"],
    "Hari Pahlawan": ["Heroes' Day","يوم الأبطال"],
    "Hari Ayah Nasional": ["National Father's Day","عيد الأب الوطني"],
    "Hari Guru Nasional": ["National Teachers' Day","يوم المعلم الوطني"],
    "Hari AIDS Sedunia": ["World AIDS Day","اليوم العالمي للإيدز"],
    "Hari Hak Asasi Manusia": ["Human Rights Day","يوم حقوق الإنسان"],
    "Hari Ibu": ["Mother's Day","عيد الأم"],
    "Hari Natal": ["Christmas Day","عيد الميلاد"],
    "Hari Ibu Internasional": ["International Mother's Day","عيد الأم العالمي"],
    "Hari Ayah Internasional": ["International Father's Day","عيد الأب العالمي"],
    "Tahun Baru Islam": ["Islamic New Year","رأس السنة الهجرية"],
    "Hari Asyura": ["Day of Ashura","يوم عاشوراء"],
    "Maulid Nabi Muhammad SAW": ["Prophet Muhammad's Birthday","المولد النبوي الشريف"],
    "Isra Mikraj": ["Isra and Mi'raj","الإسراء والمعراج"],
    "Nisfu Syakban": ["Mid-Sha'ban","ليلة النصف من شعبان"],
    "Awal Ramadan": ["Start of Ramadan","بداية شهر رمضان"],
    "Nuzulul Quran": ["Qur'an Revelation Commemoration","ذكرى نزول القرآن"],
    "Idulfitri": ["Eid al-Fitr","عيد الفطر"],
    "Iduladha": ["Eid al-Adha","عيد الأضحى"],
    "Edit agenda": ["Edit agenda","تعديل الموعد"],
    "Contoh: Rapat, belajar, janji temu": ["Example: Meeting, study, appointment","مثال: اجتماع، دراسة، موعد"],
    "Catatan agenda": ["Agenda note","ملاحظة الموعد"],
    "Kalender Masehi & Hijriah": ["Gregorian & Hijri Calendar","التقويم الميلادي والهجري"],
    "Agenda ditambahkan": ["Agenda added","تمت إضافة الموعد"],
    "Agenda diperbarui": ["Agenda updated","تم تحديث الموعد"],
    "Agenda dihapus": ["Agenda deleted","تم حذف الموعد"],
    "Agenda dihapus:": ["Agenda deleted:","تم حذف الموعد:"],
    "Agenda ditambahkan:": ["Agenda added:","تمت إضافة الموعد:"],
    "Agenda diperbarui:": ["Agenda updated:","تم تحديث الموعد:"],
  });
      "Dibuat:": ["Created:","تاريخ الإنشاء:"],
    "Versi aplikasi": ["App version","إصدار التطبيق"],
    "Setiap nominal di bawah ditampilkan menggunakan mata uang asal dompet atau catatannya.": ["Each amount below is shown in the original currency of its wallet or record.","يُعرض كل مبلغ أدناه بعملة المحفظة أو السجل الأصلية."],
    "Dokumen ini menampilkan data dalam bentuk yang dapat dibaca. Simpan file HTML ini untuk melihat atau memulihkan data melalui menu Restore YUFA Finance.": ["This document presents the data in a readable format. Save this HTML file to view or restore data through the YUFA Finance Restore menu.","يعرض هذا المستند البيانات بصيغة مقروءة. احفظ ملف HTML هذا لعرض البيانات أو استعادتها من قائمة الاستعادة في YUFA Finance."],
    "Nama/kategori": ["Name/category","الاسم/الفئة"],
    "Periode": ["Period","الفترة"],
    "Status": ["Status","الحالة"],
    "Target": ["Target","الهدف"],
    "Terkumpul": ["Saved","المبلغ المدخر"],
    "Backup ini mencakup data aplikasi yang tercatat pada saat file dibuat. Data pemulihan disimpan di dalam file dan tidak ditampilkan sebagai kode pada halaman dokumen.": ["This backup includes application data recorded when the file was created. Recovery data is stored inside the file and is not displayed as code on this document page.","تتضمن هذه النسخة الاحتياطية بيانات التطبيق المسجلة وقت إنشاء الملف. تُخزَّن بيانات الاستعادة داخل الملف ولا تُعرض على هذه الصفحة على هيئة تعليمات برمجية."],
    "Belum ada transaksi.": ["No transactions yet.","لا توجد معاملات بعد."],
    "Belum ada dompet.": ["No wallets yet.","لا توجد محافظ بعد."],
    "Belum ada anggaran.": ["No budgets yet.","لا توجد ميزانيات بعد."],
    "Belum ada tagihan.": ["No bills yet.","لا توجد فواتير بعد."],
    "Belum ada impian.": ["No goals yet.","لا توجد أهداف بعد."],
    "Nonaktif": ["Inactive","غير نشط"],
    "Tunai": ["Cash","نقد"],
    "Dompet Digital": ["E-wallet","محفظة إلكترونية"],
    "Lainnya": ["Other","أخرى"],
    "Financial Review": ["Financial Review","المراجعة المالية"],
    "Total laporan ditahan karena": ["The report total is withheld because","تم حجب إجمالي التقرير بسبب"],
    "transaksi/biaya belum memiliki snapshot kurs historis yang valid. Rincian di bawah tetap menampilkan nominal asli dan mata uangnya.": ["transactions/fees do not have a valid historical exchange-rate snapshot. The details below still show original amounts and currencies.","لا تتوفر للمعاملات/الرسوم لقطة سعر صرف تاريخية صالحة. وتظل التفاصيل أدناه تعرض المبالغ والعملات الأصلية."],
    "Aktivitas asli per mata uang:": ["Original activity by currency:","النشاط الأصلي حسب العملة:"],
    "masuk /": ["income /","دخل /"],
    "keluar": ["outflow","مصروف"],
    "transaksi ·": ["transactions ·","معاملات ·"],
    "pemasukan ·": ["income ·","دخل ·"],
    "pengeluaran": ["expenses","المصروفات"],
    "Saving Rate": ["Savings Rate","معدل الادخار"],
    "Dibuat otomatis oleh YUFA Finance pada": ["Automatically generated by YUFA Finance on","تم إنشاؤه تلقائياً بواسطة YUFA Finance في"],
    "Laporan ini bersifat informatif, bukan nasihat keuangan profesional.": ["This report is for informational purposes and is not professional financial advice.","هذا التقرير لأغراض معلوماتية ولا يُعد نصيحة مالية مهنية."],
    "Belum ada transaksi yang dapat ditampilkan.": ["There are no transactions to display.","لا توجد معاملات لعرضها."],
    "transaksi": ["transactions","معاملات"],
    "pemasukan": ["income","الدخل"],
    "Total Pemasukan": ["Total Income","إجمالي الدخل"],
    "Total Pengeluaran": ["Total Expenses","إجمالي المصروفات"],
    "Surplus / Defisit": ["Surplus / Deficit","الفائض / العجز"],
    "Mingguan": ["Weekly","أسبوعي"],
    "Bulanan": ["Monthly","شهري"],
    "Tahunan": ["Yearly","سنوي"],
    "Rentang Manual": ["Custom Range","نطاق مخصص"],
    "Dompet tidak diketahui": ["Unknown wallet","محفظة غير معروفة"],
    "Rentang ini menghasilkan surplus.": ["This period generated a surplus.","حققت هذه الفترة فائضاً."],
    "Pengeluaran pada rentang ini lebih besar daripada pemasukan.": ["Expenses exceeded income during this period.","تجاوزت المصروفات الدخل خلال هذه الفترة."],
    "Konsolidasi laporan ditahan karena sebagian transaksi tidak memiliki snapshot kurs historis yang valid.": ["Report consolidation is withheld because some transactions do not have a valid historical exchange-rate snapshot.","تم حجب تجميع التقرير لأن بعض المعاملات لا تتوفر لها لقطة سعر صرف تاريخية صالحة."],
    "Evaluasi pengeluaran yang dapat dikurangi agar arus kas kembali positif.": ["Review expenses that can be reduced to restore positive cash flow.","راجع المصروفات التي يمكن تقليلها لاستعادة التدفق النقدي الإيجابي."],
    "Perhatikan kategori pengeluaran terbesar: ": ["Review the largest spending category: ","راجع فئة الإنفاق الأكبر: "],
    "Pertimbangkan mengalokasikan surplus untuk tabungan, dana darurat, atau target prioritas.": ["Consider allocating the surplus to savings, an emergency fund, or priority goals.","فكّر في تخصيص الفائض للادخار أو صندوق الطوارئ أو الأهداف ذات الأولوية."],
    "Tidak ada transaksi valid pada rentang tanggal yang dipilih.": ["There are no valid transactions in the selected date range.","لا توجد معاملات صالحة ضمن النطاق الزمني المحدد."],
    "Lengkapi snapshot kurs historis yang valid. Nominal asli transaksi tidak diubah.": ["Complete a valid historical exchange-rate snapshot. Original transaction amounts are unchanged.","استكمل لقطة سعر صرف تاريخية صالحة. لم تتغير المبالغ الأصلية للمعاملات."],
    "Transaksi tidak memiliki snapshot kurs historis yang valid. Nominal asli tetap ditampilkan.": ["The transaction does not have a valid historical exchange-rate snapshot. The original amount is still displayed.","لا تتوفر للمعاملة لقطة سعر صرف تاريخية صالحة. وسيظل المبلغ الأصلي معروضاً."],
    "Total laporan ditahan karena sebagian konversi historis belum lengkap.": ["The report total is withheld because some historical conversions are incomplete.","تم حجب إجمالي التقرير لأن بعض التحويلات التاريخية غير مكتملة."],
const STATIC_TEXT_PREFIX = Object.freeze({
    "Email verifikasi belum dapat dikirim: ": ["Verification email could not be sent: ","تعذّر إرسال رسالة تأكيد البريد الإلكتروني: "],
    "Login gagal: ": ["Sign-in failed: ","تعذّر تسجيل الدخول: "],
    "Permintaan reset belum berhasil: ": ["Password reset request failed: ","فشل طلب إعادة تعيين كلمة المرور: "],
    "Pendaftaran sesi perangkat gagal [": ["Device session registration failed [","فشل تسجيل جلسة الجهاز ["],
    "Pemeriksaan gagal: ": ["Check failed: ","فشل التحقق: "],
    "Pemulihan cloud gagal pada tahap ": ["Cloud recovery failed at stage ","فشل استرداد بيانات السحابة في المرحلة "],
    "Pemulihan gagal pada tahap ": ["Recovery failed at stage ","فشل الاسترداد في المرحلة "],
    "Tindakan admin berhasil: ": ["Admin action succeeded: ","نجح إجراء المسؤول: "],
    "Tindakan admin gagal: ": ["Admin action failed: ","فشل إجراء المسؤول: "],
    "Pemulihan belum berhasil pada tahap auth/session [": ["Recovery could not be completed during auth/session [","تعذّرت الاستعادة أثناء مرحلة المصادقة/الجلسة ["],
    "Sesi akun pada perangkat ini tidak valid atau kedaluwarsa. Masuk kembali, lalu ulangi pemulihan. (": ["The account session on this device is invalid or expired. Sign in again, then retry recovery. (","جلسة الحساب على هذا الجهاز غير صالحة أو منتهية. سجّل الدخول مجدداً ثم أعد محاولة الاستعادة. ("],
    "Perangkat gagal menjangkau layanan Supabase setelah percobaan ulang. Periksa koneksi, DNS, atau pemblokiran jaringan. Detail:": ["The device could not reach Supabase after retrying. Check the connection, DNS, or network blocking. Details:","تعذّر على الجهاز الوصول إلى Supabase بعد إعادة المحاولة. تحقق من الاتصال وDNS وحظر الشبكة. التفاصيل:"],
    "Supabase mengembalikan kesalahan saat membaca data cloud. Periksa sesi dan izin SELECT/RLS. Detail:": ["Supabase returned an error while reading cloud data. Check the session and SELECT/RLS permissions. Details:","أعاد Supabase خطأ أثناء قراءة بيانات السحابة. تحقق من الجلسة وأذونات SELECT/RLS. التفاصيل:"],
    "Supabase menolak penyimpanan data. Periksa izin RPC/INSERT/UPDATE dan RLS. Detail:": ["Supabase rejected the data save. Check RPC/INSERT/UPDATE permissions and RLS. Details:","رفض Supabase حفظ البيانات. تحقق من أذونات RPC/INSERT/UPDATE وRLS. التفاصيل:"],
    "Sinkronisasi gagal [": ["Synchronization failed [","فشلت المزامنة ["],
    "Pemeriksaan snapshot cloud gagal [": ["Cloud snapshot check failed [","فشل التحقق من لقطة السحابة ["],
    "Perubahan berhasil disimpan dan dikonfirmasi oleh cloud. Revisi:": ["Changes saved and confirmed by the cloud. Revision:","تم حفظ التغييرات وتأكيدها من السحابة. المراجعة:"],
    "Pemulihan cloud gagal pada tahap": ["Cloud recovery failed at stage","فشلت استعادة السحابة في المرحلة"],
    "Pemulihan gagal pada tahap": ["Recovery failed at stage","فشلت الاستعادة في المرحلة"],
    "Login gagal:": ["Sign-in failed:","تعذّر تسجيل الدخول:"],
    "Pemeriksaan gagal:": ["Check failed:","فشل التحقق:"],
    "Perhatikan kategori pengeluaran terbesar: ": ["Review the largest spending category: ","راجع فئة الإنفاق الأكبر: "],
  });

  const staticTextOriginals = new WeakMap();
  const staticAttributeOriginals = new WeakMap();
  const STATIC_TRANSLATABLE_ATTRIBUTES = Object.freeze(['placeholder','title','aria-label']);

  const MESSAGES = Object.freeze({
    id: {
      heading: 'Preferensi Internasional',
      description: 'Atur bahasa, wilayah, dan zona waktu akun secara terpisah.',
      language: 'Bahasa aplikasi',
      baseCurrency: 'Mata uang dasar akun',
      reportingCurrency: 'Mata uang laporan',
      reportingCurrencyHint: 'Digunakan untuk mengonsolidasikan laporan. Transaksi lama tanpa snapshot kurs yang cocok akan ditandai belum lengkap; histori tidak diubah.',
      wealthCurrency: 'Mata uang tampilan kekayaan',
      baseCurrencyLocked: 'Mata uang dasar dikunci karena akun sudah memiliki saldo atau histori. Gunakan mata uang tampilan untuk mengubah cara melihat kekayaan.',
      wealthCurrencyHint: 'Hanya mengubah tampilan. Nominal asli dompet dan transaksi tidak berubah.',
      country: 'Negara atau wilayah',
      countryHint: 'Contoh: Indonesia, Morocco, Egypt',
      timezoneMode: 'Zona waktu',
      auto: 'Otomatis mengikuti perangkat',
      manual: 'Pilih secara manual',
      timezoneSearch: 'Cari kota, negara, atau zona waktu',
      timezoneNotFound: 'Tidak ada hasil zona waktu. Preferensi tersimpan belum diubah.',
      manualTimeZoneRequired: 'Pilih zona waktu dari hasil pencarian sebelum menyimpan.',
      countrySuggestion: 'Rekomendasi wilayah',
      useCountryRecommendation: 'Gunakan rekomendasi ini',
      countryRecommendationDetail: 'Kota: {city} · Zona waktu: {timeZone} · Mata uang: {currency}',
      countryRecommendationApplied: 'Rekomendasi dimuat. Periksa pilihan lalu simpan preferensi.',
      sfaGreetingNamed: 'Halo, {name}! Ada yang bisa saya bantu hari ini?',
      sfaGreetingFallback: 'Halo! Ada yang ingin kamu bahas hari ini?',
      confirmSignOut: 'Apakah Anda yakin ingin keluar dari akun ini? Data keuangan tidak akan dihapus.',
      timezone: 'Zona waktu aktif',
      preview: 'Waktu lokal saat ini',
      save: 'Simpan preferensi',
      saving: 'Menyimpan…',
      saved: 'Preferensi tersimpan dan diverifikasi di cloud.',
      localSaved: 'Tersimpan pada perangkat. Sinkronisasi cloud belum terkonfirmasi.',
      saveFailed: 'Preferensi tidak dapat disimpan. Data sebelumnya dipertahankan.',
      converter: 'Kurs Mata Uang',
      converterDescription: 'Konversi berdasarkan kurs publik terakhir yang berhasil diambil. Bukan kurs real-time.',
      amount: 'Nominal',
      from: 'Dari',
      to: 'Ke',
      convert: 'Konversi',
      converting: 'Memuat kurs…',
      result: 'Hasil konversi',
      rate: 'Kurs yang digunakan',
      fresh: 'Data kurs diperbarui dari sumber.',
      cached: 'Menggunakan data kurs cache.',
      stale: 'Data kurs cache sudah melewati batas kesegaran 24 jam.',
      sourceStale: 'Sumber kurs mengembalikan data yang lebih lama dari batas kesegaran 24 jam. Konversi hanya bersifat indikatif.',
      sourceStaleShort: 'data sumber kurs yang melewati batas kesegaran',
      unavailable: 'Sumber kurs tidak tersedia dan belum ada cache yang dapat digunakan.',
      updated: 'Pembaruan sumber',
      source: 'Sumber',
      noResult: 'Masukkan nominal dan pilih mata uang untuk melakukan konversi.',
      invalidAmount: 'Nominal tidak valid untuk mata uang yang dipilih.',
      rateUnavailable: 'Kurs untuk pasangan mata uang ini belum tersedia.',
      technicalZone: 'Zona waktu',
      technicalCurrency: 'Kode mata uang',
      openCurrencyRates: 'Buka halaman Kurs Mata Uang',
      navigationUnavailable: 'Navigasi tidak tersedia.',
      investmentWalletRequired: 'Tambahkan dompet tunai atau bank dengan mata uang {currency} untuk mencatat transaksi aset ini.',
      recorded: 'dicatat',
      modified: 'diperbarui',
      transactionRecorded: 'Transaksi dicatat',
      transactionUpdated: 'Transaksi diperbarui',
      transactionDeleted: 'Transaksi dihapus',
      balanceUpdated: 'saldo diperbarui',
      income: 'Pemasukan',
      expense: 'Pengeluaran',
      walletTransfer: 'Transfer antar dompet',
      received: 'Diterima',
      fee: 'Biaya',
      noteLabel: 'Keterangan',
      withoutNote: 'Tanpa keterangan',
      dateLabel: 'Tanggal',
      sourceLabel: 'Sumber',
      fromLabel: 'Dari',
      toLabel: 'Ke',
      walletLabel: 'Dompet',
      pdfCreationFailed: 'PDF gagal dibuat: {detail}',
      restoreFailed: 'Restore gagal: {detail}',
      agendaAdded: 'Agenda ditambahkan',
      agendaUpdated: 'Agenda diperbarui',
      agendaDeleted: 'Agenda dihapus',
      atTime: 'pukul',
      healthPraiseStarted: "Bagus, Anda sudah mulai membangun kebiasaan mencatat dan memantau keuangan.",
      healthPraiseLogged: "Bagus! Anda sudah mencatat {count} aktivitas keuangan sejak pencatatan pertama; seluruh riwayat ini menjadi dasar analisis.",
      healthPraisePositive: "Hebat! Akumulasi arus kas sepanjang riwayat yang tercatat positif. Pertahankan pencatatan yang konsisten.",
      healthPraiseExpenseOnly: "Terima kasih sudah mencatat pengeluaran dengan tertib; data ini menjadi langkah awal untuk mengendalikan arus kas.",
      healthTipCompleteRecords: "Lengkapi catatan pemasukan, pengeluaran, anggaran, dan tagihan agar analisis kesehatan keuangan semakin akurat.",
      healthInitialHeadline: "Skor awal 50/100 ditampilkan.",
      healthInitialMessage: "Belum ada indikator yang dapat dinilai. Angka ini adalah skor awal, bukan kesimpulan kondisi keuangan. Tambahkan transaksi, anggaran, atau tagihan agar penilaian menjadi terukur.",
      healthAdviceRecord: "Catat pemasukan dan pengeluaran yang benar-benar terjadi.",
      healthAdviceBudgetBills: "Tambahkan anggaran dan tagihan bila relevan.",
      healthSavingsNegative: "Akumulasi pengeluaran sepanjang riwayat lebih besar daripada pemasukan. Tinjau pola transaksi dan kebutuhan yang dapat diatur kembali.",
      healthSavingsLow: "Rasio surplus sepanjang riwayat masih terbatas. Pertimbangkan alokasi tabungan yang kecil dan realistis setiap menerima pemasukan.",
      healthSavingsPositive: "Pertahankan arus kas positif dan alokasikan tabungan secara konsisten.",
      healthBudgetExceeded: "Realisasi pengeluaran telah melampaui anggaran. Evaluasi kategori dengan pemakaian terbesar.",
      healthBudgetNear: "Sebagian besar anggaran telah terpakai. Pantau sisa batas sebelum belanja non-prioritas.",
      healthBudgetGood: "Pengeluaran masih terjaga dalam batas anggaran; lanjutkan pencatatan.",
      healthBudgetMissing: "Belum ada anggaran aktif bulan ini. Buat batas pada kategori kebutuhan utama.",
      healthBillsOverdue: "Ada {count} tagihan aktif yang terlambat. Atur prioritas pembayarannya.",
      healthBillsClear: "Bagus, tidak ada tagihan aktif yang terlambat berdasarkan data tercatat.",
      healthTopCategory: "Kategori {category} menjadi pengeluaran terbesar sepanjang riwayat ({amount}). Tinjau pola kategori ini dan tetapkan batas realistis.",
      healthNoHistoricalSnapshot: "Kategori pengeluaran tidak dibandingkan karena sebagian transaksi belum memiliki snapshot kurs historis yang valid.",
      healthTransfersCount: "Anda mencatat {count} transfer antar-dompet sepanjang riwayat. Transfer internal bukan pemasukan atau pengeluaran baru, kecuali biaya adminnya.",
      healthDreamsCount: "Anda memiliki {count} impian aktif. Sisihkan alokasi bertahap sesuai kemampuan tanpa mengganggu kebutuhan rutin.",
      healthWalletCount: "Saldo tersebar di {count} dompet. Periksa saldo aktual setiap dompet secara berkala.",
      healthIncomeCount: "Dari {count} transaksi pemasukan sepanjang riwayat, evaluasi pembagian untuk kebutuhan, tabungan, dan tujuan keuangan.",
      healthEmergencyFund: "Bangun dana darurat secara bertahap sesuai pengeluaran dan kemampuan pribadi.",
      healthHeadlineHigh: "Pertahankan kebiasaan finansial yang baik.",
      healthHeadlineMedium: "Fondasi keuangan cukup baik; terus rapikan kebiasaan.",
      healthHeadlineLow: "Langkah kecil yang konsisten dapat memperkuat kondisi keuangan.",
      healthOverallMessage: "Analisis memakai seluruh riwayat transaksi yang tersedia sejak pencatatan pertama, ditambah kondisi aset, anggaran bulan berjalan, dan tagihan aktif.",
      relativeToday: 'Hari ini',
      relativeYesterday: 'Kemarin',
      relativeTomorrow: 'Besok',
      defaultAgenda: 'Agenda'
    },
    en: {
      heading: 'International Preferences',
      description: 'Set the account language, region, and time zone independently.',
      language: 'Application language',
      baseCurrency: 'Account base currency',
      reportingCurrency: 'Reporting currency',
      reportingCurrencyHint: 'Used to consolidate reports. Older transactions without a matching FX snapshot remain incomplete; history is never rewritten.',
      wealthCurrency: 'Wealth display currency',
      baseCurrencyLocked: 'The base currency is locked because this account already has balances or transaction history. Use the display currency to change how wealth is shown.',
      wealthCurrencyHint: 'Display only. Original wallet and transaction amounts are not changed.',
      country: 'Country or region',
      countryHint: 'Example: Indonesia, Morocco, Egypt',
      timezoneMode: 'Time zone',
      auto: 'Automatically follow device',
      manual: 'Choose manually',
      timezoneSearch: 'Search city, country, or time zone',
      timezoneNotFound: 'No time zone matches this search. Your saved preference has not changed.',
      manualTimeZoneRequired: 'Choose a time zone from the results before saving.',
      countrySuggestion: 'Regional recommendation',
      useCountryRecommendation: 'Use this recommendation',
      countryRecommendationDetail: 'City: {city} · Time zone: {timeZone} · Currency: {currency}',
      countryRecommendationApplied: 'Recommendations loaded. Review your choices and save your preferences.',
      sfaGreetingNamed: 'Hello, {name}! How can I help you today?',
      sfaGreetingFallback: 'Hello! What would you like to discuss today?',
      confirmSignOut: 'Are you sure you want to sign out? Your financial data will not be deleted.',
      timezone: 'Active time zone',
      preview: 'Current local time',
      save: 'Save preferences',
      saving: 'Saving…',
      saved: 'Preferences saved and verified in the cloud.',
      localSaved: 'Saved on this device. Cloud synchronization is not confirmed.',
      saveFailed: 'Preferences could not be saved. Previous values were preserved.',
      converter: 'Currency Exchange',
      converterDescription: 'Conversion uses the latest successfully retrieved public rates. Rates are not real-time.',
      amount: 'Amount',
      from: 'From',
      to: 'To',
      convert: 'Convert',
      converting: 'Loading rates…',
      result: 'Converted amount',
      rate: 'Applied exchange rate',
      fresh: 'Rates were refreshed from the provider.',
      cached: 'Using cached exchange rates.',
      stale: 'Cached rates are older than the 24-hour freshness window.',
      sourceStale: 'The provider returned rates older than the 24-hour freshness window. Treat conversions as indicative only.',
      sourceStaleShort: 'provider data older than the freshness window',
      unavailable: 'Rate provider is unavailable and no usable cache exists.',
      updated: 'Provider update',
      source: 'Source',
      noResult: 'Enter an amount and choose currencies to convert.',
      invalidAmount: 'The amount is invalid for the selected currency.',
      rateUnavailable: 'The exchange rate for this currency pair is not available.',
      technicalZone: 'Time zone',
      technicalCurrency: 'Currency code',
      openCurrencyRates: 'Open Currency Exchange page',
      navigationUnavailable: 'Navigation is unavailable.',
      investmentWalletRequired: 'Add a cash or bank wallet in {currency} to record this asset transaction.',
      recorded: 'recorded',
      modified: 'updated',
      transactionRecorded: 'Transaction recorded',
      transactionUpdated: 'Transaction updated',
      transactionDeleted: 'Transaction deleted',
      balanceUpdated: 'balance updated',
      income: 'Income',
      expense: 'Expense',
      walletTransfer: 'Wallet transfer',
      received: 'Received',
      fee: 'Fee',
      noteLabel: 'Description',
      withoutNote: 'No description',
      dateLabel: 'Date',
      sourceLabel: 'Source',
      fromLabel: 'From',
      toLabel: 'To',
      walletLabel: 'Wallet',
      pdfCreationFailed: 'PDF could not be created: {detail}',
      restoreFailed: 'Restore failed: {detail}',
      agendaAdded: 'Agenda added',
      agendaUpdated: 'Agenda updated',
      agendaDeleted: 'Agenda deleted',
      atTime: 'at',
      healthPraiseStarted: "Good work. You have started building a habit of recording and monitoring your finances.",
      healthPraiseLogged: "Good work! You have recorded {count} financial activities since your first entry; this history forms the basis of the analysis.",
      healthPraisePositive: "Excellent! Your recorded cash flow is positive over the full history. Keep recording consistently.",
      healthPraiseExpenseOnly: "Thank you for keeping expense records. This is a useful first step toward managing cash flow.",
      healthTipCompleteRecords: "Complete your income, expense, budget, and bill records to make the financial health analysis more accurate.",
      healthInitialHeadline: "An initial score of 50/100 is displayed.",
      healthInitialMessage: "There are not enough indicators to assess yet. This is an initial score, not a conclusion about your financial position. Add transactions, budgets, or bills to make the assessment measurable.",
      healthAdviceRecord: "Record income and expenses that actually occurred.",
      healthAdviceBudgetBills: "Add budgets and bills where relevant.",
      healthSavingsNegative: "Recorded expenses over the full history exceed income. Review transaction patterns and expenses that may be adjusted.",
      healthSavingsLow: "The surplus ratio over the recorded history is still limited. Consider setting aside a small, realistic amount whenever you receive income.",
      healthSavingsPositive: "Maintain positive cash flow and allocate savings consistently.",
      healthBudgetExceeded: "Actual spending has exceeded the budget. Review the categories with the highest usage.",
      healthBudgetNear: "Most of the budget has been used. Monitor the remaining limit before non-essential spending.",
      healthBudgetGood: "Spending remains within the budget; keep recording transactions.",
      healthBudgetMissing: "There is no active budget for this month. Set limits for essential categories.",
      healthBillsOverdue: "There are {count} overdue active bills. Prioritize their payment.",
      healthBillsClear: "Good work. No active overdue bills appear in the recorded data.",
      healthTopCategory: "{category} is the largest expense category across the recorded history ({amount}). Review its pattern and set a realistic limit.",
      healthNoHistoricalSnapshot: "Expense categories are not compared because some transactions do not have valid historical exchange-rate snapshots.",
      healthTransfersCount: "You have recorded {count} inter-wallet transfers across the full history. Internal transfers are not new income or expenses, except for their fees.",
      healthDreamsCount: "You have {count} active goals. Allocate funds gradually within your means without disrupting routine needs.",
      healthWalletCount: "Your balance is spread across {count} wallets. Check each wallet's actual balance regularly.",
      healthIncomeCount: "Across {count} income transactions in the recorded history, review how funds are allocated to needs, savings, and financial goals.",
      healthEmergencyFund: "Build an emergency fund gradually in line with your expenses and financial capacity.",
      healthHeadlineHigh: "Keep up your good financial habits.",
      healthHeadlineMedium: "Your financial foundation is reasonably sound; keep improving your habits.",
      healthHeadlineLow: "Consistent small steps can strengthen your financial position.",
      healthOverallMessage: "The analysis uses all available transaction history since the first entry, together with current assets, this month's budgets, and active bills.",
      relativeToday: 'Today',
      relativeYesterday: 'Yesterday',
      relativeTomorrow: 'Tomorrow',
      defaultAgenda: 'Agenda'
    },
    ar: {
      heading: 'التفضيلات الدولية',
      description: 'يمكنك ضبط لغة الحساب والبلد والمنطقة الزمنية بشكل مستقل.',
      language: 'لغة التطبيق',
      baseCurrency: 'العملة الأساسية للحساب',
      reportingCurrency: 'عملة التقارير',
      reportingCurrencyHint: 'تُستخدم لتجميع التقارير. ستظل المعاملات القديمة التي لا تملك لقطة صرف مطابقة غير مكتملة، ولن يُعاد تعديل السجل التاريخي.',
      wealthCurrency: 'عملة عرض الثروة',
      baseCurrencyLocked: 'تم قفل العملة الأساسية لوجود أرصدة أو سجل معاملات. يمكنك تغيير عملة العرض فقط.',
      wealthCurrencyHint: 'للعرض فقط، ولا تتغير المبالغ الأصلية للمحافظ أو المعاملات.',
      country: 'البلد أو المنطقة',
      countryHint: 'مثال: إندونيسيا، المغرب، مصر',
      timezoneMode: 'المنطقة الزمنية',
      auto: 'اتباع إعدادات الجهاز تلقائياً',
      manual: 'اختيار يدوي',
      timezoneSearch: 'ابحث عن مدينة أو بلد أو منطقة زمنية',
      timezoneNotFound: 'لا توجد منطقة زمنية مطابقة. لم يتم تغيير التفضيل المحفوظ.',
      manualTimeZoneRequired: 'اختر منطقة زمنية من النتائج قبل الحفظ.',
      countrySuggestion: 'توصية إقليمية',
      useCountryRecommendation: 'استخدم هذه التوصية',
      countryRecommendationDetail: 'المدينة: {city} · المنطقة الزمنية: {timeZone} · العملة: {currency}',
      countryRecommendationApplied: 'تم تحميل التوصيات. راجع اختياراتك ثم احفظ التفضيلات.',
      sfaGreetingNamed: 'مرحباً، {name}! كيف يمكنني مساعدتك اليوم؟',
      sfaGreetingFallback: 'مرحباً! ما الذي تود مناقشته اليوم؟',
      confirmSignOut: 'هل أنت متأكد من تسجيل الخروج؟ لن يتم حذف بياناتك المالية.',
      timezone: 'المنطقة الزمنية النشطة',
      preview: 'الوقت المحلي الحالي',
      save: 'حفظ التفضيلات',
      saving: 'جارٍ الحفظ…',
      saved: 'تم حفظ التفضيلات والتحقق منها في السحابة.',
      localSaved: 'تم الحفظ على هذا الجهاز. لم يتم تأكيد المزامنة السحابية.',
      saveFailed: 'تعذر حفظ التفضيلات. تم الاحتفاظ بالقيم السابقة.',
      converter: 'تحويل العملات',
      converterDescription: 'يعتمد التحويل على أحدث أسعار عامة تم جلبها بنجاح، وليست أسعاراً لحظية.',
      amount: 'المبلغ',
      from: 'من',
      to: 'إلى',
      convert: 'تحويل',
      converting: 'جارٍ تحميل الأسعار…',
      result: 'قيمة التحويل',
      rate: 'سعر الصرف المستخدم',
      fresh: 'تم تحديث الأسعار من المصدر.',
      cached: 'يتم استخدام أسعار مخزنة مؤقتاً.',
      stale: 'تجاوزت الأسعار المخزنة مدة الصلاحية البالغة 24 ساعة.',
      sourceStale: 'أعاد مزود الأسعار بيانات أقدم من حد الصلاحية البالغ 24 ساعة. اعتبر التحويلات إرشادية فقط.',
      sourceStaleShort: 'بيانات مصدر أسعار تجاوزت حد الصلاحية',
      unavailable: 'مصدر الأسعار غير متاح ولا توجد بيانات مخزنة صالحة.',
      updated: 'آخر تحديث للمصدر',
      source: 'المصدر',
      noResult: 'أدخل المبلغ واختر العملتين للتحويل.',
      invalidAmount: 'المبلغ غير صالح للعملة المحددة.',
      rateUnavailable: 'سعر الصرف لهذا الزوج غير متاح.',
      technicalZone: 'المنطقة الزمنية',
      technicalCurrency: 'رمز العملة',
      openCurrencyRates: 'افتح صفحة صرف العملات',
      navigationUnavailable: 'التنقل غير متاح.',
      investmentWalletRequired: 'أضف محفظة نقدية أو مصرفية بعملة {currency} لتسجيل معاملة هذا الأصل.',
      recorded: 'تم تسجيلها',
      modified: 'تم تحديثها',
      transactionRecorded: 'تم تسجيل المعاملة',
      transactionUpdated: 'تم تحديث المعاملة',
      transactionDeleted: 'تم حذف المعاملة',
      balanceUpdated: 'تم تحديث الرصيد',
      income: 'دخل',
      expense: 'مصروف',
      walletTransfer: 'تحويل بين المحافظ',
      received: 'المبلغ المستلم',
      fee: 'الرسوم',
      noteLabel: 'الوصف',
      withoutNote: 'بدون وصف',
      dateLabel: 'التاريخ',
      sourceLabel: 'المصدر',
      fromLabel: 'من',
      toLabel: 'إلى',
      walletLabel: 'المحفظة',
      pdfCreationFailed: 'تعذر إنشاء ملف PDF: {detail}',
      restoreFailed: 'تعذرت الاستعادة: {detail}',
      agendaAdded: 'تمت إضافة الموعد',
      agendaUpdated: 'تم تحديث الموعد',
      agendaDeleted: 'تم حذف الموعد',
      atTime: 'في الساعة',
      healthPraiseStarted: "أحسنت. لقد بدأت في بناء عادة تسجيل أموالك ومتابعتها.",
      healthPraiseLogged: "أحسنت! لقد سجلت {count} نشاطاً مالياً منذ أول إدخال؛ ويشكّل هذا السجل أساس التحليل.",
      healthPraisePositive: "ممتاز! التدفق النقدي المسجل لديك إيجابي عبر السجل الكامل. واصل التسجيل بانتظام.",
      healthPraiseExpenseOnly: "شكراً لالتزامك بتسجيل المصروفات. هذه خطوة أولى مفيدة لإدارة التدفق النقدي.",
      healthTipCompleteRecords: "استكمل سجلات الدخل والمصروفات والميزانيات والفواتير لزيادة دقة تحليل الصحة المالية.",
      healthInitialHeadline: "يتم عرض نتيجة أولية قدرها 50/100.",
      healthInitialMessage: "لا تتوفر مؤشرات كافية للتقييم بعد. هذه نتيجة أولية وليست حكماً على وضعك المالي. أضف المعاملات أو الميزانيات أو الفواتير ليصبح التقييم قابلاً للقياس.",
      healthAdviceRecord: "سجّل الدخل والمصروفات التي حدثت فعلياً.",
      healthAdviceBudgetBills: "أضف الميزانيات والفواتير عند الحاجة.",
      healthSavingsNegative: "إجمالي المصروفات المسجلة عبر السجل الكامل أكبر من الدخل. راجع أنماط المعاملات والنفقات التي يمكن تعديلها.",
      healthSavingsLow: "لا تزال نسبة الفائض عبر السجل المسجل محدودة. فكّر في تخصيص مبلغ صغير وواقعي للادخار عند استلام الدخل.",
      healthSavingsPositive: "حافظ على التدفق النقدي الإيجابي وخصص مبلغاً للادخار بانتظام.",
      healthBudgetExceeded: "تجاوز الإنفاق الفعلي الميزانية. راجع الفئات ذات أعلى معدل استخدام.",
      healthBudgetNear: "تم استخدام معظم الميزانية. راقب الحد المتبقي قبل الإنفاق غير الضروري.",
      healthBudgetGood: "لا يزال الإنفاق ضمن حدود الميزانية؛ واصل تسجيل المعاملات.",
      healthBudgetMissing: "لا توجد ميزانية نشطة لهذا الشهر. ضع حدوداً للفئات الأساسية.",
      healthBillsOverdue: "هناك {count} فواتير نشطة متأخرة. رتّب أولويات سدادها.",
      healthBillsClear: "أحسنت، لا تظهر في البيانات المسجلة فواتير نشطة متأخرة.",
      healthTopCategory: "تُعد فئة {category} أكبر فئات الإنفاق عبر السجل الكامل ({amount}). راجع نمطها وحدد لها حداً واقعياً.",
      healthNoHistoricalSnapshot: "لم تتم مقارنة فئات الإنفاق لأن بعض المعاملات لا تتوفر لها لقطات أسعار صرف تاريخية صالحة.",
      healthTransfersCount: "لقد سجلت {count} تحويلاً بين المحافظ عبر السجل الكامل. لا تُعد التحويلات الداخلية دخلاً أو مصروفاً جديداً، باستثناء رسومها.",
      healthDreamsCount: "لديك {count} أهداف نشطة. خصص لها مبالغ تدريجياً وفق قدرتك دون التأثير في الاحتياجات المعتادة.",
      healthWalletCount: "أرصدة أموالك موزعة على {count} محافظ. تحقق بانتظام من الرصيد الفعلي لكل محفظة.",
      healthIncomeCount: "من خلال {count} معاملة دخل في السجل، راجع توزيع الأموال بين الاحتياجات والادخار والأهداف المالية.",
      healthEmergencyFund: "أنشئ صندوق طوارئ تدريجياً بما يتناسب مع مصروفاتك وقدرتك المالية.",
      healthHeadlineHigh: "حافظ على عاداتك المالية الجيدة.",
      healthHeadlineMedium: "أساسك المالي جيد إلى حد ما؛ واصل تحسين عاداتك.",
      healthHeadlineLow: "يمكن للخطوات الصغيرة المنتظمة أن تعزز وضعك المالي.",
      healthOverallMessage: "يستخدم التحليل سجل المعاملات المتاح منذ أول إدخال، إلى جانب الأصول الحالية وميزانيات الشهر الجاري والفواتير النشطة.",
      relativeToday: 'اليوم',
      relativeYesterday: 'أمس',
      relativeTomorrow: 'غداً',
      defaultAgenda: 'موعد'
    }
  });

  function safeLanguage(value) {
    const code = String(value || '').toLowerCase().split('-')[0];
    return Object.prototype.hasOwnProperty.call(LANGUAGE_LOCALES, code) ? code : 'id';
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character];
    });
  }

  function bridge() {
    return root.YUFA_INTL_BRIDGE && typeof root.YUFA_INTL_BRIDGE.getState === 'function'
      ? root.YUFA_INTL_BRIDGE : null;
  }

  function readPreferences() {
    const api = bridge();
    const state = api ? api.getState() : {};
    const settings = state && state.settings && typeof state.settings === 'object' ? state.settings : {};
    const saved = settings.internationalization && typeof settings.internationalization === 'object'
      ? settings.internationalization : {};
    const legacyLocale = String(settings.locale || state.ui && state.ui.locale || 'id-ID');
    const browserLanguage = String(root.navigator && root.navigator.language || 'id').toLowerCase().split('-')[0];
    const inferred = Object.prototype.hasOwnProperty.call(LANGUAGE_LOCALES, browserLanguage) ? browserLanguage : 'id';
    const legacyChoice = legacyLocale !== 'id-ID' ? legacyLocale : inferred;
    const deviceZone = root.YufaTimezone ? root.YufaTimezone.getDeviceTimeZone() : 'UTC';
    const baseCurrency = root.YufaCurrency?.normalizeCode(settings.accountBaseCurrency || settings.currency || 'IDR') || 'IDR';
    const reportingCurrency = root.YufaCurrency?.normalizeCode(settings.reportingCurrency || baseCurrency) || baseCurrency;
    const wealthCurrency = root.YufaCurrency?.normalizeCode(settings.wealthDisplayCurrency || baseCurrency) || baseCurrency;
    const wallets = Array.isArray(state.wallets) ? state.wallets : [];
    const hasFinancialData = (Array.isArray(state.transactions) && state.transactions.length > 0) ||
      wallets.some(wallet => Math.abs(Number(wallet.balance || wallet.initialBalance || 0)) > 0 ||
        Number(wallet.investmentGrams || 0) > 0) ||
      ['budgets','bills','debts','dreams'].some(key => Array.isArray(state[key]) && state[key].some(item =>
        Math.abs(Number(item.amount || item.limit || item.targetAmount || item.currentAmount || 0)) > 0));
    return {
      language: safeLanguage(saved.language || legacyChoice),
      country: String(saved.country || ''),
      timezoneMode: saved.timezoneMode === 'manual' ? 'manual' : 'auto',
      timezone: root.YufaTimezone && root.YufaTimezone.isValidTimeZone(saved.timezone)
        ? String(saved.timezone) : deviceZone,
      baseCurrency,
      reportingCurrency,
      wealthCurrency,
      baseCurrencyLocked: hasFinancialData
    };
  }

  let previewLanguage = null;

  function getLanguage() {
    return previewLanguage || readPreferences().language;
  }

  function getLocale() {
    return LANGUAGE_LOCALES[getLanguage()];
  }

  function getTimeZone() {
    const prefs = readPreferences();
    return root.YufaTimezone ? root.YufaTimezone.resolveTimeZone(prefs) : 'UTC';
  }

  function translate(key, values) {
    const language = getLanguage();
    const table = MESSAGES[language] || MESSAGES.id;
    // Missing translations must never silently display the Indonesian source text.
    let value = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : String(key);
    Object.keys(values || {}).forEach(function (name) {
      value = value.replace(new RegExp('\\\\{' + name + '\\\\}', 'g'), String(values[name]));
    });
    return value;
  }

  function translateStaticValue(original) {
    const language = getLanguage();
    if (language === 'id' || original === null || original === undefined) return original;
    const raw = String(original);
    const leading = (raw.match(/^\\s*/) || [''])[0];
    const content = raw.slice(leading.length);
    const trailing = (content.match(/\\s*$/) || [''])[0];
    const body = content.slice(0, content.length - trailing.length);
    if (!body) return original;

    const targetIndex = language === 'ar' ? 1 : 0;
    const exactEntry = STATIC_TEXT[body];
    const exactTranslation = exactEntry && exactEntry[targetIndex];
    if (exactTranslation) return leading + exactTranslation + trailing;

    // Translate known fixed message prefixes while preserving provider details,
    // error codes, user identifiers, and other dynamic suffixes verbatim.
    const matchingPrefix = Object.keys(STATIC_TEXT_PREFIX)
      .sort((a, b) => b.length - a.length)
      .find(prefix => body.startsWith(prefix));
    if (!matchingPrefix) return original;
    const prefixTranslation = STATIC_TEXT_PREFIX[matchingPrefix][targetIndex];
    if (!prefixTranslation) return original;
    const suffix = body.slice(matchingPrefix.length);
    const suffixEntry = STATIC_TEXT[suffix];
    const suffixTranslation = suffixEntry && suffixEntry[targetIndex];
    return leading + prefixTranslation + (suffixTranslation || suffix) + trailing;
  }

  function applyStaticDomTranslations(scope) {
    const container = scope || (root.document && root.document.body);
    if (!container || !root.document) return;
    const rootNode = container.nodeType === 9 ? container.body || container.documentElement : container;
    if (!rootNode || !rootNode.ownerDocument && rootNode !== root.document.body) return;
    const doc = rootNode.ownerDocument || root.document;
    const walker = doc.createTreeWalker(rootNode, 4);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || /^(SCRIPT|STYLE|TEXTAREA|NOSCRIPT|CODE|PRE)$/.test(parent.tagName)) continue;
      const original = staticTextOriginals.has(node) ? staticTextOriginals.get(node) : node.nodeValue;
      if (!staticTextOriginals.has(node)) staticTextOriginals.set(node,original);
      const translated = translateStaticValue(original);
      if (node.nodeValue !== translated) node.nodeValue = translated;
    }

    const elements = rootNode.querySelectorAll ? rootNode.querySelectorAll('*') : [];
    for (const element of elements) {
      let originals = staticAttributeOriginals.get(element);
      if (!originals) { originals = Object.create(null); staticAttributeOriginals.set(element,originals); }
      for (const attribute of STATIC_TRANSLATABLE_ATTRIBUTES) {
        if (!element.hasAttribute(attribute)) continue;
        if (!Object.prototype.hasOwnProperty.call(originals,attribute)) originals[attribute] = element.getAttribute(attribute);
        const translated = translateStaticValue(originals[attribute]);
        if (element.getAttribute(attribute) !== translated) element.setAttribute(attribute,translated);
      }
    }
  }

  function applyDirection() {
    const language = getLanguage();
    const locale = LANGUAGE_LOCALES[language];
    const direction = language === 'ar' ? 'rtl' : 'ltr';
    const html = root.document && root.document.documentElement;
    if (!html) return;
    html.lang = language;
    html.dir = direction;
    html.dataset.locale = language;
    html.dataset.yufaDirection = direction;
    applyStaticDomTranslations(root.document.body);
    const styleId = 'yufa-international-direction-style';
    if (!root.document.getElementById(styleId)) {
      const style = root.document.createElement('style');
      style.id = styleId;
      style.textContent = [
        'html[dir="rtl"] #app-root,html[dir="rtl"] #app-shell{direction:rtl;text-align:start}',
        'html[dir="rtl"] #app-root input[type="email"],html[dir="rtl"] #app-root input[type="url"],html[dir="rtl"] #app-root input[dir="ltr"],html[dir="rtl"] #app-root code,html[dir="rtl"] #app-root .yufa-ltr{direction:ltr;unicode-bidi:isolate;text-align:left}',
        'html[dir="rtl"] #app-root [data-directional="ltr"]{direction:ltr;unicode-bidi:isolate}',
        'html[dir="rtl"] #app-root .yufa-settings-section summary{ text-align:start }',
        'html[dir="rtl"] #app-root table{direction:rtl}',
        'html[dir="rtl"] #app-root .yufa-intl-timezone-preview{direction:ltr;unicode-bidi:isolate;text-align:start}',
        'html[dir="rtl"] #app-root .text-left:not(.yufa-ltr):not([dir="ltr"]){text-align:right!important}',
        'html[dir="rtl"] #app-root .text-right:not(.yufa-ltr):not([dir="ltr"]){text-align:left!important}',
        'html[dir="rtl"] #app-root input[type="email"],html[dir="rtl"] #app-root input[type="url"],html[dir="rtl"] #app-root input[dir="ltr"],html[dir="rtl"] #app-root .yufa-ltr{text-align:left!important}',
        'html[dir="rtl"] #app-root select{padding-left:2.5rem;padding-right:.75rem;background-position:left .8rem center;text-align:right}',
        'html[dir="rtl"] #app-root .left-0{left:auto!important;right:0!important}',
        'html[dir="rtl"] #app-root .left-3\\.5{left:auto!important;right:.875rem!important}',
        'html[dir="rtl"] #app-root .right-2{right:auto!important;left:.5rem!important}',
        'html[dir="rtl"] #app-root .right-3{right:auto!important;left:.75rem!important}',
        'html[dir="rtl"] #app-root .right-3\\.5{right:auto!important;left:.875rem!important}',
        'html[dir="rtl"] #app-root .ml-1{margin-left:0!important;margin-right:.25rem!important}',
        'html[dir="rtl"] #app-root .mr-1{margin-right:0!important;margin-left:.25rem!important}',
        'html[dir="rtl"] #app-root .mr-2{margin-right:0!important;margin-left:.5rem!important}',
        'html[dir="rtl"] #app-root .pl-3\\.5{padding-left:0!important;padding-right:.875rem!important}',
        'html[dir="rtl"] #app-root .pl-4{padding-left:0!important;padding-right:1rem!important}',
        'html[dir="rtl"] #app-root .pl-11{padding-left:0!important;padding-right:2.75rem!important}',
        'html[dir="rtl"] #app-root .pr-3\\.5{padding-right:0!important;padding-left:.875rem!important}',
        'html[dir="rtl"] #app-root .pr-10{padding-right:0!important;padding-left:2.5rem!important}',
        'html[dir="rtl"] #app-root .pr-11{padding-right:0!important;padding-left:2.75rem!important}',
        'html[dir="rtl"] #app-root .pr-20{padding-right:0!important;padding-left:5rem!important}',
        'html[dir="rtl"] #app-root .float-right{float:left!important}',
        'html[dir="rtl"] #app-root .float-left{float:right!important}'
      ].join('\n');
      root.document.head.appendChild(style);
    }
    root.document.dispatchEvent(new CustomEvent('yufa:internationalization-changed', {
      detail: { language: language, locale: locale, direction: direction, timeZone: getTimeZone() }
    }));
  }

  function applyDataI18n(scope) {
    const container = scope || root.document;
    if (!container || !container.querySelectorAll) return;
    container.querySelectorAll('[data-yufa-i18n]').forEach(function (element) {
      const key = element.getAttribute('data-yufa-i18n');
      if (key) element.textContent = translate(key);
    });
    container.querySelectorAll('[data-yufa-i18n-placeholder]').forEach(function (element) {
      const key = element.getAttribute('data-yufa-i18n-placeholder');
      if (key) element.setAttribute('placeholder', translate(key));
    });
    container.querySelectorAll('[data-yufa-i18n-aria]').forEach(function (element) {
      const key = element.getAttribute('data-yufa-i18n-aria');
      if (key) element.setAttribute('aria-label', translate(key));
    });
  }

  function formatDate(value, options) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat(getLocale(), Object.assign({
        dateStyle: 'medium', timeZone: getTimeZone()
      }, options || {}, { numberingSystem: 'latn' })).format(date);
    } catch (_) {
      return date.toISOString().slice(0, 10);
    }
  }

  function formatDateTime(value, options) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat(getLocale(), Object.assign({
        dateStyle: 'medium', timeStyle: 'short', timeZone: getTimeZone()
      }, options || {}, { numberingSystem: 'latn' })).format(date);
    } catch (_) {
      return date.toISOString();
    }
  }

  function formatTime(value, options) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat(getLocale(), Object.assign({
        hour: '2-digit', minute: '2-digit', timeZone: getTimeZone()
      }, options || {}, { numberingSystem: 'latn' })).format(date);
    } catch (_) {
      return date.toISOString().slice(11, 16);
    }
  }

  function makeOption(value, label) {
    const option = root.document.createElement('option');
    option.value = value;
    option.textContent = label;
    return option;
  }

  function matchCountryRecommendation(value) {
    const needle = String(value || '').normalize('NFKC').trim().toLocaleLowerCase();
    if (!needle) return null;
    return COUNTRY_RECOMMENDATIONS.find(function (item) {
      return item.aliases.some(function (alias) {
        return alias.normalize('NFKC').toLocaleLowerCase() === needle;
      });
    }) || null;
  }

  function verifyCloudPreferences(expected) {
    return (async function () {
      if (root.YUFA_AUTH_SIGNED_IN !== true || root.YUFA_CLOUD_CONNECTED !== true) return false;
      const adapter = root.YufaSupabaseCloudSessionAdapter;
      if (!adapter || typeof adapter.currentSession !== 'function' || typeof adapter.fetchMyData !== 'function') return false;
      const session = await adapter.currentSession();
      if (!session || !session.user || !session.user.id) return false;
      const remote = await adapter.fetchMyData(session);
      const remoteSettings = remote && remote.exists && remote.document && remote.document.state &&
        remote.document.state.settings;
      const actual = remoteSettings && remoteSettings.internationalization;
      if (!actual || !remoteSettings) return false;
      return actual.language === expected.language &&
        actual.country === expected.country &&
        actual.timezoneMode === expected.timezoneMode &&
        actual.timezone === expected.timezone &&
        remoteSettings.accountBaseCurrency === expected.baseCurrency &&
        remoteSettings.reportingCurrency === expected.reportingCurrency &&
        remoteSettings.wealthDisplayCurrency === expected.wealthCurrency &&
        remoteSettings.currency === expected.baseCurrency;
    })();
  }

  function mountSettingsSection() {
    const main = root.document && root.document.getElementById('app-main');
    if (!main || !root.YufaCurrency || !root.YufaTimezone) return;
    if (!main.querySelector('#yufa-intl-settings-section') &&
        main.querySelector('#yufa-profile-security-account')) {
      const prefs = readPreferences();
      const section = root.document.createElement('section');
      section.id = 'yufa-intl-settings-section';
      section.className = 'yufa-settings-section p-4';
        const message = function (key) { return escapeHtml(translate(key)); };
      section.innerHTML =
        '<details id="yufa-intl-settings-details">' +
          '<summary class="flex items-center justify-between gap-3">' +
            '<span><strong class="text-sm text-yufa-primary">' + message('heading') + '</strong>' +
            '<small class="block text-[11px] text-yufa-secondary mt-1">' + message('description') + '</small></span>' +
            '<span class="yufa-chevron" aria-hidden="true">⌄</span>' +
          '</summary>' +
          '<div class="pt-3 space-y-4">' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
              '<label class="block text-xs font-semibold text-yufa-secondary">' + message('language') +
                '<select id="yufa-intl-language" class="yufa-field mt-1 w-full px-3">' +
                  '<option value="id">Bahasa Indonesia</option><option value="en">English</option><option value="ar">العربية</option>' +
                '</select></label>' +
              '<label class="block text-xs font-semibold text-yufa-secondary">' + message('country') +
                '<input id="yufa-intl-country" type="text" maxlength="80" list="yufa-intl-country-options" class="yufa-field mt-1 w-full px-3" placeholder="' + message('countryHint') + '">' +
                '<datalist id="yufa-intl-country-options">' +
                  '<option value="Indonesia"></option><option value="Egypt"></option><option value="Mesir"></option><option value="مصر"></option>' +
                  '<option value="Morocco"></option><option value="Maroko"></option><option value="المغرب"></option><option value="Lebanon"></option>' +
                  '<option value="Libanon"></option><option value="لبنان"></option><option value="United Kingdom"></option><option value="United States"></option>' +
                '</datalist>' +
                '<div id="yufa-intl-country-recommendation" class="mt-2 rounded-lg border border-yufa-border p-2" hidden>' +
                  '<p id="yufa-intl-country-recommendation-text" class="text-[10px] text-yufa-secondary"></p>' +
                  '<button id="yufa-intl-country-recommendation-use" type="button" class="yufa-dashboard-action mt-2 min-h-[38px] w-full"></button>' +
                '</div>' +
              '</label>' +
              '<label class="block text-xs font-semibold text-yufa-secondary">' + message('baseCurrency') +
                '<select id="yufa-intl-base-currency" class="yufa-field mt-1 w-full px-3"></select>' +
                '<small id="yufa-intl-base-currency-note" class="mt-1 block text-[10px] font-normal"></small></label>' +
              '<label class="block text-xs font-semibold text-yufa-secondary">' + message('reportingCurrency') +
                '<select id="yufa-intl-reporting-currency" class="yufa-field mt-1 w-full px-3"></select>' +
                '<small class="mt-1 block text-[10px] font-normal">' + message('reportingCurrencyHint') + '</small></label>' +
              '<label class="block text-xs font-semibold text-yufa-secondary">' + message('wealthCurrency') +
                '<select id="yufa-intl-wealth-currency" class="yufa-field mt-1 w-full px-3"></select>' +
                '<small class="mt-1 block text-[10px] font-normal">' + message('wealthCurrencyHint') + '</small></label>' +
              '<label class="block text-xs font-semibold text-yufa-secondary">' + message('timezoneMode') +
                '<select id="yufa-intl-timezone-mode" class="yufa-field mt-1 w-full px-3">' +
                  '<option value="auto">' + message('auto') + '</option><option value="manual">' + message('manual') + '</option>' +
                '</select></label>' +
              '<label class="block text-xs font-semibold text-yufa-secondary">' + message('timezoneSearch') +
                '<input id="yufa-intl-timezone-search" type="search" class="yufa-field mt-1 w-full px-3" placeholder="' + message('timezoneSearch') + '">' +
              '</label>' +
              '<label class="block text-xs font-semibold text-yufa-secondary sm:col-span-2">' + message('timezone') +
                '<select id="yufa-intl-timezone" class="yufa-field mt-1 w-full px-3"></select></label>' +
            '</div>' +
            '<div class="yufa-intl-timezone-preview rounded-xl border border-yufa-border bg-yufa-elevated p-3">' +
              '<p class="text-[10px] text-yufa-secondary">' + message('preview') + '</p>' +
              '<p id="yufa-intl-timezone-clock" class="mt-1 text-sm font-bold text-yufa-primary yufa-intl-timezone-preview" dir="ltr">—</p>' +
              '<p id="yufa-intl-timezone-offset" class="mt-1 text-[10px] text-yufa-secondary">—</p>' +
            '</div>' +
            '<p id="yufa-intl-settings-status" class="text-xs text-yufa-secondary" role="status" aria-live="polite"></p>' +
            '<button id="yufa-intl-settings-save" type="button" class="yufa-btn-primary min-h-[44px] w-full rounded-xl font-bold">' + message('save') + '</button>' +
          '</div>' +
        '</details>';
      main.appendChild(section);

      const current = readPreferences();
      const languageSelect = section.querySelector('#yufa-intl-language');
      const countryInput = section.querySelector('#yufa-intl-country');
      const baseCurrencySelect = section.querySelector('#yufa-intl-base-currency');
      const reportingCurrencySelect = section.querySelector('#yufa-intl-reporting-currency');
      const wealthCurrencySelect = section.querySelector('#yufa-intl-wealth-currency');
      const baseCurrencyNote = section.querySelector('#yufa-intl-base-currency-note');
      const modeSelect = section.querySelector('#yufa-intl-timezone-mode');
      const zoneSearch = section.querySelector('#yufa-intl-timezone-search');
      const zoneSelect = section.querySelector('#yufa-intl-timezone');
      const saveButton = section.querySelector('#yufa-intl-settings-save');
      const status = section.querySelector('#yufa-intl-settings-status');
      const countryRecommendationPanel = section.querySelector('#yufa-intl-country-recommendation');
      const countryRecommendationText = section.querySelector('#yufa-intl-country-recommendation-text');
      const countryRecommendationUse = section.querySelector('#yufa-intl-country-recommendation-use');
      let activeCountryRecommendation = null;
      const refreshCountryRecommendation = function () {
        activeCountryRecommendation = matchCountryRecommendation(countryInput.value);
        if (!countryRecommendationPanel || !countryRecommendationText || !countryRecommendationUse) return;
        countryRecommendationPanel.hidden = !activeCountryRecommendation;
        if (!activeCountryRecommendation) return;
        countryRecommendationText.textContent = translate('countryRecommendationDetail', {
          city: activeCountryRecommendation.city,
          timeZone: activeCountryRecommendation.timeZone,
          currency: activeCountryRecommendation.currency
        });
        countryRecommendationUse.textContent = translate('useCountryRecommendation');
      };
      countryInput.addEventListener('input', refreshCountryRecommendation);
      countryRecommendationUse?.addEventListener('click', function () {
        if (!activeCountryRecommendation) return;
        modeSelect.value = 'manual';
        setModeEnabled();
        zoneSearch.value = activeCountryRecommendation.timeZone;
        fillZones(zoneSearch.value);
        zoneSelect.value = activeCountryRecommendation.timeZone;
        if (!baseCurrencySelect.disabled) baseCurrencySelect.value = activeCountryRecommendation.currency;
        updatePreview();
        status.dataset.translationKey = 'countryRecommendationApplied';
        status.textContent = translate('countryRecommendationApplied');
      });

      languageSelect.value = current.language;
      countryInput.value = current.country;
      refreshCountryRecommendation();
      modeSelect.value = current.timezoneMode;
      zoneSearch.value = '';
      const fillCurrencySelect = function (select, selected) {
        const catalog = root.YufaCurrency.getCurrencyCatalog(LANGUAGE_LOCALES[getLanguage()]);
        select.replaceChildren();
        catalog.forEach(function (item) {
          select.appendChild(makeOption(item.code, item.name + ' (' + item.code + ')'));
        });
        select.value = selected;
      };
      fillCurrencySelect(baseCurrencySelect,current.baseCurrency);
      fillCurrencySelect(reportingCurrencySelect,current.reportingCurrency);
      fillCurrencySelect(wealthCurrencySelect,current.wealthCurrency);
      baseCurrencySelect.disabled = current.baseCurrencyLocked;
      if (baseCurrencyNote) baseCurrencyNote.textContent = current.baseCurrencyLocked ? translate('baseCurrencyLocked') : '';

      const setLabel = function (selector, key) {
        const control = section.querySelector(selector);
        const parent = control && control.closest('label');
        if (!parent) return;
        const textNode = Array.from(parent.childNodes).find(function (node) { return node.nodeType === 3; });
        if (textNode) textNode.nodeValue = translate(key) + ' ';
      };

      const refreshLabels = function () {
        const summary = section.querySelector('#yufa-intl-settings-details summary');
        if (summary) {
          const title = summary.querySelector('strong');
          const subtitle = summary.querySelector('small');
          if (title) title.textContent = translate('heading');
          if (subtitle) subtitle.textContent = translate('description');
        }
        setLabel('#yufa-intl-language', 'language');
        setLabel('#yufa-intl-country', 'country');
        setLabel('#yufa-intl-base-currency', 'baseCurrency');
        setLabel('#yufa-intl-reporting-currency', 'reportingCurrency');
        setLabel('#yufa-intl-wealth-currency', 'wealthCurrency');
        setLabel('#yufa-intl-timezone-mode', 'timezoneMode');
        setLabel('#yufa-intl-timezone-search', 'timezoneSearch');
        setLabel('#yufa-intl-timezone', 'timezone');
        const country = section.querySelector('#yufa-intl-country');
        if (country) country.placeholder = translate('countryHint');
        refreshCountryRecommendation();
        if (zoneSearch) zoneSearch.placeholder = translate('timezoneSearch');
        const mode = section.querySelector('#yufa-intl-timezone-mode');
        if (mode) {
          const auto = mode.querySelector('option[value="auto"]');
          const manual = mode.querySelector('option[value="manual"]');
          if (auto) auto.textContent = translate('auto');
          if (manual) manual.textContent = translate('manual');
        }
        const previewLabel = section.querySelector('.yufa-intl-timezone-preview > p');
        if (previewLabel) previewLabel.textContent = translate('preview');
        if (saveButton && !saveButton.disabled) saveButton.textContent = translate('save');
        if (baseCurrencyNote && current.baseCurrencyLocked) baseCurrencyNote.textContent = translate('baseCurrencyLocked');
        fillCurrencySelect(baseCurrencySelect,baseCurrencySelect.value || current.baseCurrency);
        fillCurrencySelect(reportingCurrencySelect,reportingCurrencySelect.value || current.reportingCurrency);
        fillCurrencySelect(wealthCurrencySelect,wealthCurrencySelect.value || current.wealthCurrency);
        baseCurrencySelect.disabled = current.baseCurrencyLocked;

        if (status?.dataset.translationKey) status.textContent = translate(status.dataset.translationKey);
      };

      const fillZones = function (query) {
        const term = String(query || '').trim();
        const selected = zoneSelect.value || current.timezone || root.YufaTimezone.getDeviceTimeZone();
        const zones = root.YufaTimezone.searchTimeZones(term, LANGUAGE_LOCALES[getLanguage()] || 'en', 500);
        zoneSelect.replaceChildren();
        if (!zones.length) {
          const empty = makeOption('', translate('timezoneNotFound'));
          empty.disabled = true;
          empty.selected = true;
          zoneSelect.appendChild(empty);
          zoneSelect.value = '';
          return;
        }
        zones.forEach(function (item) {
          zoneSelect.appendChild(makeOption(item.id, item.city + ' · ' + item.offsetLabel + ' · ' + item.id));
        });
        // Keep the saved zone selected only when it belongs to the current result set.
        // A temporary non-matching query must not mutate the persisted preference.
        zoneSelect.value = zones.some(function (item) { return item.id === selected; }) ? selected : '';
      };

      fillZones('');
      const setModeEnabled = function () {
        const manual = modeSelect.value === 'manual';
        zoneSearch.disabled = !manual;
        zoneSelect.disabled = !manual;
      };
      setModeEnabled();
      modeSelect.addEventListener('change', function () {
        setModeEnabled();
        updatePreview();
      });
      zoneSearch.addEventListener('input', function () { fillZones(zoneSearch.value); });
      zoneSelect.addEventListener('change', function () { updatePreview(); });

      const updatePreview = function () {
        const manual = modeSelect.value === 'manual';
        const chosenZone = manual ? zoneSelect.value : root.YufaTimezone.getDeviceTimeZone();
        const clock = section.querySelector('#yufa-intl-timezone-clock');
        const offset = section.querySelector('#yufa-intl-timezone-offset');
        if (manual && !root.YufaTimezone.isValidTimeZone(chosenZone)) {
          if (clock) clock.textContent = translate('manualTimeZoneRequired');
          if (offset) offset.textContent = '—';
          return;
        }
        const activeZone = root.YufaTimezone.isValidTimeZone(chosenZone) ? chosenZone : root.YufaTimezone.getDeviceTimeZone();
        const now = new Date();
        if (clock) clock.textContent = root.YufaTimezone.formatDateTime(
          now, activeZone, LANGUAGE_LOCALES[getLanguage()], { dateStyle: 'full', timeStyle: 'medium' }
        );
        if (offset) offset.textContent = activeZone + ' · ' + root.YufaTimezone.formatOffset(root.YufaTimezone.getOffsetMinutes(now, activeZone));
      };

      updatePreview();
      const previewTimer = root.setInterval(function () {
        if (!section.isConnected) { root.clearInterval(previewTimer); return; }
        updatePreview();
      }, 15000);

      refreshLabels();

      languageSelect.addEventListener('change', function () {
        previewLanguage = safeLanguage(languageSelect.value);
        refreshLabels();
        applyDirection();
        fillZones(zoneSearch.value);
        updatePreview();
      });

      const reapply = function () {
        applyDirection();
        updatePreview();
      };
      root.addEventListener('yufa:internationalization-changed', reapply);

      saveButton.addEventListener('click', async function () {
        if (saveButton.disabled) return;
        const api = bridge();
        if (!api) {
          status.dataset.translationKey = 'saveFailed';
          status.textContent = translate('saveFailed');
          return;
        }
        if (modeSelect.value === 'manual' && !root.YufaTimezone.isValidTimeZone(zoneSelect.value)) {
          status.dataset.translationKey = 'manualTimeZoneRequired';
          status.textContent = translate('manualTimeZoneRequired');
          return;
        }
        const next = {
          language: safeLanguage(languageSelect.value),
          country: String(countryInput.value || '').trim().slice(0, 80),
          timezoneMode: modeSelect.value === 'manual' ? 'manual' : 'auto',
          timezone: modeSelect.value === 'manual' ? zoneSelect.value : root.YufaTimezone.getDeviceTimeZone(),
          baseCurrency: root.YufaCurrency.normalizeCode(baseCurrencySelect.value) || current.baseCurrency,
          reportingCurrency: root.YufaCurrency.normalizeCode(reportingCurrencySelect.value) || current.reportingCurrency,
          wealthCurrency: root.YufaCurrency.normalizeCode(wealthCurrencySelect.value) || current.wealthCurrency
        };
        if (current.baseCurrencyLocked && next.baseCurrency !== current.baseCurrency) {
          status.dataset.translationKey = 'saveFailed';
          status.textContent = translate('saveFailed') + ' ' + translate('baseCurrencyLocked');
          return;
        }
        saveButton.disabled = true;
        saveButton.textContent = translate('saving');
        status.textContent = '';
        delete status.dataset.translationKey;

        const updated = api.updateState({
          settings: {
            internationalization: next,
            locale: LANGUAGE_LOCALES[next.language],
            accountBaseCurrency: next.baseCurrency,
            reportingCurrency: next.reportingCurrency,
            wealthDisplayCurrency: next.wealthCurrency,
            currency: next.baseCurrency
          },
          ui: { locale: LANGUAGE_LOCALES[next.language] }
        }, {
          persist: true, immediate: true, reason: 'international-preferences-updated'
        });

        if (!updated) {
          previewLanguage = null;
          languageSelect.value = readPreferences().language;
          applyDirection();
          status.dataset.translationKey = 'saveFailed';
          status.textContent = translate('saveFailed');
          saveButton.disabled = false;
          refreshLabels();
          return;
        }

        previewLanguage = null;
        applyDirection();
        const cloudAvailable = root.YUFA_AUTH_SIGNED_IN === true &&
          root.YUFA_CLOUD_CONNECTED === true &&
          root.YufaCloudAccount &&
          typeof root.YufaCloudAccount.syncNow === 'function';
        if (cloudAvailable) {
          try {
            const syncResult = await root.YufaCloudAccount.syncNow();
            if (!syncResult || syncResult.ok !== true) throw new Error('CLOUD_SYNC_UNCONFIRMED');
            const verified = await verifyCloudPreferences(next);
            if (!verified) throw new Error('CLOUD_READBACK_MISMATCH');
            status.dataset.translationKey = 'saved';
            status.textContent = translate('saved');
          } catch (_) {
            status.dataset.translationKey = 'localSaved';
            status.textContent = translate('localSaved');
          }
        } else {
          status.dataset.translationKey = 'localSaved';
          status.textContent = translate('localSaved');
        }

        saveButton.disabled = false;
        refreshLabels();
        root.dispatchEvent(new CustomEvent('yufa:international-preferences-saved', { detail: next }));
        fillZones(zoneSearch.value);
        updatePreview();
      });
      root.YufaInternationalizationSection = section;
    }
  }

  let lastAutoZoneSync = '';

  async function syncAutoTimeZone() {
    const api = bridge();
    if (!api || !root.YufaTimezone) return false;
    const state = api.getState();
    const settings = state && state.settings && typeof state.settings === 'object' ? state.settings : {};
    const saved = settings.internationalization;
    if (!saved || saved.timezoneMode === 'manual') return false;
    const deviceZone = root.YufaTimezone.getDeviceTimeZone();
    if (!root.YufaTimezone.isValidTimeZone(deviceZone) || saved.timezone === deviceZone) return false;
    const key = deviceZone + '|' + String(state.meta?.updatedAt || '');
    if (lastAutoZoneSync === key) return false;
    lastAutoZoneSync = key;
    const updated = api.updateState({
      settings: { internationalization: Object.assign({},saved,{timezoneMode:'auto',timezone:deviceZone}) }
    }, {
      persist:true, immediate:true, reason:'automatic-time-zone-updated'
    });
    if (!updated) return false;
    const connected = root.YUFA_AUTH_SIGNED_IN === true && root.YUFA_CLOUD_CONNECTED === true &&
      root.YufaCloudAccount && typeof root.YufaCloudAccount.syncNow === 'function';
    if (connected) {
      try {
        const result = await root.YufaCloudAccount.syncNow();
        return Boolean(result && result.ok === true);
      } catch (_) { return false; }
    }
    return true;
  }

  function onStateChange() {
    applyDirection();
    const section = root.document && root.document.getElementById('yufa-intl-settings-section');
    if (section) {
      const saveStatus = section.querySelector('#yufa-intl-settings-status');
      const language = section.querySelector('#yufa-intl-language');
      if (language && language.value !== getLanguage()) language.value = getLanguage();
      if (saveStatus && root.YUFA_CLOUD_CONNECTED !== true &&
          root.YUFA_AUTH_SIGNED_IN === true) saveStatus.textContent = translate('localSaved');
    }
  }

  function mount() {
    applyDirection();
    mountSettingsSection();
  }

  const api = Object.freeze({
    getLanguage: getLanguage,
    getLocale: getLocale,
    getTimeZone: getTimeZone,
    getPreferences: readPreferences,
    t: translate,
    translateUiText: translateStaticValue,
    applyStaticDomTranslations: applyStaticDomTranslations,
    formatDate: formatDate,
    formatDateTime: formatDateTime,
    formatTime: formatTime,
    apply: applyDirection,
    mount: mount,
    syncAutoTimeZone: syncAutoTimeZone
  });
  root.YufaInternationalization = api;

  if (root.document) {
    const start = function () {
      mount();
      const main = root.document.getElementById('app-main');
      if (main && typeof MutationObserver === 'function') {
        const observer = new MutationObserver(function () {
          if (root.document.getElementById('yufa-profile-security-account')) mountSettingsSection();
        });
        observer.observe(main, { childList: true, subtree: true });
      }
      const apiBridge = bridge();
      if (apiBridge && typeof apiBridge.subscribe === 'function') {
        apiBridge.subscribe(onStateChange, { immediate: true });
      }
      root.addEventListener('yufa:cloud-connection-state', onStateChange);
      root.addEventListener('yufa:supabase-sdk-ready', onStateChange);
      if (typeof MutationObserver === 'function' && root.document.body) {
        const uiTranslator = new MutationObserver(function () {
          applyStaticDomTranslations(root.document.body);
        });
        uiTranslator.observe(root.document.body, {
          childList:true,subtree:true,characterData:true,attributes:true,
          attributeFilter:['placeholder','title','aria-label']
        });
      }
      applyStaticDomTranslations(root.document.body);
      root.addEventListener('focus', function () { syncAutoTimeZone().catch(function () {}); });
      root.document.addEventListener('visibilitychange', function () {
        if (!root.document.hidden) syncAutoTimeZone().catch(function () {});
      });
      syncAutoTimeZone().catch(function () {});
    };
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
  }
})(typeof window !== 'undefined' ? window : globalThis);
