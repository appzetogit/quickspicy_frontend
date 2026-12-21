import React, { useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform, Pressable, ScrollView, View, type Permission } from 'react-native';
import { Image } from 'expo-image';
import * as ExpoLocation from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { agreeToLocation } from '../../../../core/services/location_service';
import { AppColors } from '../../../../core/theme/app_colors';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Text } from '../../../../ui/Text';

/** permission_handler's `Permission.*` values used by this screen. */
type AppPermission = 'location' | 'notification' | 'camera' | 'storage' | 'photos' | 'phone' | 'contacts';

const P = PermissionsAndroid.PERMISSIONS;

function androidPermissions(p: AppPermission): Permission[] {
  switch (p) {
    case 'location':
      return [P.ACCESS_FINE_LOCATION, P.ACCESS_COARSE_LOCATION];
    case 'notification':
      return [P.POST_NOTIFICATIONS];
    case 'camera':
      return [P.CAMERA];
    case 'storage':
      return [P.READ_EXTERNAL_STORAGE];
    case 'photos':
      return [P.READ_MEDIA_IMAGES];
    case 'phone':
      return [P.CALL_PHONE];
    case 'contacts':
      return [P.READ_CONTACTS];
  }
}

/** `Permission.x.isGranted`. */
async function isGranted(p: AppPermission): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      // POST_NOTIFICATIONS exists only from Android 13; below it notifications are on by default.
      if (p === 'notification' && Number(Platform.Version) < 33) return true;
      const results = await Promise.all(androidPermissions(p).map((perm) => PermissionsAndroid.check(perm)));
      return results.some(Boolean);
    }
    switch (p) {
      case 'location':
        return (await ExpoLocation.getForegroundPermissionsAsync()).granted;
      case 'notification':
        return (await Notifications.getPermissionsAsync()).granted;
      case 'camera':
        return (await ImagePicker.getCameraPermissionsAsync()).granted;
      case 'storage':
      case 'photos':
        return (await ImagePicker.getMediaLibraryPermissionsAsync()).granted;
      default:
        // RN: iOS has no phone/contacts permission module installed; permission_handler reports denied.
        return false;
    }
  } catch {
    return false;
  }
}

/** `Permission.x.request()` → isGranted. */
async function requestPermission(p: AppPermission): Promise<boolean> {
  try {
    if (p === 'location' && !(await isGranted(p)) && !(await agreeToLocation('access'))) return false;
    if (Platform.OS === 'android') {
      if (p === 'notification' && Number(Platform.Version) < 33) return true;
      const res = await PermissionsAndroid.requestMultiple(androidPermissions(p));
      return Object.values(res).some((v) => v === PermissionsAndroid.RESULTS.GRANTED);
    }
    switch (p) {
      case 'location':
        return (await ExpoLocation.requestForegroundPermissionsAsync()).granted;
      case 'notification':
        return (await Notifications.requestPermissionsAsync()).granted;
      case 'camera':
        return (await ImagePicker.requestCameraPermissionsAsync()).granted;
      case 'storage':
      case 'photos':
        return (await ImagePicker.requestMediaLibraryPermissionsAsync()).granted;
      default:
        return false;
    }
  } catch {
    return false;
  }
}

