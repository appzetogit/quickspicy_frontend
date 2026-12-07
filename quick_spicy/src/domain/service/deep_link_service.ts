import { AppConstants } from '../../core/constants/app_constants';

/**
 * The parts of a Dart `Uri` the deep-link parsers read. Build one from a URL
 * string with [DeepLinkService.parseUri] (`new URL()` is unreliable in RN).
 */
export interface DeepLinkUri {
  scheme: string;
  host: string;
  path: string;
  pathSegments: string[];
  queryParameters: Record<string, string>;
}

function _decode(s: string): string {
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '));
  } catch (_) {
    return s;
  }
}

/**
 * Business logic and utility for product deep linking and sharing.
 *
 * Follows Clean Architecture guidelines (Domain layer — framework independent).
 */
export class DeepLinkService {
  static readonly appScheme = 'minto';

  /**
   * The host shared links are built on.
   *
   * Shared links MUST be https, not the minto:// custom scheme. WhatsApp, SMS,
   * Instagram and most other chat apps only turn http(s) URLs into tappable
   * links — a minto:// URL is delivered as inert plain text, which is exactly
   * what "the link isn't working" was. https also degrades usefully: a
   * recipient without the app installed lands on the web page instead of an
   * error, and the link previews with a title and image.
   *
   * Tracks the API host so a staging build shares staging links rather than
   * silently pointing testers at production.
   */
  static readonly webHost: string = AppConstants.hostUrl;

  static readonly playStoreUrl = 'https://play.google.com/store/apps/details?id=com.quickspicy.user';
  static readonly appStoreUrl = 'https://apps.apple.com/app/minto-food/id123456789';

  /**
   * Deep link to a single dish.
   *
   * The path and query deliberately mirror the app's existing `/food-detail`
   * route, so an incoming link resolves through the same builder as in-app
   * navigation with no separate parsing path to drift out of sync.
   */
  static generateProductDeepLink({ productId, restaurantId }: { productId: string; restaurantId: string }): string {
    const params: Array<[string, string]> = [['id', productId]];
    if (restaurantId.length > 0) params.push(['restaurantId', restaurantId]);
    const query = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
    return `${DeepLinkService.webHost}/food-detail?${query}`;
  }

  /** Deep link to a restaurant's page. */
  static generateRestaurantDeepLink({ restaurantId }: { restaurantId: string }): string {
    return `${DeepLinkService.webHost}/restaurant-detail/${restaurantId}`;
  }

  /**
   * Generates human-friendly share text containing product info and the deep link.
   *
   * The link goes last and on its own line: chat apps link-detect to the end of
   * the token, so trailing punctuation or text gets swallowed into the URL and
   * breaks it.
   */
  static generateProductShareText({
    productName,
    restaurantName,
    productId,
    restaurantId,
  }: {
    productName: string;
    restaurantName?: string | null;
    productId: string;
    restaurantId: string;
  }): string {
    const link = DeepLinkService.generateProductDeepLink({ productId, restaurantId });
    const prefix =
      restaurantName != null && restaurantName.length > 0
        ? `Check out "${productName}" from ${restaurantName} on Quick Spicy!`
        : `Check out "${productName}" on Quick Spicy!`;
    return `${prefix}\n\nOrder now on Quick Spicy:\n${link}`;
  }

  /** Generates human-friendly share text for a restaurant. */
  static generateRestaurantShareText({
    restaurantName,
    restaurantId,
    cuisines,
  }: {
    restaurantName: string;
    restaurantId: string;
    cuisines?: string | null;
  }): string {
    const link = DeepLinkService.generateRestaurantDeepLink({ restaurantId });
    const descriptor = cuisines != null && cuisines.length > 0 ? `${restaurantName} (${cuisines})` : restaurantName;
    return `Check out ${descriptor} on Quick Spicy!\n\nOrder now on Quick Spicy:\n${link}`;
  }

  /** RN: Dart `Uri.parse` for the fields the parsers below read. */
  static parseUri(url: string): DeepLinkUri {
    let rest = url.trim();
    const hashAt = rest.indexOf('#');
    if (hashAt >= 0) rest = rest.substring(0, hashAt);
    let query = '';
    const qAt = rest.indexOf('?');
    if (qAt >= 0) {
      query = rest.substring(qAt + 1);
      rest = rest.substring(0, qAt);
    }
    let scheme = '';
    const sm = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(rest);
    if (sm) {
      scheme = sm[1].toLowerCase();
      rest = rest.substring(sm[0].length);
    }
    let host = '';
    if (rest.startsWith('//')) {
      rest = rest.substring(2);
      const slash = rest.indexOf('/');
      let authority = slash >= 0 ? rest.substring(0, slash) : rest;
      rest = slash >= 0 ? rest.substring(slash) : '';
      const at = authority.lastIndexOf('@');
      if (at >= 0) authority = authority.substring(at + 1);
      host = authority.replace(/:\d*$/, '').toLowerCase();
    }
    const path = rest;
    const trimmed = path.startsWith('/') ? path.substring(1) : path;
    const pathSegments = trimmed.length === 0 ? [] : trimmed.split('/').map(_decode);
    const queryParameters: Record<string, string> = {};
    if (query.length > 0) {
      for (const pair of query.split('&')) {
        if (pair.length === 0) continue;
        const eq = pair.indexOf('=');
        const k = _decode(eq >= 0 ? pair.substring(0, eq) : pair);
        const v = _decode(eq >= 0 ? pair.substring(eq + 1) : '');
        if (!(k in queryParameters)) queryParameters[k] = v;
      }
    }
    return { scheme, host, path, pathSegments, queryParameters };
  }

  private static _uri(uri: string | DeepLinkUri): DeepLinkUri {
    return typeof uri === 'string' ? DeepLinkService.parseUri(uri) : uri;
  }

  /**
   * Parses a deep link Uri to extract product ID and restaurant ID.
   *
   * Accepts both the https form now shared and the legacy minto:// form, which
   * links already sent out in the wild still use. In a custom-scheme URI the
   * first segment lands in `host` rather than `path`, so both are checked.
   */
  static parseDeepLink(input: string | DeepLinkUri): { productId: string | null; restaurantId: string | null } {
    const uri = DeepLinkService._uri(input);
    const path = uri.path;
    if (path === '/food' || path === '/food-detail' || uri.host === 'food' || uri.host === 'food-detail') {
      const id = uri.queryParameters['id'] ?? uri.queryParameters['productId'] ?? null;
      const rId = uri.queryParameters['restaurantId'] ?? uri.queryParameters['rId'] ?? null;
      return { productId: id, restaurantId: rId };
    }
    return { productId: null, restaurantId: null };
  }

  /** Extracts a restaurant id from a restaurant deep link, or null. */
  static parseRestaurantDeepLink(input: string | DeepLinkUri): string | null {
    const uri = DeepLinkService._uri(input);
    const segments = uri.pathSegments;
    if (segments.length >= 2 && segments[0] === 'restaurant-detail') {
      return segments[1].length === 0 ? null : segments[1];
    }
    // Custom-scheme form: minto://restaurant-detail/<id>
    if (uri.host === 'restaurant-detail' && segments.length > 0) {
      return segments[0].length === 0 ? null : segments[0];
    }
    return null;
  }
}
