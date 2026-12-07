import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { read, useProviderRef } from '../../../core/state/riverpod';
import { Failure } from '../../../core/error/failures';
import { orderRemoteDataSourceProvider } from '../../../di/order_providers';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { AppSnackbar } from '../../common_widgets/app_snackbar';

export interface OrderBillScreenProps {
  orderId: string;

  /** The number the customer knows the order by, for the share sheet. */
  orderNumber?: string;

  /**
   * RN: Dart opened this with Navigator.push(MaterialPageRoute); until it has
   * a router entry it is shown as a full-screen sheet and closes through this.
   * Defaults to `router.pop()`.
   */
  onClose?: () => void;
}

/**
 * The bill for a placed order, as the server renders it.
 *
 * The page sits behind the customer's token, so it is fetched through the API
 * client and handed to the WebView as markup -- pointing the WebView at the URL
 * would send no Authorization header and show a 401 page. The markup is
 * self-contained, so it renders with JavaScript off and nothing further to load.
 *
 * Every figure on it is the server's. Nothing here adds anything up.
 */
export function OrderBillScreen({ orderId, orderNumber = '', onClose }: OrderBillScreenProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const mounted = useRef(true);

  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const markup = await ref.read(orderRemoteDataSourceProvider).getInvoiceHtml(orderId);
      if (!mounted.current) return;
      setHtml(markup);
      setLoading(false);
    } catch (e) {
      if (!mounted.current) return;
      setError(e instanceof Failure ? e.message : "We couldn't load the bill. Check your connection and try again.");
      setLoading(false);
    }
  }, [orderId, ref]);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const label = orderNumber.length > 0 ? orderNumber : orderId;

  const share = async () => {
    if (html == null) return;
    try {
      // RN: Flutter shared an .html file (Quick Spicy-bill-<label>.html); without
      // a file-sharing module the markup itself goes to the share sheet.
      await Share.share({ message: html, title: `Bill for order ${label}` }, { subject: `Bill for order ${label}` });
    } catch {
      if (mounted.current) AppSnackbar.error("Couldn't open the share sheet.");
    }
  };

  const isDark = theme.isDark;
  const fg = theme.appBar.foregroundColor;

  const body = () => {
    if (loading) {
      return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={theme.colorScheme.primary} />
        </View>
      );
    }
    if (error != null || html == null) {
      return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ padding: 24, alignItems: 'center' }}>
            <Icon name="receipt_long_rounded" size={48} color={AppColors.primary} />
            <View style={{ height: 12 }} />
            <Text style={{ fontSize: 15, textAlign: 'center' }}>{error ?? "We couldn't load the bill."}</Text>
            <View style={{ height: 16 }} />
            <Pressable
              onPress={() => void load()}
              style={{
                height: 40,
                paddingHorizontal: 24,
                borderRadius: 20,
                borderWidth: 1,
                borderColor: theme.colorScheme.outline,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: theme.colorScheme.primary, fontSize: 14, fontWeight: '500' }}>Try again</Text>
            </Pressable>
          </View>
        </View>
      );
    }
    // The bill is designed on white, as paper; it is not re-themed for dark mode.
    return (
      <View style={{ flex: 1, backgroundColor: palette.bg(Colors.white) }}>
        <WebView
          originWhitelist={['*']}
          source={{ html }}
          javaScriptEnabled={false}
          style={{ flex: 1, backgroundColor: Colors.white }}
        />
      </View>
    );
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(AppColors.surfaceLight),
        paddingTop: insets.top,
      }}
    >
      {/* AppBar */}
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          onPress={() => (onClose ? onClose() : router.pop())}
          style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="arrow_back" size={24} color={fg} />
        </Pressable>
        <Text numberOfLines={1} style={[theme.appBar.titleStyle, { flex: 1 }]}>
          {`Bill · ${label}`}
        </Text>
        {html != null && (
          <Pressable
            accessibilityLabel="Share bill"
            onPress={() => void share()}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="ios_share_rounded" size={24} color={fg} />
          </Pressable>
        )}
      </View>
      <View style={{ flex: 1, paddingBottom: insets.bottom }}>{body()}</View>
    </View>
  );
}

/**
 * "Download invoice": saves the server's bill (`GET /orders/:id/invoice.html`,
 * fetched with the customer's token) as a file the customer keeps.
 *
 * Android: the system folder picker (opens on Documents — Android refuses the Download root), then the file is
 * written there. iOS: written to the app's documents and handed to the share
 * sheet, whose "Save to Files" / "Print" (→ PDF) do the rest.
 *
 * ponytail: the server only renders HTML, so the file is .html (opens in any
 * browser, prints to PDF). Switch the mime type to application/pdf once the
 * backend serves a PDF.
 */
export async function downloadInvoice(orderId: string, orderNumber = ''): Promise<void> {
  let html: string;
  try {
    html = await read(orderRemoteDataSourceProvider).getInvoiceHtml(orderId);
  } catch (e) {
    AppSnackbar.error(e instanceof Failure ? e.message : "Couldn't download the invoice. Try again.");
    return;
  }
  const label = (orderNumber.length > 0 ? orderNumber : orderId).replace(/[^A-Za-z0-9_-]/g, '');
  const name = `QuickSpicy-Invoice-${label}`;
  try {
    // Lazy: expo-file-system ships inside `expo`; required here so a build
    // without it can only fail this tap, never the whole screen.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const FS = require('expo-file-system') as typeof import('expo-file-system');
    if (Platform.OS === 'android') {
      const SAF = FS.StorageAccessFramework;
      const perm = await SAF.requestDirectoryPermissionsAsync(SAF.getUriForDirectoryInRoot('Documents'));
      if (!perm.granted) return;
      const uri = await SAF.createFileAsync(perm.directoryUri, name, 'text/html');
      await FS.writeAsStringAsync(uri, html, { encoding: FS.EncodingType.UTF8 });
      AppSnackbar.success('Invoice saved. Open it from your Files app.');
    } else {
      const uri = `${FS.documentDirectory}${name}.html`;
      await FS.writeAsStringAsync(uri, html, { encoding: FS.EncodingType.UTF8 });
      await Share.share({ url: uri, title: `Invoice ${label}` });
    }
  } catch {
    AppSnackbar.error("Couldn't save the invoice on this phone.");
  }
}
