import { resolveSupabaseSecretKey } from "./environment.ts";
import {
  localizeActivityNotification,
  localizeActivityLabel,
  localizeAgendaReminder,
  localizeFinancialReminder,
  normalizePushLanguage,
} from "./localization.ts";

Deno.test("push language accepts only the three approved locales", () => {
  if (normalizePushLanguage("en-US") !== "en") throw new Error("English locale must normalize to en");
  if (normalizePushLanguage("ar-EG") !== "ar") throw new Error("Arabic locale must normalize to ar");
  if (normalizePushLanguage("id-ID") !== "id") throw new Error("Indonesian locale must normalize to id");
  if (normalizePushLanguage("fr-FR") !== "id") throw new Error("Unsupported locale must fall back to id");
});

Deno.test("agenda reminders preserve user content and localize reminder copy", () => {
  const english = localizeAgendaReminder("Doctor visit", "09:30", "30_MINUTES", "en");
  if (english.title !== "Agenda starts in 30 minutes") throw new Error("English agenda title mismatch");
  if (english.body !== "Doctor visit · Starts at 09:30") throw new Error("English agenda body mismatch");

  const arabic = localizeAgendaReminder("موعد الطبيب", "09:30", "AT_START", "ar");
  if (arabic.title !== "يبدأ الموعد الآن") throw new Error("Arabic agenda title mismatch");
  if (!arabic.body.includes("موعد الطبيب") || !arabic.body.includes("09:30")) throw new Error("Arabic agenda body lost user content");

  const indonesian = localizeAgendaReminder("Konsultasi", "10:00", "AT_START", "id");
  if (indonesian.title !== "Agenda dimulai sekarang") throw new Error("Indonesian fallback title mismatch");
});

Deno.test("financial reminders never expose bill titles or counterparties on lock screens", () => {
  const bill = { reminder_kind:"DUE_TODAY" as const, title:"Sewa rumah - Rahasia", body:"Sewa rumah Rahasia jatuh tempo hari ini." };
  const englishBill = localizeFinancialReminder(bill, "en");
  if (englishBill.title !== "Financial reminder" || englishBill.body !== "A bill or payment is due today.") {
    throw new Error("English financial reminder must use generic copy");
  }

  const debt = { reminder_kind:"ONE_DAY_BEFORE" as const, title:"Utang kepada Ahmad", body:"Utang kepada Ahmad jatuh tempo besok." };
  const arabicDebt = localizeFinancialReminder(debt, "ar");
  if (arabicDebt.title !== "تذكير مالي" || arabicDebt.body !== "هناك فاتورة أو دفعة مستحقة غدًا.") {
    throw new Error("Arabic financial reminder must use generic copy");
  }

  const indonesian = localizeFinancialReminder(debt, "id");
  if (indonesian.title !== "Pengingat keuangan" || indonesian.body !== "Ada tagihan atau kewajiban yang jatuh tempo besok.") {
    throw new Error("Indonesian financial reminder must use generic copy");
  }
  for (const notice of [englishBill, arabicDebt, indonesian]) {
    if (JSON.stringify(notice).includes("Ahmad") || JSON.stringify(notice).includes("Sewa rumah")) {
      throw new Error("Financial reminder leaked user-controlled content");
    }
  }
});

Deno.test("activity notifications allow only exact server-defined privacy-safe labels", () => {
  if (localizeActivityLabel("Pemasukan baru berhasil dicatat", "en") !== "New income recorded") {
    throw new Error("English activity label mismatch");
  }
  if (localizeActivityLabel("Pengeluaran baru berhasil dicatat", "ar") !== "تم تسجيل مصروف جديد") {
    throw new Error("Arabic activity label mismatch");
  }
  const withSuffix = localizeActivityLabel("Pemasukan baru berhasil dicatat · Freelance", "en");
  if (withSuffix !== "YUFA Finance activity updated") throw new Error("User-provided suffix must be discarded");
  const dynamicBudget = localizeActivityLabel("Anggaran Makanan terlampaui", "en");
  if (dynamicBudget !== "YUFA Finance activity updated") throw new Error("Dynamic category must be discarded");
  const dynamicBudgetArabic = localizeActivityLabel("Anggaran Makanan mendekati batas", "ar");
  if (dynamicBudgetArabic !== "تم تحديث نشاط YUFA Finance") throw new Error("Arabic dynamic category must be discarded");
  const unknown = "Label khusus berisi data pribadi";
  if (localizeActivityLabel(unknown, "id") !== "Aktivitas umum YUFA Finance diperbarui") {
    throw new Error("Unknown label must use the generic Indonesian fallback");
  }
  const notice = localizeActivityNotification("Agenda berhasil ditambahkan", "en");
  if (notice.title !== "YUFA Finance activity" || notice.body !== "Agenda added") {
    throw new Error("Activity notification localization mismatch");
  }
});

Deno.test("Supabase Edge Function accepts new secret API keys and safely falls back to the legacy service role key", () => {
  if (resolveSupabaseSecretKey('{"default":"sb_secret_production"}', "legacy-key") !== "sb_secret_production") {
    throw new Error("New default Supabase secret key was not selected");
  }
  if (resolveSupabaseSecretKey(undefined, "legacy-service-role") !== "legacy-service-role") {
    throw new Error("Legacy service role fallback mismatch");
  }
  if (resolveSupabaseSecretKey("not-json", "legacy-service-role") !== "") {
    throw new Error("Malformed new secret key configuration must fail closed");
  }
  if (resolveSupabaseSecretKey('{"other":"sb_secret_other"}', "legacy-service-role") !== "legacy-service-role") {
    throw new Error("Legacy service role should remain available when no default secret key is configured");
  }
  if (resolveSupabaseSecretKey("{}", "legacy-service-role") !== "legacy-service-role") {
    throw new Error("Empty secret key map should use the supported legacy fallback");
  }
  if (resolveSupabaseSecretKey('{"default":""}', "legacy-service-role") !== "") {
    throw new Error("An explicitly empty default secret key must fail closed");
  }
});
