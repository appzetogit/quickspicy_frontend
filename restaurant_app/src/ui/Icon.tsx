/**
 * Flutter `Icon(Icons.xxx)` → `<Icon name="xxx" />`, using the Flutter icon name
 * verbatim (e.g. "home_rounded", "local_offer_outlined", "arrow_back_ios_new").
 *
 * Resolves to the closest Material Icons glyph (rounded / sharp / outlined
 * variants share base glyphs in the vector-icons set), then falls back to
 * Material Community Icons. Cupertino icons: pass `name="cupertino:xxx"`; they
 * are mapped to Ionicons.
 */
import React from 'react';
// One import per set: the package's index pulls in all nineteen icon fonts
// (about 4 MB), and only these three are used.
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { StyleProp, TextStyle } from 'react-native';

export interface IconProps {
  name: string;
  size?: number;
  color?: string;
  style?: StyleProp<TextStyle>;
}

const mi = MaterialIcons.glyphMap as Record<string, number>;
const mci = MaterialCommunityIcons.glyphMap as Record<string, number>;
const ion = Ionicons.glyphMap as Record<string, number>;

/** Hand mappings for Flutter names that don't convert mechanically. */
const OVERRIDES: Record<string, string> = {
  arrow_back_ios_new: 'arrow-back-ios',
  arrow_back_ios_new_rounded: 'arrow-back-ios',
  arrow_forward_ios_rounded: 'arrow-forward-ios',
  keyboard_arrow_right_rounded: 'keyboard-arrow-right',
  star_rounded: 'star',
  star_half_rounded: 'star-half',
  favorite_border_rounded: 'favorite-border',
  favorite_outline: 'favorite-border',
  favorite_outline_rounded: 'favorite-border',
  shopping_bag_outlined: 'shopping-bag',
  person_outline_rounded: 'person-outline',
  person_outline: 'person-outline',
  delete_outline: 'delete-outline',
  delete_outline_rounded: 'delete-outline',
  info_outline: 'info-outline',
  info_outline_rounded: 'info-outline',
  error_outline: 'error-outline',
  error_outline_rounded: 'error-outline',
  help_outline: 'help-outline',
  help_outline_rounded: 'help-outline',
  check_circle_outline: 'check-circle-outline',
  check_circle_outline_rounded: 'check-circle-outline',
  add_circle_outline: 'add-circle-outline',
  add_circle_outline_rounded: 'add-circle-outline',
  remove_circle_outline: 'remove-circle-outline',
  lock_outline: 'lock-outline',
  lock_outline_rounded: 'lock-outline',
  mail_outline: 'mail-outline',
  mail_outline_rounded: 'mail-outline',
  chat_bubble_outline: 'chat-bubble-outline',
  chat_bubble_outline_rounded: 'chat-bubble-outline',
  notifications_none: 'notifications-none',
  notifications_none_rounded: 'notifications-none',
  local_offer_outlined: 'local-offer',
  receipt_long_outlined: 'receipt-long',
  storefront_outlined: 'storefront',
  restaurant_menu_rounded: 'restaurant-menu',
  copy_rounded: 'content-copy',
  copy: 'content-copy',
};

const CUPERTINO: Record<string, string> = {
  back: 'chevron-back',
  forward: 'chevron-forward',
  search: 'search',
  heart: 'heart-outline',
  heart_fill: 'heart',
  share: 'share-outline',
  mic: 'mic-outline',
  mic_fill: 'mic',
  location: 'location-outline',
  location_solid: 'location',
  bag: 'bag-outline',
  cart: 'cart-outline',
  person: 'person-outline',
  star_fill: 'star',
  clock: 'time-outline',
  phone: 'call-outline',
  xmark: 'close',
  checkmark: 'checkmark',
};

type Resolved = { set: 'mi' | 'mci' | 'ion'; glyph: string };
const cache = new Map<string, Resolved>();

function resolve(name: string): Resolved {
  const hit = cache.get(name);
  if (hit) return hit;
  let res: Resolved | undefined;

  if (name.startsWith('cupertino:')) {
    const n = name.slice('cupertino:'.length);
    const g = CUPERTINO[n] ?? n.replace(/_/g, '-');
    res = ion[g] !== undefined ? { set: 'ion', glyph: g } : { set: 'ion', glyph: 'help-circle-outline' };
  } else {
    const override = OVERRIDES[name];
    if (override && mi[override] !== undefined) res = { set: 'mi', glyph: override };
    if (!res) {
      const base = name.replace(/_/g, '-');
      const stripped = base.replace(/-(rounded|sharp|outlined)$/, '');
      const candidates = [
        base,
        stripped,
        name.endsWith('_outlined') ? `${stripped}-outline` : '',
        name.endsWith('_outlined') ? `${stripped}-outlined` : '',
        stripped.replace(/-outline$/, ''),
      ].filter(Boolean);
      for (const c of candidates) {
        if (mi[c] !== undefined) {
          res = { set: 'mi', glyph: c };
          break;
        }
      }
      if (!res) {
        for (const c of candidates) {
          if (mci[c] !== undefined) {
            res = { set: 'mci', glyph: c };
            break;
          }
        }
      }
    }
  }
  if (!res) {
    if (__DEV__) console.warn(`[Icon] no glyph for "${name}"`);
    res = { set: 'mi', glyph: 'help-outline' };
  }
  cache.set(name, res);
  return res;
}

export function Icon({ name, size = 24, color, style }: IconProps) {
  const { set, glyph } = resolve(name);
  if (set === 'mci') return <MaterialCommunityIcons name={glyph as any} size={size} color={color} style={style} />;
  if (set === 'ion') return <Ionicons name={glyph as any} size={size} color={color} style={style} />;
  return <MaterialIcons name={glyph as any} size={size} color={color} style={style} />;
}
