import React, { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { showSnackBar } from '../../../ui/overlay';
import { h, r, sp, w } from '../../../ui/screen_util';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { dialIndian, indianPhone } from '../../../core/utils/indian_phone';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { ChatArgs } from '../../chat/screens/chat_screen';
import { confirmDeleteAccount } from '../../profile/widgets/delete_account';
import { EmptyStateWidget } from '../../common_widgets/empty_state_widget';
import { RouteNames } from '../../navigation/route_names';
import { businessSettingsProvider } from '../viewmodels/business_settings_provider';
import { CmsPage, cmsPageProvider } from '../viewmodels/cms_page_provider';

export interface CmsPageScreenProps {
  /** A `PageKey` the backend recognises: about, support, terms, privacy, refund, shipping, cancellation. */
  pageKey: string;
  /** Shown in the app bar until the CMS supplies its own title. */
  fallbackTitle: string;
}

/**
 * Renders an admin-managed page (About, Help & Support, Privacy, Terms).
 *
 * Nothing is hardcoded here: when a page has not been published the screen
 * says so instead of showing prose the business never wrote.
 */
export function CmsPageScreen({ pageKey, fallbackTitle }: CmsPageScreenProps) {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const async = useWatch(cmsPageProvider(pageKey));
  const textColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const loaded: CmsPage | null | undefined = async.value;

  const blockStyle = { fontSize: sp(13.5), lineHeight: sp(13.5) * 1.6, color: textColor, fontWeight: '500' as const };

  const body = () => {
    // Help & Support leads with the ways to reach us; the published page
    // (FAQs) follows underneath.
    if (pageKey === 'support') {
      const page = loaded;
      return (
        <ScrollView contentContainerStyle={{ paddingLeft: w(16), paddingTop: h(16), paddingRight: w(16), paddingBottom: h(32) }}>
          <SupportOptions isDark={isDark} />
          {page != null && !page.isEmpty && (
            <>
              <View style={{ height: h(20) }} />
              {htmlToBlocks(page.content).map((block, i) => (
                <View key={i}>
                  <Text style={blockStyle}>{block}</Text>
                  <View style={{ height: h(12) }} />
                </View>
              ))}
            </>
          )}
          <DeleteAccountRow />
        </ScrollView>
      );
    }

    return async.when({
      loading: () => (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={theme.colorScheme.primary} />
        </View>
      ),
      error: (e: unknown) => (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ paddingHorizontal: w(32), alignItems: 'center' }}>
            <EmptyStateWidget icon="wifi_off_rounded" title="Couldn't load this page" subtitle={String(e)} />
            <View style={{ height: h(16) }} />
            <Pressable
              onPress={() => ref.invalidate(cmsPageProvider(pageKey))}
              style={{ paddingHorizontal: 12, height: 40, justifyContent: 'center' }}
            >
              <Text style={{ color: theme.colorScheme.primary, fontSize: 14, fontWeight: '500' }}>Retry</Text>
            </Pressable>
          </View>
        </View>
      ),
      data: (page: CmsPage | null) => {
        if (page == null || page.isEmpty) {
          return (
            <EmptyStateWidget
              icon="article_outlined"
              title={`${fallbackTitle} is not published yet`}
              subtitle={'This page is managed from the admin panel. Once it is published it will appear here.'}
            />
          );
        }
        return (
          <ScrollView contentContainerStyle={{ paddingLeft: w(20), paddingTop: h(20), paddingRight: w(20), paddingBottom: h(32) }}>
            {htmlToBlocks(page.content).map((block, i) => (
              <View key={i}>
                <Text style={blockStyle}>{block}</Text>
                <View style={{ height: h(12) }} />
              </View>
            ))}
            <ContactBlock page={page} isDark={isDark} />
          </ScrollView>
        );
      },
    });
  };

  const title = loaded != null && loaded.title.length > 0 ? loaded.title : fallbackTitle;

  return (
    <View style={{ flex: 1, backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#F7FAFC') }}>
      {/* AppBar (centerTitle) */}
      <View style={{ backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white), paddingTop: insets.top }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={() => {
              if (router.canPop()) router.pop();
            }}
            style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back_rounded" color={textColor} size={24} />
          </Pressable>
          <View style={{ position: 'absolute', left: 72, right: 72, alignItems: 'center' }} pointerEvents="none">
            <Text numberOfLines={1} style={{ fontSize: sp(16), fontWeight: '800', color: textColor }}>
              {title}
            </Text>
          </View>
        </View>
      </View>
      <View style={{ flex: 1, paddingBottom: insets.bottom }}>{body()}</View>
    </View>
  );
}

/** Last on Help & Support. Hidden when signed out: there is no account to delete. */
function DeleteAccountRow() {
  const signedIn = useWatch(authViewModelProvider).value != null;
  const [deleting, setDeleting] = useState(false);
  if (!signedIn) return null;
  const red = '#EF4444';
  return (
    <Pressable
      disabled={deleting}
      onPress={async () => {
        setDeleting(true);
        // The page behind belongs to the account that is gone.
        if (await confirmDeleteAccount()) router.go(RouteNames.login);
        else setDeleting(false);
      }}
      style={({ pressed }) => ({
        marginTop: h(24),
        height: 48,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: withAlpha(red, 0.25),
        backgroundColor: withAlpha(red, pressed ? 0.14 : 0.07),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: deleting ? 0.6 : 1,
      })}
    >
      <Icon name="delete_outline_rounded" size={18} color={red} />
      <View style={{ width: 8 }} />
      <Text style={{ fontSize: 14, lineHeight: 18, fontWeight: '600', color: red }}>Delete Account</Text>
    </Pressable>
  );
}

/**
 * Turns the admin editor's HTML into display paragraphs. The editor emits
 * simple markup, so a tag strip is enough; block tags become paragraph breaks
 * so the text does not run together.
 */
function htmlToBlocks(html: string): string[] {
  let text = html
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

  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim().replace(/[ \t]+/g, ' '))
    .filter((block) => block.length > 0);
}

