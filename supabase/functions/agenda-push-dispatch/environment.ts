export function resolveSupabaseSecretKey(
  secretKeysValue: string | undefined,
  legacyServiceRoleValue: string | undefined,
): string {
  if (secretKeysValue !== undefined) {
    if (!secretKeysValue.trim()) return "";
    try {
      const parsed = JSON.parse(secretKeysValue) as Record<string, unknown>;
      const value = parsed.default;
      return typeof value === "string" ? value.trim() : "";
    } catch {
      return "";
    }
  }
  return typeof legacyServiceRoleValue === "string" ? legacyServiceRoleValue.trim() : "";
}
