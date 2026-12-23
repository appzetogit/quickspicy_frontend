import { ApiConfig } from '../../core/config/api_config';
import { asString, isMap, str, type Json } from './json_utils';

/** A promotional banner shown in the home carousel, uploaded by an admin. */
export class PromoBannerModel {
  constructor(p: {
    id: string;
    imageUrl: string;
    title?: string;
    ctaLink?: string;
    zoneId?: string;
    placement?: string;
    videoUrl?: string;
  }) {
    this.id = p.id;
    this.imageUrl = p.imageUrl;
    this.title = p.title ?? '';
    this.ctaLink = p.ctaLink ?? '';
    this.zoneId = p.zoneId ?? '';
    this.placement = p.placement ?? 'home';
    this.videoUrl = p.videoUrl ?? '';
  }

  /**
   * The clip of an admin's video banner, empty for a picture. [imageUrl] is
   * then its poster, or empty when the admin gave none.
   */
  readonly videoUrl: string;

  /** Has a picture or a clip to show. */
  get hasMedia(): boolean {
    return this.imageUrl.length > 0 || this.videoUrl.length > 0;
  }

  /**
   * Where the admin placed it: `home` (the Home carousel) or `tracking`
   * (the paid slots on the order tracking page).
   */
  readonly placement: string;

  /** The delivery zone the admin made this banner for; empty means every zone. */
  readonly zoneId: string;

  /**
   * Whether to show it to a customer in [currentZoneId] (null: no zone —
   * out of coverage or not detected), so a zone's banner only shows there.
   */
  showsIn(currentZoneId: string | null | undefined): boolean {
    return this.zoneId.length === 0 || this.zoneId === currentZoneId;
  }

  readonly id: string;
  readonly imageUrl: string;
  readonly title: string;

  /**
   * Optional destination. Empty means the banner is decorative and should not
   * react to taps at all — showing a pressed state for a banner that goes
   * nowhere reads as a broken link.
   */
  readonly ctaLink: string;

  /**
   * In-app routes a banner is allowed to open.
   *
   * Whitelisted rather than pushed blindly because an unknown path would show
   * a raw "page not found" screen. Admins type these by hand, and some existing
   * banners point at web paths (/food/user/offers) that only exist on the
   * website — those must be inert, not a broken screen.
   */
  private static readonly _appRoutePrefixes = new Set<string>([
    '/home',
    '/search',
    '/cart',
    '/orders',
    '/all-offers',
    '/store-99',
    '/discount',
    '/favorites',
    '/wallet',
    '/referral',
    '/refer-earn',
    '/restaurant-detail',
    '/food-detail',
    '/notifications',
    '/buy-again',
  ]);

  /**
   * Admins are told to use the website's path shape for a restaurant link
   * (see OFFER_BANNERS_FLUTTER.md), which this app names differently — map
   * it to the real in-app route instead of leaving every such banner inert.
   */
  private static readonly _restaurantWebPath = /^\/food\/user\/restaurants\/([^/?]+)\/?$/;

  /**
   * Where a tap should go, or null when the banner is decorative.
   *
   * Returns the link itself for a valid in-app route, or an http(s) URL to be
   * opened externally. Anything else resolves to null so the banner simply
   * does not respond.
   */
  get destination(): string | null {
    const link = this.ctaLink.trim();
    if (link.length === 0) return this._fromTitle;
    return PromoBannerModel.resolveLink(link);
  }

  /**
   * An admin-entered link as an in-app route or http(s) URL, or null when it
   * leads nowhere this app can open. Shared by banners and push taps.
   */
  static resolveLink(raw: string): string | null {
    const link = raw.trim();
    if (link.length === 0) return null;

    if (link.startsWith('/')) {
      const restaurantMatch = PromoBannerModel._restaurantWebPath.exec(link);
      if (restaurantMatch != null) {
        return `/restaurant-detail/${restaurantMatch[1]}`;
      }

      let matches = false;
      for (const p of PromoBannerModel._appRoutePrefixes) {
        if (link === p || link.startsWith(`${p}/`) || link.startsWith(`${p}?`)) {
          matches = true;
          break;
        }
      }
      return matches ? link : null;
    }

    // Dart `Uri.tryParse(link).scheme` (lower-cased).
    const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(link)?.[1]?.toLowerCase();
    if (scheme === 'http' || scheme === 'https') {
      return link;
    }
    return null;
  }

  get isTappable(): boolean {
    return this.destination != null;
  }

  /**
   * A card the admin gave no link: read what it promises from its title.
   * "20% off" lists restaurants with at least that discount; "Under ₹49"
   * lists dishes up to that price.
   */
  private get _fromTitle(): string | null {
    const t = this.title.toLowerCase();
    const under = /under\s*(?:rs\.?|₹)?\s*(\d+)/.exec(t);
    if (under != null) return `/store-99?maxPrice=${under[1]}`;
    const pct = /(\d{1,2})\s*%/.exec(t);
    if (pct != null) return `/discount/${pct[1]}`;
    return null;
  }

  /**
   * The restaurant this banner advertises — its slug or id, lower-cased — or
   * null when it leads anywhere else.
   */
  get linkedRestaurant(): string | null {
    const link = this.ctaLink.trim();
    const match = PromoBannerModel._restaurantWebPath.exec(link) ?? /^\/restaurant-detail\/([^/?]+)/.exec(link);
    return match?.[1]?.toLowerCase() ?? null;
  }

  static fromApi(json: Json): PromoBannerModel {
    const z = json['zoneId'];
    // Stored as `imageUrl` on this model, unlike dishes which use `image`.
    // resolveMedia handles both absolute URLs and upload-relative paths.
    const image = ApiConfig.resolveMedia(asString(json['imageUrl'] ?? json['image']));
    // A video banner uploaded without a poster sends the clip as its image too:
    // drawn as a picture, it showed nothing at all.
    const video =
      `${json['mediaType'] ?? ''}`.toLowerCase() === 'video'
        ? ApiConfig.resolveMedia(asString(json['videoUrl'])) || image
        : '';
    return new PromoBannerModel({
      id: str(json['_id'] ?? json['id'] ?? ''),
      imageUrl: image === video ? '' : image,
      videoUrl: video,
      title: str(json['title'] ?? ''),
      ctaLink: str(json['ctaLink'] ?? ''),
      placement: `${json['placement'] ?? 'home'}`.trim().toLowerCase(),
      zoneId: isMap(z) ? `${z['_id'] ?? z['id'] ?? ''}` : z != null ? str(z) : '',
    });
  }
}