/**
 * Contact details for the page, preferring what the admin typed on the page
 * itself and otherwise falling back to the business settings. Nothing is
 * shown when neither has been filled in.
 */
function ContactBlock({ page, isDark }: { page: CmsPage; isDark: boolean }) {
  const palette = usePalette();
  const business: Record<string, any> = useWatch(businessSettingsProvider).value ?? {};
  const email = page.email.length > 0 ? page.email : String(business['email'] ?? '').trim();
  // A country code alone ("+91") is not a number to show or dial.
  const businessNumber = String(business['phoneNumber'] ?? '').trim();
  const phone =
    page.mobile.length > 0 ? page.mobile : businessNumber.length > 0 ? `${business['phoneCountryCode'] ?? ''}${businessNumber}`.trim() : '';

  if (email.length === 0 && phone.length === 0) return null;

  return (
    <View>
      <View style={{ height: h(8) }} />
      {/* Divider (height 16, thickness 1) */}
      <View style={{ height: 16, justifyContent: 'center' }}>
        <View style={{ height: 1, backgroundColor: isDark ? AppColors.borderDark : palette.line('#E2E8F0') }} />
      </View>
      <View style={{ height: h(12) }} />
      {email.length > 0 && <ContactRow icon="mail_outline_rounded" label={email} uri={`mailto:${email}`} />}
      {phone.length > 0 && <ContactRow icon="phone_outlined" label={phone} uri={`tel:${indianPhone(phone)}`} />}
    </View>
  );
}

function ContactRow({ icon, label, uri }: { icon: string; label: string; uri: string }) {
  return (
    <Pressable
      onPress={async () => {
        Haptics.light();
        try {
          if (await Linking.canOpenURL(uri)) await Linking.openURL(uri);
        } catch {
          // nothing to open
        }
      }}
      style={{ paddingVertical: h(8), flexDirection: 'row', alignItems: 'center' }}
    >
      <Icon name={icon} size={sp(18)} color={AppColors.primary} />
      <View style={{ width: w(10) }} />
      <Text style={{ flex: 1, fontSize: sp(13), fontWeight: '700', color: AppColors.primary }}>{label}</Text>
    </Pressable>
  );
}

/**
 * Live chat, WhatsApp chat and Call us, in that order. The numbers are the
 * ones the admin set in Business setup; every one dials with +91.
 */
