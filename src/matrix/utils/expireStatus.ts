import { getExpireDaysRemaining } from "@/matrix/utils/format";

export function getExpireTextColor(iso: string | null | undefined, now = Date.now()): string {
  const daysRemaining = getExpireDaysRemaining(iso, now);
  if (daysRemaining === null || daysRemaining > 30) return "var(--foreground)";
  if (daysRemaining <= 7) return "var(--ts-readable-error)";
  return "var(--ts-readable-warning)";
}
