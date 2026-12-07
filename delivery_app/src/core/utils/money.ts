/** ₹ amount as charged: whole rupees when exact, otherwise to the paisa (₹508.25, never ₹508). */
export function rupees(amount: number): string {
  const v = Math.round((Number(amount) || 0) * 100) / 100;
  return `₹${Number.isInteger(v) ? v.toFixed(0) : v.toFixed(2)}`;
}