export function AppPermissionsScreen() {
  const insets = useSafeAreaInsets();
  const [locationAllowed, setLocationAllowed] = useState(true);
  const [notificationAllowed, setNotificationAllowed] = useState(true);
  const [cameraAllowed, setCameraAllowed] = useState(true);
  const [storageAllowed, setStorageAllowed] = useState(true);
  const [phoneAllowed, setPhoneAllowed] = useState(false);
  const [contactsAllowed, setContactsAllowed] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const checkPermissionsStatus = async () => {
      const loc = await isGranted('location');
      const notif = await isGranted('notification');
      const cam = await isGranted('camera');
      const stor = (await isGranted('storage')) || (await isGranted('photos'));
      const ph = await isGranted('phone');
      const cont = await isGranted('contacts');

      if (mounted.current) {
        setLocationAllowed(loc || true); // Default to visually allowed as in design
        setNotificationAllowed(notif || true);
        setCameraAllowed(cam || true);
        setStorageAllowed(stor || true);
        setPhoneAllowed(ph);
        setContactsAllowed(cont);
      }
    };
    void checkPermissionsStatus();
    return () => {
      mounted.current = false;
    };
  }, []);

  const request = async (permission: AppPermission, onResult: (granted: boolean) => void) => {
    const granted = await requestPermission(permission);
    if (mounted.current) onResult(granted);
  };

  const onContinue = () => {
    if (!mounted.current) return;
    if (router.canPop()) {
      router.pop();
    } else {
      router.go('/main');
    }
  };

  const tealPrimary = AppColors.primary;
  const tealBgLight = AppColors.primaryLight;
  const darkText = AppColors.lightTextPrimary;
  const subtitleColor = AppColors.lightTextSecondary;
  const borderColor = AppColors.lightBorder;

  return (
    <View style={{ flex: 1, backgroundColor: Colors.white, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View style={{ height: h(10) }} />

      {/* 1. TOP BAR HEADER */}
      <View style={{ paddingHorizontal: w(16), flexDirection: 'row', alignItems: 'center' }}>
        {/* Back Circle Button */}
        <Pressable
          onPress={() => {
            if (router.canPop()) {
              router.pop();
            }
          }}
          style={{
            padding: r(8),
            backgroundColor: Colors.white,
            borderRadius: 999,
            borderWidth: 1,
            borderColor,
          }}
        >
          <Icon name="arrow_back_rounded" size={sp(20)} color={darkText} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ fontSize: sp(18), fontWeight: '800', color: darkText }}>App Permissions</Text>
          <View style={{ height: h(2) }} />
          <Text
            style={{
              textAlign: 'center',
              fontSize: sp(11.5),
              fontWeight: '500',
              color: subtitleColor,
              lineHeight: sp(11.5) * 1.2,
            }}
          >
            {'Allow the following permissions for a\nsmooth and safe delivery experience'}
          </Text>
        </View>
        {/* Skip Text Button */}
        <Pressable onPress={onContinue}>
          <Text style={{ fontSize: sp(14), fontWeight: '700', color: tealPrimary }}>Skip</Text>
        </Pressable>
      </View>

      <View style={{ height: h(14) }} />

      {/* SCROLLABLE CONTENT AREA */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: w(16) }}>
        {/* 2. TOP HERO CARD */}
        <View
          style={{
            padding: r(16),
            backgroundColor: tealBgLight,
            borderRadius: r(16),
            borderWidth: 1,
            borderColor: '#D0F2EC',
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          {/* Left Hero Scooter Rider Illustration */}
          <HeroImage color={tealPrimary} />
          <View style={{ width: w(12) }} />

          {/* Right Feature Bullet Points */}
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: sp(13.5), fontWeight: '800', color: darkText, lineHeight: sp(13.5) * 1.2 }}>
              We need a few permissions to help you deliver better
            </Text>
            <View style={{ height: h(10) }} />
            <HeroBullet icon="shield_rounded" title="Your data is safe" subtitle="We never share your personal data" />
            <View style={{ height: h(8) }} />
            <HeroBullet
              icon="rocket_launch_rounded"
              title="Faster & smarter deliveries"
              subtitle="Get accurate routes and real-time updates"
            />
            <View style={{ height: h(8) }} />
            <HeroBullet
              icon="headset_mic_rounded"
              title="Better support"
              subtitle="Helps us assist you quickly when needed"
            />
          </View>
        </View>

        <View style={{ height: h(14) }} />

        {/* 3. PERMISSIONS LIST CARDS */}
        <PermissionCard
          icon="location_on_rounded"
          title="Location"
          subtitle="To find nearby orders and navigate"
          isRequired
          isAllowed={locationAllowed}
          onTap={() => void request('location', setLocationAllowed)}
        />

        <View style={{ height: h(10) }} />

        <PermissionCard
          icon="notifications_rounded"
          title="Notifications"
          subtitle="To receive order and account updates"
          isRequired
          isAllowed={notificationAllowed}
          onTap={() => void request('notification', setNotificationAllowed)}
        />

        <View style={{ height: h(10) }} />

        <PermissionCard
          icon="camera_alt_rounded"
          title="Camera"
          subtitle="To upload documents and capture proof"
          isRequired
          isAllowed={cameraAllowed}
          onTap={() => void request('camera', setCameraAllowed)}
        />

        <View style={{ height: h(10) }} />

        <PermissionCard
          icon="folder_rounded"
          title="Storage"
          subtitle="To store documents and app data"
          isRequired
          isAllowed={storageAllowed}
          onTap={() => void request('storage', setStorageAllowed)}
        />

        <View style={{ height: h(10) }} />

        <PermissionCard
          icon="phone_rounded"
          title="Phone"
          subtitle="To call customers and restaurants"
          isRequired={false}
          isAllowed={phoneAllowed}
          onTap={() => void request('phone', setPhoneAllowed)}
        />

        <View style={{ height: h(10) }} />

        <PermissionCard
          icon="person_rounded"
          title="Contacts"
          subtitle="To share your contact with customers"
          isRequired={false}
          isAllowed={contactsAllowed}
          onTap={() => void request('contacts', setContactsAllowed)}
        />

        <View style={{ height: h(14) }} />

        {/* 4. PRIVACY BANNER AT BOTTOM */}
        <View
          style={{
            paddingHorizontal: w(14),
            paddingVertical: h(12),
            backgroundColor: tealBgLight,
            borderRadius: r(14),
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Icon name="shield_outlined" size={sp(24)} color={tealPrimary} />
          <View style={{ width: w(10) }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: sp(13), fontWeight: '700', color: darkText }}>Your Privacy is Important</Text>
            <View style={{ height: h(2) }} />
            <Text style={{ fontSize: sp(11), fontWeight: '400', color: subtitleColor }}>
              We only use these permissions to improve your delivery experience.
            </Text>
          </View>
          <View style={{ width: w(8) }} />
          {/* 3D Shield Graphic */}
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="shield_rounded" size={sp(36)} color={withAlpha(tealPrimary, 0.3)} />
            <View style={{ position: 'absolute' }}>
              <Icon name="lock_rounded" size={sp(16)} color={tealPrimary} />
            </View>
          </View>
        </View>

        <View style={{ height: h(16) }} />
      </ScrollView>

      {/* 5. BOTTOM CONTINUE BUTTON */}
      <View style={{ padding: r(16) }}>
        <Pressable
          onPress={onContinue}
          style={{
            width: '100%',
            height: h(50),
            backgroundColor: tealPrimary,
            borderRadius: r(12),
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: sp(16), fontWeight: '700', color: Colors.white }}>Continue</Text>
          <View style={{ width: w(8) }} />
          <Icon name="arrow_forward_rounded" size={sp(20)} color={Colors.white} />
        </Pressable>
      </View>
    </View>
  );
}

