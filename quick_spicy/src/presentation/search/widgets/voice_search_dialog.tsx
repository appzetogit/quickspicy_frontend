import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { showModalBottomSheet, useOverlayClose } from '../../../ui/overlay';
import { h, r, sp, w } from '../../../ui/screen_util';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { homeViewModelProvider } from '../../home/viewmodels/home_viewmodel';
import type { CategoryModel } from '../../../data/models/category_model';
import { searchViewModelProvider } from '../viewmodels/search_viewmodel';

/**
 * Animated modal dialog displayed during Voice Search (Mic).
 * `VoiceSearchDialog.show()` resolves with the recognized query, or null if canceled.
 */
export function VoiceSearchDialog() {
  const ref = useProviderRef();
  const pop = useOverlayClose();
  const theme = useAppTheme();
  const palette = usePalette();
  const isDark = theme.isDark;
  const searchState = useWatch(searchViewModelProvider);
  const categories: CategoryModel[] = useWatch(homeViewModelProvider).categories.value ?? [];

  const isHandled = useRef(false);
  const mounted = useRef(true);
  const pulse = useRef(new Animated.Value(0)).current;

  const onSpeechSuccess = (text: string) => {
    if (isHandled.current) return;
    isHandled.current = true;
    void ref.read(searchViewModelProvider.notifier).stopVoiceSearch();
    console.log('[VOICE] Bottom sheet closed');
    if (mounted.current) pop(text.trim());
  };
  const successRef = useRef(onSpeechSuccess);
  successRef.current = onSpeechSuccess;

  const startListening = () =>
    ref.read(searchViewModelProvider.notifier).startVoiceSearch({
      onSpeechComplete: (recognizedText) => {
        if (mounted.current && !isHandled.current) successRef.current(recognizedText);
      },
    });

  useEffect(() => {
    mounted.current = true;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    void Promise.resolve().then(startListening);
    return () => {
      loop.stop();
      mounted.current = false;
      // PopScope.onPopInvoked: closed by the barrier or back button.
      if (!isHandled.current) {
        isHandled.current = true;
        console.log('[VOICE] Cancel pressed');
        void ref.read(searchViewModelProvider.notifier).cancelVoiceSearch();
        console.log('[VOICE] Bottom sheet closed');
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCancel = () => {
    if (isHandled.current) return;
    isHandled.current = true;
    console.log('[VOICE] Cancel pressed');
    void ref.read(searchViewModelProvider.notifier).cancelVoiceSearch();
    console.log('[VOICE] Bottom sheet closed');
    if (mounted.current) pop(null);
  };

  const simulateVoiceSearch = (term: string) => {
    Haptics.light();
    onSpeechSuccess(term);
  };

  /** Real global categories, used for the voice prompt and the fallback chips. */
  const quickTerms = categories.map((c) => c.name).slice(0, 5);
  const promptText = () => {
    if (quickTerms.length === 0) return 'Say a dish or restaurant name';
    const quoted = quickTerms
      .slice(0, 2)
      .map((t) => `"${t}"`)
      .join(' or ');
    return `Say something like ${quoted}`;
  };

  const textColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const secondaryTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  const scale = searchState.isListening ? pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) : 1;

  return (
    <View
      style={{
        paddingHorizontal: w(24),
        paddingVertical: h(28),
        backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
        borderTopLeftRadius: r(28),
        borderTopRightRadius: r(28),
        alignItems: 'center',
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: -4 },
        elevation: 10,
      }}
    >
      <View
        style={{
          width: w(40),
          height: h(4),
          backgroundColor: isDark ? AppColors.borderDark : palette.bg(AppColors.borderLight),
          borderRadius: r(2),
        }}
      />
      <View style={{ height: h(24) }} />

      {/* Listening Pulse Mic Avatar */}
      <Pressable
        onPress={() => {
          if (!searchState.isListening) {
            Haptics.light();
            void startListening();
          }
        }}
      >
        <Animated.View
          style={{
            width: r(80),
            height: r(80),
            borderRadius: r(40),
            backgroundColor: withAlpha(AppColors.primary, 0.15),
            alignItems: 'center',
            justifyContent: 'center',
            transform: [{ scale }],
          }}
        >
          <View
            style={{
              width: r(60),
              height: r(60),
              borderRadius: r(30),
              backgroundColor: AppColors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name={searchState.isListening ? 'mic' : 'mic_none'} color={Colors.white} size={sp(32)} />
          </View>
        </Animated.View>
      </Pressable>
      <View style={{ height: h(18) }} />

      <Text style={{ fontSize: sp(18), fontWeight: '700', color: textColor }}>
        {searchState.isListening
          ? 'Listening...'
          : searchState.speechError != null
            ? 'Voice Search Unavailable'
            : searchState.recognizedText.length > 0
              ? 'Recognized!'
              : 'Processing...'}
      </Text>
      <View style={{ height: h(8) }} />

      <Text
        style={{
          textAlign: 'center',
          fontSize: sp(13.5),
          color: searchState.speechError != null ? AppColors.error : secondaryTextColor,
          fontStyle: searchState.recognizedText.length > 0 ? 'italic' : 'normal',
        }}
      >
        {searchState.speechError ??
          (searchState.recognizedText.length > 0 ? `"${searchState.recognizedText}"` : promptText())}
      </Text>
      <View style={{ height: h(20) }} />

      {/* Quick Voice Search suggestions if engine fails or for simulator testing */}
      {searchState.speechError != null && (
        <>
          <Text style={{ fontSize: sp(12), color: secondaryTextColor }}>Or tap a quick search query:</Text>
          <View style={{ height: h(10) }} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: w(8), rowGap: h(8) }}>
            {quickTerms.map((term) => (
              <Pressable
                key={term}
                onPress={() => simulateVoiceSearch(term)}
                style={{
                  paddingHorizontal: 8,
                  height: 32,
                  justifyContent: 'center',
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: isDark ? '#938F99' : '#79747E',
                  backgroundColor: isDark ? AppColors.cardDark : palette.bg('#F4F5F7'),
                }}
              >
                <Text style={{ fontSize: sp(12), color: textColor, paddingHorizontal: 8 }}>{term}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ height: h(16) }} />
        </>
      )}

      <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
        <Pressable
          onPress={handleCancel}
          style={{
            width: w(120),
            paddingVertical: h(12),
            borderWidth: 1,
            borderColor: isDark ? AppColors.borderDark : palette.line(AppColors.borderLight),
            borderRadius: r(16),
            alignItems: 'center',
          }}
        >
          <Text style={{ color: secondaryTextColor, fontWeight: '600', fontSize: 14 }}>Cancel</Text>
        </Pressable>
        {searchState.recognizedText.length > 0 && (
          <>
            <View style={{ width: w(16) }} />
            <Pressable
              onPress={() => onSpeechSuccess(searchState.recognizedText)}
              style={{
                width: w(120),
                paddingVertical: h(12),
                backgroundColor: AppColors.primary,
                borderRadius: r(16),
                alignItems: 'center',
                elevation: 1,
              }}
            >
              <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 14 }}>Search</Text>
            </Pressable>
          </>
        )}
      </View>
      <View style={{ height: h(10) }} />
    </View>
  );
}

let isOpen = false;

/** Resolves with the recognized query, or null if canceled. */
VoiceSearchDialog.show = async function show(): Promise<string | null> {
  if (isOpen) return null;
  isOpen = true;
  console.log('[VOICE] Mic tapped');
  try {
    const result = await showModalBottomSheet<string | null>({
      backgroundColor: 'transparent',
      isScrollControlled: true,
      useSafeArea: true,
      borderRadius: 0,
      builder: () => <VoiceSearchDialog />,
    });
    return result ?? null;
  } catch (e) {
    console.log(`[VOICE] Caught exception in showModalBottomSheet: ${e}`);
    return null;
  } finally {
    isOpen = false;
  }
};
