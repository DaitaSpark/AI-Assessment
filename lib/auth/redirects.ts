/**
 * Only allow same-site relative redirect targets ("/org", "/admin/x?y=1").
 * Blocks open redirects such as "//evil.com" or "https://evil.com".
 */
export function safeNextPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}
