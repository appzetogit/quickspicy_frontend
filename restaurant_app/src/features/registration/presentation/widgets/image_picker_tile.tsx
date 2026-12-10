import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { showModalBottomSheet } from '../../../../ui/overlay';
import { Colors } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../config/theme/app_colors';
import type { XFile } from '../../domain/registration_form_data';

type ImageSource = 'camera' | 'gallery';

/** "Take a photo / Choose from gallery" (or "Record a video" for video). Null when dismissed. */
export function askImageSource({ video = false }: { video?: boolean } = {}): Promise<ImageSource | null | undefined> {
  return showModalBottomSheet<ImageSource>({
    backgroundColor: Colors.white,
    borderRadius: 20,
    builder: (close) => <SourceSheet close={close} video={video} />,
  });
}

function SourceSheet({ close, video = false }: { close: (v?: ImageSource) => void; video?: boolean }) {
  const insets = useSafeAreaInsets();
  const tile = (icon: string, title: string, value: ImageSource) => (
    <Pressable
      onPress={() => close(value)}
      style={{ flexDirection: 'row', alignItems: 'center', height: 56, paddingHorizontal: 16 }}
    >
      <Icon name={icon} color={AppColors.primary} />
      <View style={{ width: 16 }} />
      <Text style={{ fontSize: 16, color: Colors.black87 }}>{title}</Text>
    </Pressable>
  );
  return (
    <View style={{ paddingBottom: insets.bottom }}>
      {video ? tile('videocam_outlined', 'Record a video', 'camera') : tile('photo_camera_outlined', 'Take a photo', 'camera')}
      {tile('photo_library_outlined', 'Choose from gallery', 'gallery')}
    </View>
  );
}

export async function pickImageWithSourceSheet(): Promise<XFile | null> {
  const source = await askImageSource();
  if (source == null) return null;
  // Camera sensors on modern phones commonly output 12-108MP photos.
  // imageQuality alone only re-encodes at that same resolution — decoding
  // one of those into memory just to show a small thumbnail is a common
  // OutOfMemoryError crash on low-end devices. expo-image downsamples
  // thumbnails itself.
  // RN: expo-image-picker has no maxWidth/maxHeight (1600) option; only quality is applied.
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.82 };
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return null;
  }
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || result.assets.length === 0) return null;
  return result.assets[0];
}

function RemoveButton({ onTap, padding, size }: { onTap: () => void; padding: number; size: number }) {
  return (
    <Pressable
      onPress={onTap}
      hitSlop={4}
      style={{ padding, backgroundColor: Colors.black54, borderRadius: 999 }}
    >
      <Icon name="close" color={Colors.white} size={size} />
    </Pressable>
  );
}

export interface ImagePickerTileProps {
  label: string;
  image: XFile | null;
  onPick: () => void;
  onRemove: () => void;
  required?: boolean;
  height?: number;
}

/**
 * A single-image upload tile: dashed placeholder when empty, thumbnail +
 * remove button once a file is picked.
 */
export function ImagePickerTile({ label, image, onPick, onRemove, required = false, height = 120 }: ImagePickerTileProps) {
  return (
    <View>
      <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>
        {label}
        {required && <Text style={{ color: AppColors.error }}> *</Text>}
      </Text>
      <View style={{ height: 8 }} />
      <Pressable
        onPress={onPick}
        style={{
          height,
          width: '100%',
          backgroundColor: Colors.white,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: Colors.black12,
        }}
      >
        {image == null ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="cloud_upload_outlined" color={AppColors.primary} size={28} />
            <View style={{ height: 6 }} />
            <Text style={{ fontSize: 12, color: Colors.black45 }}>Tap to upload</Text>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <Image
              source={{ uri: image.uri }}
              contentFit="cover"
              style={{ flex: 1, borderRadius: 14 }}
            />
            <View style={{ position: 'absolute', top: 6, right: 6 }}>
              <RemoveButton onTap={onRemove} padding={4} size={16} />
            </View>
          </View>
        )}
      </Pressable>
    </View>
  );
}

export interface MultiImagePickerGridProps {
  images: XFile[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  maxCount?: number;
}

/**
 * Multi-image picker grid (menu photos) — up to [maxCount] thumbnails plus
 * an "add" tile.
 */
export function MultiImagePickerGrid({ images, onAdd, onRemove, maxCount = 10 }: MultiImagePickerGridProps) {
  const [width, setWidth] = useState(0);
  const spacing = 10;
  const tile = width > 0 ? (width - spacing * 2) / 3 : 0;
  const itemCount = images.length < maxCount ? images.length + 1 : images.length;

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing, rowGap: spacing }}
    >
      {tile > 0 &&
        Array.from({ length: itemCount }, (_, index) => {
          if (index === images.length) {
            return (
              <Pressable
                key="add"
                onPress={onAdd}
                style={{
                  width: tile,
                  height: tile,
                  backgroundColor: Colors.white,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: Colors.black12,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="add_photo_alternate_outlined" color={AppColors.primary} />
              </Pressable>
            );
          }
          const image = images[index];
          return (
            <View key={`${image.uri}-${index}`} style={{ width: tile, height: tile }}>
              <Image source={{ uri: image.uri }} contentFit="cover" style={{ flex: 1, borderRadius: 12 }} />
              <View style={{ position: 'absolute', top: 4, right: 4 }}>
                <RemoveButton onTap={() => onRemove(index)} padding={3} size={14} />
              </View>
            </View>
          );
        })}
    </View>
  );
}
