import React, { useRef, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { router } from '../../ui/router';
import { usePopScope } from '../../ui/pop_scope';
import { AppColors, Colors, withAlpha } from '../branding/app_colors';
import { useAppTheme } from '../branding/app_theme';
import { AppSnackbar } from '../common_widgets/app_snackbar';

export interface WebViewScreenProps {
  title: string;
  url: string;
}

/** Dart `Uri.tryParse(url)` reduced to what this screen needs: is it usable, and its host. */
function parseUri(url: string): { valid: boolean; host: string } {
  const trimmed = url.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) return { valid: false, host: '' };
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#:]*)/.exec(trimmed);
  return { valid: true, host: m ? m[2] : '' };
}

/** Reusable WebView Screen to display web pages (e.g. Privacy Policy, Terms & Conditions) */
export function WebViewScreen({ title, url }: WebViewScreenProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const webRef = useRef<WebView>(null);
  const canGoBackRef = useRef(false);
  const parsed = parseUri(url);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [hasError, setHasError] = useState(!parsed.valid);
  const [errorMessage, setErrorMessage] = useState(parsed.valid ? '' : 'Invalid web page URL');
  const [reloadKey, setReloadKey] = useState(0);

  const isDark = theme.isDark;
  const backgroundColor = isDark ? AppColors.backgroundDark : AppColors.backgroundLight;
  const surfaceColor = isDark ? AppColors.surfaceDark : Colors.white;
  const textColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const secondaryTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const hostDomain = parsed.host;

  const goBackOrPop = () => {
    if (canGoBackRef.current) webRef.current?.goBack();
    else router.pop();
  };

  usePopScope({
    canPop: false,
    onPopInvoked: (didPop) => {
      if (didPop) return;
      goBackOrPop();
    },
  });

  const openInExternalBrowser = async () => {
    try {
      if (parsed.valid && (await Linking.canOpenURL(url))) {
        await Linking.openURL(url);
        return;
      }
    } catch {
      // falls through to the error message
    }
    AppSnackbar.error('Could not launch external browser.');
  };

  const reload = () => {
    setHasError(false);
    if (webRef.current) webRef.current.reload();
    else setReloadKey((k) => k + 1);
  };

  const showProgress = loadingProgress < 100 && !hasError;

  return (
    <View style={{ flex: 1, backgroundColor }}>
      {/* AppBar */}
      <View style={{ backgroundColor: surfaceColor, paddingTop: insets.top }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable onPress={goBackOrPop} style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="arrow_back_ios_new_rounded" size={20} color={textColor} />
          </Pressable>
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Text numberOfLines={1} style={{ color: textColor, fontSize: 16, fontWeight: '700' }}>
              {title}
            </Text>
            {hostDomain.length > 0 && (
              <Text numberOfLines={1} style={{ color: secondaryTextColor, fontSize: 11, fontWeight: '400' }}>
                {hostDomain}
              </Text>
            )}
          </View>
          <Pressable
            accessibilityLabel="Reload"
            onPress={reload}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="refresh_rounded" color={textColor} size={22} />
          </Pressable>
          <Pressable
            accessibilityLabel="Open in Browser"
            onPress={() => void openInExternalBrowser()}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="open_in_browser_rounded" color={textColor} size={22} />
          </Pressable>
          <View style={{ width: 4 }} />
        </View>
        {showProgress && (
          <View style={{ height: 3, backgroundColor: 'transparent' }}>
            <View style={{ height: 3, width: `${loadingProgress}%`, backgroundColor: AppColors.primary }} />
          </View>
        )}
      </View>

      <View style={{ flex: 1 }}>
        {!hasError && parsed.valid && (
          <WebView
            key={reloadKey}
            ref={webRef}
            source={{ uri: url }}
            javaScriptEnabled
            style={{ flex: 1, backgroundColor: 'transparent' }}
            containerStyle={{ backgroundColor: 'transparent' }}
            onNavigationStateChange={(s) => {
              canGoBackRef.current = s.canGoBack;
            }}
            onLoadStart={() => {
              setLoadingProgress(0);
              setHasError(false);
            }}
            onLoadProgress={(e) => setLoadingProgress(Math.round(e.nativeEvent.progress * 100))}
            onLoadEnd={() => setLoadingProgress(100)}
            onError={(e) => {
              // Main page load errors only; sub-resource failures don't reach onError.
              setHasError(true);
              setErrorMessage(e.nativeEvent.description ?? '');
            }}
          />
        )}
        {hasError && (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <View
              style={{
                width: 72,
                height: 72,
                borderRadius: 36,
                backgroundColor: withAlpha(AppColors.error, 0.1),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="wifi_off_rounded" size={36} color={AppColors.error} />
            </View>
            <View style={{ height: 20 }} />
            <Text style={{ fontSize: 18, fontWeight: '700', color: textColor }}>Failed to load page</Text>
            <View style={{ height: 8 }} />
            <Text style={{ textAlign: 'center', fontSize: 13, color: secondaryTextColor, lineHeight: 13 * 1.4 }}>
              {errorMessage.length > 0 ? errorMessage : 'Please check your internet connection and try again.'}
            </Text>
            <View style={{ height: 24 }} />
            <Pressable
              onPress={reload}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: AppColors.primary,
                paddingHorizontal: 24,
                paddingVertical: 12,
                borderRadius: 12,
                elevation: 1,
                shadowColor: '#000',
                shadowOpacity: 0.2,
                shadowRadius: 1,
                shadowOffset: { width: 0, height: 1 },
              }}
            >
              <Icon name="refresh_rounded" size={18} color={Colors.white} />
              <View style={{ width: 8 }} />
              <Text style={{ fontWeight: '700', color: Colors.white, fontSize: 14 }}>Try Again</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}
