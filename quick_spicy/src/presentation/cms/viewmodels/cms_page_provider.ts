import { FutureProvider } from '../../../core/state/riverpod';
import { ApiPaths } from '../../../core/config/api_config';
import { apiClientProvider } from '../../../di/network_providers';

/**
 * One admin-managed page from `GET /food/pages/:key`.
 *
 * Keys come from the backend's `PageKey` enum: about, support, terms, privacy,
 * refund, shipping, cancellation. The screens render whatever the admin
 * publishes, and an empty state when nothing is published.
 */
export class CmsPage {
  readonly title: string;
  /** HTML fragment as entered in the admin editor. */
  readonly content: string;
  readonly email: string;
  readonly mobile: string;

  constructor(p: { title: string; content: string; email: string; mobile: string }) {
    this.title = p.title;
    this.content = p.content;
    this.email = p.email;
    this.mobile = p.mobile;
  }

  /** No readable text: an editor saving a blank page still leaves "<p><br /></p>". */
  get isEmpty(): boolean {
    return this.content.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim().length === 0;
  }

  static fromApi(json: Record<string, any>): CmsPage {
    return new CmsPage({
      title: String(json['title'] ?? '').trim(),
      content: String(json['content'] ?? '').trim(),
      email: String(json['email'] ?? '').trim(),
      mobile: String(json['mobile'] ?? '').trim(),
    });
  }
}

/**
 * Null when the admin has never saved this page — the endpoint answers 200
 * with `data: null` rather than a 404, so an error state would be wrong.
 */
export const cmsPageProvider = FutureProvider.family<CmsPage | null, string>(async (ref, key) => {
  // The admin saves pages per app; module=USER returns the customer app's
  // page and falls back to the shared ("ALL") one. Without it only the shared
  // page was read, so a page saved for the user app never showed.
  const data = await ref.watch(apiClientProvider).get<any>(ApiPaths.cmsPage(key), {
    query: { module: 'USER' },
    auth: false,
  });
  if (data == null || typeof data !== 'object' || Array.isArray(data)) return null;
  return CmsPage.fromApi(data as Record<string, any>);
});
