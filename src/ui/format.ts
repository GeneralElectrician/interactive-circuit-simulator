/** Number formatting for the panels. */
export function fmt(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  const v = Math.abs(value) < 10 ** -(digits + 1) ? 0 : value;
  return v.toFixed(digits);
}

export function fmtOhms(r: number): string {
  if (!Number.isFinite(r)) return '∞ Ω';
  if (r >= 1e6) return `${fmt(r / 1e6, 2)} MΩ`;
  if (r >= 1e3) return `${fmt(r / 1e3, 2)} kΩ`;
  if (r < 1) return `${fmt(r * 1e3, 1)} mΩ`;
  return `${fmt(r, 1)} Ω`;
}
