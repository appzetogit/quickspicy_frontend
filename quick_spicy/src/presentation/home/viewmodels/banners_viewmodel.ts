import { FutureProvider, Provider } from '../../../core/state/riverpod';
import type { PromoBannerModel } from '../../../data/models/promo_banner_model';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import { catalogRemoteDataSourceProvider } from '../../../di/catalog_providers';
import { asDataValue, homeViewModelProvider } from './home_viewmodel';
import { currentZoneIdProvider } from './zone_viewmodel';

/**
 * Hero banner image URLs from `GET /food/hero-banners/public`.
 *
 * Returns an empty list on failure so the header falls back to its video
 * slide rather than showing a broken carousel.
 */
export const heroBannersProvider = FutureProvider<string[]>(async (ref) => {
  try {
    return await ref.watch(catalogRemoteDataSourceProvider).getHeroBannerImages();
  } catch {
    return [];
  }
});

/**
 * Hero banners as full models (image, title, link) for the home header and
 * carousel. Scoped to the current zone like the promo banners; empty on
 * failure so both sections simply hide.
 */
export const heroBannerModelsProvider = FutureProvider<PromoBannerModel[]>(async (ref) => {
  try {
    const zoneId = ref.watch(currentZoneIdProvider);
    const banners = await ref.watch(catalogRemoteDataSourceProvider).getHeroBanners();
    return banners.filter((b: PromoBannerModel) => b.showsIn(zoneId));
  } catch {
    return [];
  }
});

/**
 * Admin-uploaded promo banners for the home carousel.
 *
 * Returns an empty list on failure, like the hero provider above: the section
 * hides itself when there is nothing to show, so a banner outage costs a strip
 * of the home screen rather than an error state in the middle of it.
 */
export const promoBannersProvider = FutureProvider<PromoBannerModel[]>(async (ref) => {
  try {
    const zoneId = ref.watch(currentZoneIdProvider);
    const banners = await ref.watch(catalogRemoteDataSourceProvider).getPromoBanners({ zoneId });
    // A zone's banners show only in that zone. The server returns every zone's
    // when none is sent (out of coverage), which put them everywhere.
    return banners.filter((b: PromoBannerModel) => b.placement !== 'tracking' && b.showsIn(zoneId));
  } catch {
    return [];
  }
});

/**
 * Paid banners for the order tracking page — Home Promotion Banners the admin
 * placed on "tracking". Only those: a server that does not know placements
 * yet returns Home's banners, which must not be repeated here.
 */
export const trackingBannersProvider = FutureProvider<PromoBannerModel[]>(async (ref) => {
  const zoneId = ref.watch(currentZoneIdProvider);
  try {
    const banners = await ref
      .watch(catalogRemoteDataSourceProvider)
      .getPromoBanners({ zoneId, placement: 'tracking' });
    return banners.filter((b: PromoBannerModel) => b.placement === 'tracking' && b.showsIn(zoneId));
  } catch {
    return [];
  }
});

/**
 * [promoBannersProvider] minus banners for a restaurant that is closed right
 * now — offline, or past its hours. Home and Search both show this one, so a
 * banner hidden on one is hidden on the other.
 *
 * Only a restaurant the feed shows as closed is dropped. One the feed does
 * not include (outside this delivery area) is left alone.
 *
 * Until the restaurant feed has loaded, a banner that links to a restaurant
 * is held back: showing it on a guess flashed a closed restaurant's banner
 * for a moment on every refresh, then pulled it. Banners linking nowhere
 * show straight away.
 */
export const orderablePromoBannersProvider = Provider<PromoBannerModel[]>((ref) => {
  return withoutClosedRestaurants(
    asDataValue(ref.watch(promoBannersProvider)) ?? [],
    asDataValue(ref.watch(homeViewModelProvider).nearbyRestaurants) ?? null,
  );
});

/** The rule behind [orderablePromoBannersProvider], for any banner list. */
export function withoutClosedRestaurants(
  banners: PromoBannerModel[],
  restaurants: RestaurantModel[] | null | undefined,
): PromoBannerModel[] {
  if (restaurants == null) {
    return banners.filter((b) => b.linkedRestaurant == null);
  }

  const slug = (name: string) =>
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const closed = new Set<string>();
  for (const r of restaurants) {
    if (!r.isOpen || !r.isDeliverable) {
      closed.add(r.id.toLowerCase());
      closed.add(slug(r.name));
    }
  }
  return banners.filter((b) => {
    const target = b.linkedRestaurant;
    return target == null || !closed.has(target);
  });
}

/**
 * Admin-managed deal cards ("Items under ₹X" etc.) for the home deals row.
 *
 * Replaces the old hardcoded `deal_29.webp` / `deal_49.webp` assets, which
 * could only change by shipping a new app build. Empty on failure, same as
 * the providers above.
 */
export const dealBannersProvider = FutureProvider<PromoBannerModel[]>(async (ref) => {
  try {
    const zoneId = ref.watch(currentZoneIdProvider);
    const banners = await ref.watch(catalogRemoteDataSourceProvider).getDealBanners({ zoneId });
    return banners.filter((b: PromoBannerModel) => b.showsIn(zoneId));
  } catch {
    return [];
  }
});

/**
 * "Promotions Management → Offer Banners" — see OFFER_BANNERS_FLUTTER.md.
 * Zone-scoped like the deals row: watching [currentZoneIdProvider] means an
 * address change refetches automatically. Empty on failure, same as above.
 */
export const offerBannersProvider = FutureProvider<PromoBannerModel[]>(async (ref) => {
  const zoneId = ref.watch(currentZoneIdProvider);
  try {
    const banners = await ref.watch(catalogRemoteDataSourceProvider).getOfferBanners({ zoneId });
    return banners.filter((b: PromoBannerModel) => b.showsIn(zoneId));
  } catch {
    return [];
  }
});