function HeroImage({ color }: { color: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={{ width: w(105), height: h(110), borderRadius: r(12), overflow: 'hidden' }}>
      {failed ? (
        <View style={{ flex: 1, backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="two_wheeler_rounded" size={sp(40)} color={color} />
        </View>
      ) : (
        <Image
          source={require('../../../../../assets/images/splash.webp')}
          contentFit="contain"
          style={{ width: '100%', height: '100%' }}
          onError={() => setFailed(true)}
        />
      )}
    </View>
  );
}

function HeroBullet({ icon, title, subtitle }: { icon: string; title: string; subtitle: string }) {
  const tealPrimary = AppColors.primary;
  const darkText = AppColors.lightTextPrimary;
  const subtitleColor = AppColors.lightTextSecondary;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
      <View style={{ padding: r(4), backgroundColor: Colors.white, borderRadius: 999 }}>
        <Icon name={icon} size={sp(14)} color={tealPrimary} />
      </View>
      <View style={{ width: w(8) }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: sp(11.5), fontWeight: '700', color: darkText }}>{title}</Text>
        <Text style={{ fontSize: sp(9.5), fontWeight: '400', color: subtitleColor, lineHeight: sp(9.5) * 1.2 }}>
          {subtitle}
        </Text>
      </View>
    </View>
  );
}

function PermissionCard({
  icon,
  title,
  subtitle,
  isRequired,
  isAllowed,
  onTap,
}: {
  icon: string;
  title: string;
  subtitle: string;
  isRequired: boolean;
  isAllowed: boolean;
  onTap: () => void;
}) {
  const tealPrimary = AppColors.primary;
  const tealBgLight = AppColors.primaryLight;
  const darkText = AppColors.lightTextPrimary;
  const subtitleColor = AppColors.lightTextSecondary;
  const borderColor = AppColors.lightBorder;

  return (
    <View
      style={{
        paddingHorizontal: w(14),
        paddingVertical: h(14),
        backgroundColor: Colors.white,
        borderRadius: r(14),
        borderWidth: 1,
        borderColor,
        shadowColor: '#000',
        shadowOpacity: 0.02,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      {/* Left Circle Icon */}
      <View style={{ padding: r(10), backgroundColor: tealBgLight, borderRadius: 999 }}>
        <Icon name={icon} size={sp(22)} color={tealPrimary} />
      </View>
      <View style={{ width: w(12) }} />

      {/* Title, Tag & Subtitle */}
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ fontSize: sp(14.5), fontWeight: '700', color: darkText }}>{title}</Text>
          <View style={{ width: w(8) }} />
          <View
            style={{
              paddingHorizontal: w(8),
              paddingVertical: h(2),
              backgroundColor: isRequired ? tealBgLight : '#F1F5F9',
              borderRadius: r(10),
            }}
          >
            <Text style={{ fontSize: sp(10), fontWeight: '700', color: isRequired ? tealPrimary : '#64748B' }}>
              {isRequired ? 'Required' : 'Optional'}
            </Text>
          </View>
        </View>
        <View style={{ height: h(2) }} />
        <Text style={{ fontSize: sp(11.5), fontWeight: '400', color: subtitleColor }}>{subtitle}</Text>
      </View>
      <View style={{ width: w(8) }} />

      {/* Right Status Action */}
      <Pressable onPress={onTap} style={{ flexDirection: 'row', alignItems: 'center', borderRadius: r(8) }}>
        {isAllowed ? (
          <>
            <Text style={{ fontSize: sp(13), fontWeight: '700', color: tealPrimary }}>Allowed</Text>
            <View style={{ width: w(6) }} />
            <View style={{ padding: r(2), backgroundColor: AppColors.online, borderRadius: 999 }}>
              <Icon name="check_rounded" size={sp(12)} color={Colors.white} />
            </View>
          </>
        ) : (
          <Text style={{ fontSize: sp(13), fontWeight: '700', color: tealPrimary }}>Allow</Text>
        )}
        <View style={{ width: w(6) }} />
        <Icon name="chevron_right_rounded" size={sp(20)} color={subtitleColor} />
      </Pressable>
    </View>
  );
}
