/** The checks behind the add-address page, kept apart from the screen. */

export type LatLng = { lat: number; lng: number };

export interface AddressFields {
  building: string;
  street: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
  saveAs: string;
}

export type AddressProblem = { field: keyof AddressFields; message: string };

/** What the map lookup last filled in, so typed text can be told apart from it. */
export type MapFields = Pick<AddressFields, 'area' | 'city' | 'state' | 'pincode'>;

/**
 * The one street line the server keeps. An edited address already has its area
 * in that line, so it is not added twice.
 */
export function streetLineOf(f: Pick<AddressFields, 'building' | 'street' | 'area'>): string {
  const area = f.area.trim();
  const typed = [f.building.trim(), f.street.trim()].filter((x) => x.length > 0).join(', ');
  return area.length > 0 && !typed.toLowerCase().includes(area.toLowerCase()) ? `${typed}, ${area}` : typed;
}

/** The first thing the customer still has to fix, or null. The server's own limits. */
export function addressProblem(f: AddressFields, type: string): AddressProblem | null {
  if (f.building.trim().length === 0) return { field: 'building', message: 'Enter your house, flat or building' };
  if (streetLineOf(f).length > 200) return { field: 'building', message: 'This address is too long. Please shorten it' };
  if (f.city.trim().length === 0) return { field: 'city', message: 'Enter the city' };
  if (f.state.trim().length === 0) return { field: 'state', message: 'Enter the state' };
  const pin = f.pincode.replace(/\s/g, '');
  if (pin.length > 0 && !/^[1-9]\d{5}$/.test(pin)) return { field: 'pincode', message: 'Enter a 6-digit pincode' };
  const name = f.saveAs.trim();
  if (type === 'Other' && (name.length === 0 || name.toLowerCase() === 'other')) {
    return { field: 'saveAs', message: 'Give this address a name, like "Mom\'s place"' };
  }
  return null;
}

/**
 * The fields after the pin moved: the new place's values, and nothing left of
 * the last place's. Text the customer typed is kept where the map has no answer.
 */
export function filledFromMap(now: MapFields, last: MapFields, found: MapFields): MapFields {
  const pick = (k: keyof MapFields) => (found[k].length > 0 ? found[k] : now[k] === last[k] ? '' : now[k]);
  return { area: pick('area'), city: pick('city'), state: pick('state'), pincode: pick('pincode') };
}

/** Whether the customer typed another town than the one the pin is in. */
export function typedAnotherPlace(now: MapFields, last: MapFields): boolean {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  return !same(now.city, last.city) || !same(now.state, last.state) || !same(now.pincode, last.pincode);
}

export function metersBetween(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.sqrt(x * x + y * y) * 6371000;
}

/** Taller than this (about 6 km), the map is too far out for the pin to mean a door. */
export const maxPinLatitudeDelta = 0.06;

/**
 * What a resting map means for the pin.
 *  - 'same': still on the spot already looked up (a zoom, or our own camera move)
 *  - 'tooFar': moved, but zoomed out too far to be a delivery point
 *  - 'moved': a new spot to look up
 */
export function pinMove(p: {
  center: LatLng;
  latitudeDelta: number;
  resolved: LatLng | null;
  byFinger: boolean;
}): 'same' | 'tooFar' | 'moved' {
  // Our own camera moves land a few metres off; a finger means every metre.
  if (p.resolved != null && metersBetween(p.center, p.resolved) < (p.byFinger ? 1 : 15)) return 'same';
  return p.latitudeDelta > maxPinLatitudeDelta ? 'tooFar' : 'moved';
}
