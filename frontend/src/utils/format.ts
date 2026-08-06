/**
 * Format a percentage number consistently across the app.
 *
 * Rules:
 * - null / undefined → "—" (no data)
 * - very small non-zero values still show at least 2 decimals so tiny moves are visible
 * - integer values (e.g. 25) display as "25%" (no trailing zeros)
 * - otherwise 2 decimal places
 * - optional "+" prefix for positive values
 */
export function formatPct(
  value: number | null | undefined,
  opts: { showSign?: boolean; decimals?: number; placeholder?: string } = {},
): string {
  const { showSign = false, decimals = 2, placeholder = "—" } = opts;
  if (value === null || value === undefined || Number.isNaN(value)) return placeholder;

  // Round to given decimals
  const rounded = Number(value.toFixed(decimals));
  const abs = Math.abs(rounded);

  let str: string;
  if (Number.isInteger(rounded)) {
    str = `${rounded}%`;
  } else {
    str = `${rounded.toFixed(decimals)}%`;
  }
  if (showSign && rounded > 0) return `+${str}`;
  // Ensure very tiny non-zero raw values still show, not "0%"
  if (rounded === 0 && Math.abs(value) > 0) {
    // Show with more decimals if truncation ate the value
    const extra = value.toFixed(decimals + 2);
    return showSign && Number(extra) > 0 ? `+${extra}%` : `${extra}%`;
  }
  return str;
}

/**
 * Same but with an explicit sign for zero-and-positive results.
 * Useful in gain/loss displays where the polarity itself matters.
 */
export function formatPctSigned(
  value: number | null | undefined,
  opts: { decimals?: number; placeholder?: string } = {},
): string {
  return formatPct(value, { ...opts, showSign: true });
}
