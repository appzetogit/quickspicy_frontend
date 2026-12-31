import React, { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Camera, CameraView } from 'expo-camera';
import type { AppError, Result } from '../../../../core/error/result';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { Icon } from '../../../../ui/Icon';
import { showDialog } from '../../../../ui/overlay';
import { Text } from '../../../../ui/Text';

export type DutyPhoto = { uri: string; mimeType?: string | null };

type Props = {
  /** Mandatory: no "Skip". */
  required: boolean;
  upload: (photo: DutyPhoto) => Promise<Result<void, AppError>>;
};

/**
 * The rider's live photo before going online. True once it is saved, or
 * skipped where it is optional. Front camera only: the phone's own camera app
 * has a button to switch cameras, so the picture is taken here, without one.
 */
export async function askDutyPhoto(props: Props): Promise<boolean> {
  const done = await showDialog<boolean>({
    useDefaultContainer: false,
    barrierDismissible: false,
    builder: (close) => <DutyPhotoDialog {...props} close={close} />,
  });
  return done === true;
}

function DutyPhotoDialog({ required, upload, close }: Props & { close: (done: boolean) => void }) {
  const c = useAppPalette();
  const { width, height } = useWindowDimensions();
  const [photo, setPhoto] = useState<DutyPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Refused for good: only the phone's settings can allow the camera now. */
  const [blocked, setBlocked] = useState(false);
  const camera = useRef<CameraView>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  /** The preview is running: a picture asked for sooner fails. */
  const [cameraReady, setCameraReady] = useState(false);

  const send = async (taken: DutyPhoto) => {
    setBusy(true);
    setError('');
    const result = await upload(taken);
    setBusy(false);
    result.when({
      success: () => close(true),
      failure: (e: AppError) => setError(`${e.message} Your photo is kept, so you can try again.`),
    });
  };

  const closeCamera = (message = '') => {
    setCameraOpen(false);
    setCameraReady(false);
    if (message) setError(message);
  };

  const openCamera = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const permission = await Camera.requestCameraPermissionsAsync();
      setBlocked(!permission.granted && !permission.canAskAgain);
      if (!permission.granted) {
        setError(
          permission.canAskAgain
            ? 'Allow the camera to take your photo.'
            : 'The camera is turned off for this app. Open Settings, tap Permissions, then Camera, and allow it.',
        );
        return;
      }
      setPhoto(null);
      setCameraOpen(true);
    } catch {
      setError('The camera could not be opened. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const takePhoto = async () => {
    if (busy || !cameraReady) return;
    setBusy(true);
    setError('');
    try {
      const shot = await camera.current?.takePictureAsync({ quality: 0.5 });
      if (shot == null) throw new Error('no picture');
      const taken = { uri: shot.uri, mimeType: 'image/jpeg' };
      setPhoto(taken);
      closeCamera();
      await send(taken);
    } catch {
      setError('The photo could not be taken. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const button = (label: string, onPress: () => void, filled: boolean) => (
    <Pressable
      disabled={busy}
      onPress={onPress}
      style={{
        marginTop: 10,
        height: 48,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: filled ? AppColors.primary : 'transparent',
        borderWidth: filled ? 0 : 1,
        borderColor: c.border,
        opacity: busy ? 0.6 : 1,
      }}
    >
      <Text style={{ fontSize: 15, fontWeight: '700', color: filled ? Colors.white : c.textPrimary }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ width: Math.min(width - 40, 380), maxHeight: height * 0.88, borderRadius: 22, overflow: 'hidden', backgroundColor: c.surface }}>
      <ScrollView bounces={false} contentContainerStyle={{ padding: 20 }}>
        {cameraOpen ? (
          <View style={{ alignSelf: 'center', width: 225, height: 300, borderRadius: 18, overflow: 'hidden', backgroundColor: Colors.black }}>
            <CameraView
              ref={camera}
              facing="front"
              style={{ flex: 1 }}
              onCameraReady={() => setCameraReady(true)}
              onMountError={() => closeCamera('The front camera could not be opened. Close other camera apps and try again.')}
            />
          </View>
        ) : (
        <View
          style={{
            alignSelf: 'center',
            width: 150,
            height: 150,
            borderRadius: 75,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: withAlpha(AppColors.primary, 0.12),
          }}
        >
          {photo != null ? (
            <Image source={{ uri: photo.uri }} contentFit="cover" style={{ width: 150, height: 150 }} />
          ) : (
            <Icon name="photo_camera_outlined" size={56} color={AppColors.primary} />
          )}
        </View>
        )}
        <Text style={{ marginTop: 16, fontSize: 19, fontWeight: '800', textAlign: 'center', color: c.textPrimary }}>
          Take your photo to go online
        </Text>
        <Text style={{ marginTop: 6, fontSize: 13.5, lineHeight: 20, textAlign: 'center', color: c.textSecondary }}>
          {required
            ? 'A live photo is needed once a day before you start. Keep your face clearly visible.'
            : 'A live photo once a day before you start. Keep your face clearly visible.'}
        </Text>
        {error.length > 0 && (
          <Text accessibilityRole="alert" style={{ marginTop: 12, fontSize: 13, lineHeight: 19, textAlign: 'center', color: AppColors.error }}>
            {error}
          </Text>
        )}
        {busy && (
          <View style={{ marginTop: 14, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', columnGap: 8 }}>
            <ActivityIndicator color={AppColors.primary} />
            {photo != null && <Text style={{ fontSize: 13, color: c.textSecondary }}>Sending your photo…</Text>}
          </View>
        )}
        <View style={{ height: 8 }} />
        {blocked && button('Open Settings', () => void Linking.openSettings(), true)}
        {photo != null && button('Try again', () => void send(photo), true)}
        {cameraOpen
          ? button(cameraReady ? 'Take photo' : 'Starting camera…', () => void takePhoto(), true)
          : button(photo != null ? 'Retake photo' : blocked ? 'I have allowed it' : 'Open camera', () => void openCamera(), photo == null && !blocked)}
        {required ? button('Stay offline', () => close(false), false) : button('Skip for now', () => close(true), false)}
      </ScrollView>
    </View>
  );
}
