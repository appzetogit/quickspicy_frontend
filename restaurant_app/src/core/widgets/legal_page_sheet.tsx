/** Legal pages (terms, privacy, ...) as the admin wrote them; same sheet as the delivery app. */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { h, r, sp, w } from '../../ui/screen_util';
import { showModalBottomSheet, useOverlayClose } from '../../ui/overlay';
import { useProviderRef } from '../state/riverpod';
import { Colors } from '../../presentation/branding/app_colors';
import { dioProvider } from '../network/dio_client';
import { AppColors } from '../../config/theme/app_colors';

export interface LegalPageSheetProps {
  /** One of the server's page keys: `terms`, `privacy`, `refund`, ... */
  pageKey: string;
  title: string;
}

/**
 * Terms, privacy and the other legal pages, as the admin wrote them.
 *
 * Served by `GET /food/pages/:key?module=RESTAURANT` — the same admin-managed
 * pages the customer app shows — so the text is the company's own, not copy
 * baked into the app.
 */
export function LegalPageSheet({ pageKey, title }: LegalPageSheetProps) {
  const ref = useProviderRef();
  const pop = useOverlayClose();
  const [blocks, setBlocks] = useState<_Block[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setBlocks(null);
    setFailed(false);
    void (async () => {
      let result: _Block[];
      let error = false;
      try {
        const response = await ref
          .read(dioProvider)
          .get(`/food/pages/${pageKey}`, { params: { module: 'RESTAURANT' } });
        const body = response.data;
        const data = _isMap(body) ? body['data'] : null;
        const html = _isMap(data) ? `${data['content'] ?? ''}` : '';
        result = _htmlToBlocks(html);
      } catch {
        result = [];
        error = true;
      }
      if (alive) {
        setFailed(error);
        setBlocks(result);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey]);

  return (
    <View style={{ flex: 1, paddingTop: h(12), paddingHorizontal: w(20) }}>
      <View style={{ alignItems: 'center' }}>
        <View style={{ width: w(38), height: h(4), backgroundColor: '#CBD5E1', borderRadius: r(2) }} />
      </View>
      <View style={{ height: h(14) }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: sp(18), fontWeight: '800', color: AppColors.textPrimaryLight }}>{title}</Text>
        </View>
        <Pressable
          onPress={() => pop()}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          hitSlop={4}
        >
          <Icon name="close_rounded" color={AppColors.textPrimaryLight} />
        </Pressable>
      </View>
      <View style={{ flex: 1 }}>
        {blocks == null ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={AppColors.primary} size="large" />
          </View>
        ) : blocks.length === 0 ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: sp(13), color: '#616161', textAlign: 'center' }}>
              {failed
                ? 'This page could not be loaded. Please check your connection and try again.'
                : 'This page has not been published yet.'}
            </Text>
          </View>
        ) : (
          <FlatList
            data={blocks}
            keyExtractor={(_, i) => String(i)}
            contentContainerStyle={{ paddingBottom: h(24) }}
            ItemSeparatorComponent={() => <View style={{ height: h(10) }} />}
            renderItem={({ item }) => (
              <Text
                style={
                  item.isHeading
                    ? { fontSize: sp(15), fontWeight: '800', color: AppColors.textPrimaryLight }
                    : { fontSize: sp(13), lineHeight: sp(13) * 1.5, color: '#424242' }
                }
              >
                {item.text}
              </Text>
            )}
          />
        )}
      </View>
    </View>
  );
}

/** FractionallySizedBox(heightFactor: 0.85) inside the sheet. */
function _SheetBody(props: LegalPageSheetProps) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // useSafeArea: the sheet sits below the status bar.
  return (
    <View style={{ height: (height - insets.top) * 0.85 }}>
      <LegalPageSheet {...props} />
    </View>
  );
}

LegalPageSheet.show = function show({ pageKey, title }: { pageKey: string; title: string }): Promise<void> {
  return showModalBottomSheet<void>({
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Colors.white,
    borderRadius: r(20),
    builder: () => <_SheetBody pageKey={pageKey} title={title} />,
  }).then(() => undefined);
};

/**
 * "By continuing you agree to our Terms of Use and Privacy Policy", with both
 * names opening the admin's CMS page in [LegalPageSheet].
 */
export function LegalLinksText({ prefix, color = '#757575', fontSize = 12 }: { prefix: string; color?: string; fontSize?: number }) {
  const link = { fontSize, color: AppColors.primary, fontWeight: '700' as const, textDecorationLine: 'underline' as const };
  return (
    <Text style={{ fontSize, color, lineHeight: fontSize * 1.5, textAlign: 'center' }}>
      {`${prefix} `}
      <Text onPress={() => void LegalPageSheet.show({ pageKey: 'terms', title: 'Terms of Use' })} style={link}>
        Terms of Use
      </Text>
      {' and '}
      <Text onPress={() => void LegalPageSheet.show({ pageKey: 'privacy', title: 'Privacy Policy' })} style={link}>
        Privacy Policy
      </Text>
    </Text>
  );
}

class _Block {
  readonly text: string;
  readonly isHeading: boolean;
  constructor(text: string, { isHeading = false }: { isHeading?: boolean } = {}) {
    this.text = text;
    this.isHeading = isHeading;
  }
}

function _isMap(v: unknown): v is Record<string, any> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Turns the admin editor's HTML into paragraphs, keeping headings as headings.
 *
 * The editor emits simple markup — headings, paragraphs, breaks, list items —
 * so a tag strip is enough, the same approach the customer app takes, and it
 * avoids an HTML rendering dependency for a few static pages. The page's own
 * title heading is dropped because the sheet already shows it.
 */
function _htmlToBlocks(html: string): _Block[] {
  const headingMark = '\u0001';
  let text = html
    .replace(/<\s*h[1-6][^>]*>/gi, headingMark)
    .replace(/<\s*(br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|h[1-6]|tr)\s*>/gi, '\n\n')
    .replace(/<\s*li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '');

  const entities: Record<string, string> = {
    '&nbsp;': ' ',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&rsquo;': '’',
    '&ldquo;': '“',
    '&rdquo;': '”',
  };
  for (const [from, to] of Object.entries(entities)) text = text.split(from).join(to);

  const blocks = text
    .split(/\n\s*\n/)
    .map((block) => block.trim().replace(/[ \t]+/g, ' '))
    .filter((block) => block.length > 0 && block !== headingMark)
    .map((block) =>
      block.startsWith(headingMark) ? new _Block(block.substring(1).trim(), { isHeading: true }) : new _Block(block),
    );
  if (blocks.length > 0 && blocks[0].isHeading) blocks.shift();
  return blocks;
}
