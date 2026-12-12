export type PushLanguage = "id" | "en" | "ar";
export type AgendaReminderKind = "30_MINUTES" | "AT_START";
export type FinancialReminderKind = "ONE_DAY_BEFORE" | "DUE_TODAY" | "OVERDUE_DAILY";

export function normalizePushLanguage(value: unknown): PushLanguage {
  const language = String(value || "").trim().toLowerCase().split("-")[0];
  return language === "en" || language === "ar" ? language : "id";
}

export function localizeAgendaReminder(
  agendaTitle: string,
  agendaTime: string,
  kind: AgendaReminderKind,
  languageValue: unknown,
): { title: string; body: string } {
  const language = normalizePushLanguage(languageValue);
  const title = String(agendaTitle || "Agenda").slice(0, 100);
  const time = String(agendaTime || "").slice(0, 12);
  if (language === "en") {
    return kind === "30_MINUTES"
      ? { title: "Agenda starts in 30 minutes", body: title + " · Starts at " + time }
      : { title: "Agenda starts now", body: title + " · Start time " + time };
  }
  if (language === "ar") {
    return kind === "30_MINUTES"
      ? { title: "يبدأ الموعد بعد 30 دقيقة", body: title + " · يبدأ الساعة " + time }
      : { title: "يبدأ الموعد الآن", body: title + " · وقت البدء " + time };
  }
  return kind === "30_MINUTES"
    ? { title: "Agenda dimulai 30 menit lagi", body: title + " · Mulai pukul " + time }
    : { title: "Agenda dimulai sekarang", body: title + " · Waktu mulai " + time };
}

function localizeFinancialTitle(value: string, language: PushLanguage): string {
  const title = String(value || "Pengingat keuangan").slice(0, 100);
  if (language === "id") return title;
  const receivable = title.match(/^Piutang dari\s+(.+)$/i);
  if (receivable) return language === "en" ? "Receivable from " + receivable[1] : "مبلغ مستحق من " + receivable[1];
  const payable = title.match(/^Utang kepada\s+(.+)$/i);
  if (payable) return language === "en" ? "Debt to " + payable[1] : "دين إلى " + payable[1];
  return title;
}

export function localizeFinancialReminder(
  candidate: { reminder_kind: FinancialReminderKind; title: string; body: string },
  languageValue: unknown,
): { title: string; body: string } {
  const language = normalizePushLanguage(languageValue);
  const title = localizeFinancialTitle(candidate.title, language);
  if (language === "en") {
    const body = candidate.reminder_kind === "ONE_DAY_BEFORE"
      ? title + " is due tomorrow."
      : candidate.reminder_kind === "DUE_TODAY"
        ? title + " is due today."
        : title + " is overdue and still has an outstanding balance.";
    return { title: "Financial reminder", body };
  }
  if (language === "ar") {
    const body = candidate.reminder_kind === "ONE_DAY_BEFORE"
      ? title + " يستحق غداً."
      : candidate.reminder_kind === "DUE_TODAY"
        ? title + " يستحق اليوم."
        : title + " متأخر ولا يزال هناك مبلغ مستحق.";
    return { title: "تذكير مالي", body };
  }
  return { title, body: String(candidate.body || "").slice(0, 180) };
}

