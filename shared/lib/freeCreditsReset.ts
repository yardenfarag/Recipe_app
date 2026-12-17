/** When the free credits come back: the start of next month, UTC (quotas.ts counts months in UTC). */
export function nextFreeReset(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

/** "December 1", "1 de diciembre", "1 בדצמבר". */
export function formatResetDate(date: Date, language: string): string {
  return new Intl.DateTimeFormat(language, { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(date);
}
