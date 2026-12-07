/**
 * Rupee amount for display, without the ₹: paise shown only when there are
 * any. 92.5 → "92.50", 92 → "92", 92.499 → "92.50". Was a raw "92.5" in the
 * new-order popup and an always-2-decimals "92.00" elsewhere.
 */
export function rupees(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const paise = Math.round(v * 100);
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

/** [rupees] for a push/socket field that may be a number or a numeric string; '' stays ''. */
export function rupeesText(raw: unknown): string {
  const t = raw == null ? '' : String(raw).trim();
  const n = Number(t);
  return t.length > 0 && Number.isFinite(n) ? rupees(n) : t;
}
