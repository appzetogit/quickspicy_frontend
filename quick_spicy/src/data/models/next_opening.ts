import { asList, isMap, type Json } from './json_utils';

export const switchedOffLabel = 'Temporarily closed · back shortly';

/**
 * "Opening today at 4 PM", "Opening tomorrow at 8 AM", "Opening Monday at
 * 9 AM" — when a closed restaurant next opens, from its own timings as the
 * API sends them (`outletTimings` per day, else `openingTime`/`openDays`).
 *
 * [reason] is the server's `openStatusReason`. A restaurant switched off by
 * hand inside its hours ("not-accepting-orders") can come back any minute,
 * so it gets [switchedOffLabel] rather than a time it may not keep.
 * Empty when nothing can be worked out.
 */
export function nextOpeningLabel(json: Json, { now, reason = '' }: { now?: Date | null; reason?: string } = {}): string {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const at = now ?? new Date();
  const timings: Json = isMap(json['outletTimings']) ? json['outletTimings'] : {};
  const openDaysList = asList(json['openDays']);
  const openDays = openDaysList != null ? new Set(openDaysList.map((e) => `${e}`)) : null;

  const minutes = (hhmm: unknown): number | null => {
    const m = /^(\d{1,2}):(\d{2})/.exec(`${hhmm ?? ''}`);
    return m == null ? null : parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  };

  // Each day's opening windows as [open, close] minutes past midnight.
  const windows = (day: string): Array<[number, number]> => {
    const t = timings[day];
    if (isMap(t)) {
      if (t['isOpen'] === false) return [];
      const slots = asList(t['slots'])?.filter(isMap) ?? [];
      const list: Array<[number, number]> = [];
      for (const s of slots) {
        const o = minutes(s['open']);
        const c = minutes(s['close']);
        if (o != null && c != null) list.push([o, c]);
      }
      if (list.length > 0) return list.sort((a, b) => a[0] - b[0]);
      const o = minutes(t['openingTime']),
        c = minutes(t['closingTime']);
      return o == null || c == null ? [] : [[o, c]];
    }
    if (openDays != null && openDays.size > 0 && !openDays.has(day)) return [];
    const o = minutes(json['openingTime']),
      c = minutes(json['closingTime']);
    return o == null || c == null ? [] : [[o, c]];
  };

  const clock = (m: number): string => {
    const h = Math.trunc(m / 60),
      min = m % 60;
    const h12 = h % 12 === 0 ? 12 : h % 12;
    const suffix = h >= 12 ? 'PM' : 'AM';
    return min === 0 ? `${h12} ${suffix}` : `${h12}:${min.toString().padStart(2, '0')} ${suffix}`;
  };

  const nowMin = at.getHours() * 60 + at.getMinutes();
  // Dart weekday: Monday = 1 … Sunday = 7; JS getDay: Sunday = 0.
  const weekday = at.getDay() === 0 ? 7 : at.getDay();
  const today = days[weekday - 1];

  if (reason === 'not-accepting-orders' && windows(today).some((w) => nowMin >= w[0] && nowMin < w[1])) {
    return switchedOffLabel;
  }

  for (let offset = 0; offset < 8; offset++) {
    const day = days[(weekday - 1 + offset) % 7];
    for (const w of windows(day)) {
      if (offset === 0 && w[0] <= nowMin) continue;
      const when = offset === 0 ? 'today' : offset === 1 ? 'tomorrow' : day;
      return `Opening ${when} at ${clock(w[0])}`;
    }
  }
  return '';
}