const ACTIVITY_TRANSLATIONS: Readonly<Record<string, { en: string; ar: string }>> = Object.freeze({
  "Data awal akun berhasil disimpan": { en: "Initial account data saved", ar: "تم حفظ بيانات الحساب الأولية" },
  "Aktivitas umum YUFA Finance diperbarui": { en: "YUFA Finance activity updated", ar: "تم تحديث نشاط YUFA Finance" },
  "Aktivitas akun diperbarui": { en: "Account activity updated", ar: "تم تحديث نشاط الحساب" },
  "Pemasukan baru berhasil dicatat": { en: "New income recorded", ar: "تم تسجيل دخل جديد" },
  "Pengeluaran baru berhasil dicatat": { en: "New expense recorded", ar: "تم تسجيل مصروف جديد" },
  "Transfer antar-dompet berhasil dicatat": { en: "Wallet transfer recorded", ar: "تم تسجيل تحويل بين المحافظ" },
  "Transaksi baru berhasil dicatat": { en: "New transaction recorded", ar: "تم تسجيل معاملة جديدة" },
  "Transaksi berhasil dihapus": { en: "Transaction deleted", ar: "تم حذف المعاملة" },
  "Detail transaksi berhasil diperbarui": { en: "Transaction details updated", ar: "تم تحديث تفاصيل المعاملة" },
  "Agenda berhasil ditambahkan": { en: "Agenda added", ar: "تمت إضافة الموعد" },
  "Agenda berhasil dihapus": { en: "Agenda deleted", ar: "تم حذف الموعد" },
  "Agenda berhasil diperbarui": { en: "Agenda updated", ar: "تم تحديث الموعد" },
  "Data dompet berhasil diperbarui": { en: "Wallet data updated", ar: "تم تحديث بيانات المحفظة" },
  "Anggaran berhasil diperbarui": { en: "Budget updated", ar: "تم تحديث الميزانية" },
  "Tagihan rutin berhasil diperbarui": { en: "Recurring bill updated", ar: "تم تحديث الفاتورة المتكررة" },
  "Target impian berhasil diperbarui": { en: "Financial goal updated", ar: "تم تحديث الهدف المالي" },
  "Kategori transaksi berhasil diperbarui": { en: "Transaction categories updated", ar: "تم تحديث فئات المعاملات" },
  "Data referensi investasi berhasil diperbarui": { en: "Investment reference data updated", ar: "تم تحديث البيانات المرجعية للاستثمار" },
  "Profil akun berhasil diperbarui": { en: "Account profile updated", ar: "تم تحديث ملف الحساب" },
  "Pengaturan akun berhasil diperbarui": { en: "Account settings updated", ar: "تم تحديث إعدادات الحساب" },
  "Preferensi tampilan berhasil diperbarui": { en: "Display preferences updated", ar: "تم تحديث تفضيلات العرض" },
  "Data aplikasi berhasil disinkronkan": { en: "App data synchronized", ar: "تمت مزامنة بيانات التطبيق" },
  "Laporan keuangan berhasil diperbarui": { en: "Financial reports updated", ar: "تم تحديث التقارير المالية" },
  "Status lisensi aplikasi diperbarui": { en: "App license status updated", ar: "تم تحديث حالة ترخيص التطبيق" },
  "Pengaturan awal akun berhasil diperbarui": { en: "Account setup updated", ar: "تم تحديث إعداد الحساب" },
  "Pemasukan diperbarui": { en: "Income updated", ar: "تم تحديث الدخل" },
  "Pengeluaran diperbarui": { en: "Expense updated", ar: "تم تحديث المصروف" },
  "Transfer diperbarui": { en: "Transfer updated", ar: "تم تحديث التحويل" },
  "Transaksi diperbarui": { en: "Transaction updated", ar: "تم تحديث المعاملة" },
  "Dompet diperbarui": { en: "Wallet updated", ar: "تم تحديث المحفظة" },
  "Piutang baru ditambahkan": { en: "New receivable added", ar: "تمت إضافة مبلغ مستحق جديد" },
  "Data piutang diperbarui": { en: "Receivable updated", ar: "تم تحديث بيانات المبلغ المستحق" },
  "Utang baru ditambahkan": { en: "New debt added", ar: "تمت إضافة دين جديد" },
  "Data utang diperbarui": { en: "Debt updated", ar: "تم تحديث بيانات الدين" },
  "Anggaran harian terlampaui": { en: "Daily budget exceeded", ar: "تم تجاوز الميزانية اليومية" },
  "Pengeluaran hari ini mendekati batas anggaran harian": { en: "Today's spending is approaching the daily budget limit", ar: "إنفاق اليوم يقترب من حد الميزانية اليومية" },
  "Tagihan rutin baru ditambahkan": { en: "New recurring bill added", ar: "تمت إضافة فاتورة متكررة جديدة" },
  "Tagihan rutin diperbarui": { en: "Recurring bill updated", ar: "تم تحديث الفاتورة المتكررة" },
  "Target impian diperbarui": { en: "Financial goal updated", ar: "تم تحديث الهدف المالي" },
  "Kategori transaksi diperbarui": { en: "Transaction categories updated", ar: "تم تحديث فئات المعاملات" },
  "Anggaran diperbarui": { en: "Budget updated", ar: "تم تحديث الميزانية" },
});

export function localizeActivityLabel(value: string, languageValue: unknown): string {
  const language = normalizePushLanguage(languageValue);
  const label = String(value || "Aktivitas akun diperbarui").slice(0, 100);
  if (language === "id") return label;

  const separator = label.indexOf(" · ");
  const prefix = separator >= 0 ? label.slice(0, separator) : label;
  const userSuffix = separator >= 0 ? label.slice(separator + 3) : "";
  const known = ACTIVITY_TRANSLATIONS[prefix]?.[language];
  if (known) return known + (userSuffix ? " · " + userSuffix : "");

  const exceeded = label.match(/^Anggaran (.+) terlampaui$/);
  if (exceeded) {
    const category = exceeded[1];
    return language === "en"
      ? "Budget " + category + " exceeded"
      : "تم تجاوز حد ميزانية " + category;
  }
  const approaching = label.match(/^Anggaran (.+) mendekati batas$/);
  if (approaching) {
    const category = approaching[1];
    return language === "en"
      ? "Budget " + category + " is approaching its limit"
      : "ميزانية " + category + " تقترب من حدها";
  }
  return label;
}

export function localizeActivityNotification(
  value: string,
  languageValue: unknown,
): { title: string; body: string } {
  const language = normalizePushLanguage(languageValue);
  return {
    title: language === "en" ? "YUFA Finance activity"
      : language === "ar" ? "نشاط YUFA Finance" : "Aktivitas YUFA Finance",
    body: localizeActivityLabel(value, language),
  };
}
