import type { ImagePickerAsset } from 'expo-image-picker';

/** RN FormData file part (Dio `MultipartFile`). */
export interface MultipartFile {
  uri: string;
  name: string;
  type: string;
}

/**
 * Converts a picked image into a multipart file part for `FormData`.
 * RN: FormData streams the file from its `uri`, so the bytes are not read
 * into memory first the way Dio's `MultipartFile.fromBytes` did.
 */
export async function xFileToMultipart(file: ImagePickerAsset): Promise<MultipartFile> {
  const name = file.fileName ?? file.uri.split('/').pop() ?? 'image.jpg';
  return { uri: file.uri, name, type: file.mimeType ?? 'image/jpeg' };
}
