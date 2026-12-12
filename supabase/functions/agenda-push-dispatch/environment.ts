export function resolveSupabaseSecretKey(
  secretKeysValue: string | undefined,
  legacyServiceRoleValue: string | undefined,
): string {
  if (secretKeysValue !== undefined && secretKeysValue.trim()) {
    try {
      const parsed = JSON.parse(secretKeysValue) as Record<string, unknown>;
      if (Object.prototype.hasOwnProperty.call(parsed, "default")) {
        const value = parsed.default;
        return typeof value === "string" ? value.trim() : "";
      }
    } catch {
      return "";
    }
  }
  return typeof legacyServiceRoleValue === "string" ? legacyServiceRoleValue.trim() : "";
}