function SupportOptions({ isDark }: { isDark: boolean }) {
  const palette = usePalette();
  const [showNumbers, setShowNumbers] = useState(false);
  const business: Record<string, any> = useWatch(businessSettingsProvider).value ?? {};
  const listed: string[] = Array.isArray(business['supportPhones'])
    ? (business['supportPhones'] as any[]).map((e) => indianPhone(`${e}`)).filter((e) => e.length > 0)
    : [];
  // The business number with the country code saved next to it (not always +91).
  const rawNumber = `${business['phoneNumber'] ?? business['phone']?.['number'] ?? ''}`.replace(/\D/g, '');
  const code = `${business['phoneCountryCode'] ?? business['phone']?.['countryCode'] ?? ''}`.replace(/[^\d+]/g, '');
  const fallback = rawNumber.length === 0 ? '' : code.length > 0 ? `${code.startsWith('+') ? code : `+${code}`}${rawNumber}` : indianPhone(rawNumber);
  const phones = listed.length > 0 ? listed : fallback.length > 0 ? [fallback] : [];
  const whatsapp = indianPhone(`${business['whatsappNumber'] ?? ''}`);
  // Only a number the admin set for WhatsApp: the call number may not be on WhatsApp.
  const waNumber = whatsapp;

  const option = ({
    icon,
    color,
    title,
    subtitle,
    onTap,
    trailing,
  }: {
    icon: string;
    color: string;
    title: string;
    subtitle: string;
    onTap: (() => void) | null;
    trailing?: React.ReactNode;
  }) => (
    <Pressable
      disabled={onTap == null}
      onPress={() => {
        Haptics.light();
        onTap?.();
      }}
      style={{ borderRadius: 14, paddingHorizontal: w(14), paddingVertical: h(14), flexDirection: 'row', alignItems: 'center' }}
    >
      <View
        style={{
          width: r(40),
          height: r(40),
          borderRadius: r(20),
          backgroundColor: withAlpha(color, 0.12),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} color={color} size={sp(22)} />
      </View>
      <View style={{ width: w(12) }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: sp(15), fontWeight: '800', color: palette.fg('#0F172A') }}>{title}</Text>
        <View style={{ height: h(2) }} />
        <Text style={{ fontSize: sp(12), color: palette.fg('#64748B') }}>{subtitle}</Text>
      </View>
      {trailing ?? <Icon name="chevron_right_rounded" color={palette.fg('#94A3B8')} />}
    </Pressable>
  );

  const divider = <View style={{ height: 1, backgroundColor: palette.line('#E2E8F0') }} />;

  // Always tappable: with no number set yet, say so rather than ignore the tap.
  const notSet = () =>
    showSnackBar({ message: 'Support number is not available yet. Please use Live chat.', floating: false });

  return (
    <View
      style={{
        backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: palette.line('#E2E8F0'),
      }}
    >
      {option({
        icon: 'chat_bubble_outline_rounded',
        color: AppColors.primary,
        title: 'Live chat',
        subtitle: 'Chat with our support team in the app',
        onTap: () => void router.push(RouteNames.chat, new ChatArgs({ orderId: '', peerName: 'Support', peerRole: 'ADMIN' })),
      })}
      {waNumber.length > 0 && divider}
      {waNumber.length > 0 && option({
        icon: 'forum_outlined',
        color: '#25D366',
        title: 'WhatsApp chat',
        subtitle: waNumber.length === 0 ? 'Not available right now' : 'Message us on WhatsApp',
        onTap:
          waNumber.length === 0
            ? notSet
            : () => void Linking.openURL(`https://wa.me/${waNumber.split('+').join('')}`).catch(() => {}),
      })}
      {divider}
      {option({
        icon: 'call_outlined',
        color: '#2563EB',
        title: 'Call us',
        subtitle: phones.length === 0 ? 'Not available right now' : 'Talk to our support team',
        // One number: straight to the dialer. Several: show them to pick.
        onTap:
          phones.length === 0
            ? notSet
            : phones.length === 1
              ? () => void dialIndian(phones[0])
              : () => setShowNumbers((v) => !v),
        trailing:
          phones.length > 1 ? (
            <Icon
              name={showNumbers ? 'keyboard_arrow_up_rounded' : 'keyboard_arrow_down_rounded'}
              color={palette.fg('#94A3B8')}
            />
          ) : undefined,
      })}
      {showNumbers &&
        phones.map((phone) => (
          <Pressable
            key={phone}
            onPress={async () => {
              Haptics.light();
              if (!(await dialIndian(phone))) {
                showSnackBar({ message: 'Could not open the dialer', floating: false });
              }
            }}
            style={{
              paddingLeft: w(66),
              paddingTop: h(10),
              paddingRight: w(14),
              paddingBottom: h(12),
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Icon name="phone_rounded" size={sp(16)} color={AppColors.primary} />
            <View style={{ width: w(8) }} />
            <Text style={{ fontSize: sp(14), fontWeight: '800', color: AppColors.primary }}>
              {phone.startsWith('+91') ? `+91 ${phone.substring(3)}` : phone}
            </Text>
          </Pressable>
        ))}
    </View>
  );
}
