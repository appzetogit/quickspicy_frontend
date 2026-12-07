/**
 * Dart-semantics helpers shared by the model ports (no Dart counterpart file).
 *
 * Dart casts like `json['x'] as num?` throw on a wrong type; these helpers
 * return null instead (RN: slightly more lenient than the Dart parse).
 */

export type Json = Record<string, any>;

/** `v is Map` */
export function isMap(v: unknown): v is Json {
  return v != null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);
}

/** `(v as Map).cast<String, dynamic>()` */
export function asMap(v: unknown): Json {
  return isMap(v) ? v : {};
}

/** `v as num?` */
export function asNum(v: unknown): number | null {
  return typeof v === 'number' && !isNaN(v) ? v : null;
}

/** `(v as num?)?.toInt()` */
export function asInt(v: unknown): number | null {
  const n = asNum(v);
  return n == null ? null : Math.trunc(n);
}

/** `v as String?` */
export function asString(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

/** `v as bool?` */
export function asBool(v: unknown): boolean | null {
  return typeof v === 'boolean' ? v : null;
}

/** `v as List?` */
export function asList(v: unknown): any[] | null {
  return Array.isArray(v) ? v : null;
}

/** Dart `double.tryParse` (surrounding whitespace allowed). */
export function tryParseDouble(s: string | null | undefined): number | null {
  if (s == null) return null;
  const t = s.trim();
  if (t.length === 0) return null;
  if (t === 'NaN') return NaN;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t) && !/^[+-]?Infinity$/.test(t)) return null;
  const n = Number(t);
  return isNaN(n) ? null : n;
}

/** Dart `int.tryParse` (surrounding whitespace allowed). */
export function tryParseInt(s: string | null | undefined): number | null {
  if (s == null) return null;
  const t = s.trim();
  if (/^[+-]?\d+$/.test(t)) return parseInt(t, 10);
  if (/^[+-]?0[xX][0-9a-fA-F]+$/.test(t)) {
    const neg = t.startsWith('-');
    const n = parseInt(t.replace(/^[+-]?0[xX]/, ''), 16);
    return neg ? -n : n;
  }
  return null;
}

/** Dart `num.round()` — half away from zero. */
export function dartRound(n: number): number {
  return n < 0 ? -Math.round(-n) : Math.round(n);
}

/** Dart `num.toStringAsFixed`. */
export function toStringAsFixed(n: number, digits: number): string {
  return n.toFixed(digits);
}

/** Dart `DateTime.tryParse`. Date-only and offset-less strings are local time, as in Dart. */
export function tryParseDate(s: unknown): Date | null {
  if (typeof s !== 'string') return null;
  let t = s.trim();
  if (t.length === 0) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (dateOnly) {
    const d = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
    return isNaN(d.getTime()) ? null : d;
  }
  // Dart accepts a space between date and time.
  t = t.replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T');
  const d = new Date(t);
  return isNaN(d.getTime()) ? null : d;
}

/** Dart `DateTime.parse` — throws on bad input. */
export function parseDate(s: unknown): Date {
  const d = tryParseDate(s);
  if (d == null) throw new Error(`Invalid date format: ${s}`);
  return d;
}

/** Dart `Object.toString()` for a JSON value. */
export function str(v: unknown): string {
  if (v == null) return 'null';
  if (typeof v === 'object') {
    try {
      return JSON.stringify(v);
    } catch (_) {
      return String(v);
    }
  }
  return String(v);
}

/** Dart `v?.toString()` */
export function strOrNull(v: unknown): string | null {
  return v == null ? null : str(v);
}
