import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export type IdPhoto = {
  /** Archivo local, solo para la vista previa */
  uri: string;
  /** JPEG en Base64, sin prefijo: es lo que se envía */
  base64: string;
};

export type IdPhotoSource = 'camera' | 'library';

export type CaptureResult =
  | { kind: 'ok'; photo: IdPhoto }
  | { kind: 'cancelled' }
  | { kind: 'denied'; canAskAgain: boolean }
  | { kind: 'error' };

/**
 * Saca (o elige) una foto y la deja lista para enviar.
 * Re-codificarla la achica y además descarta los metadatos EXIF (que pueden traer la ubicación GPS).
 * maxSide: lado más largo en píxeles.
 */
export async function capturePhoto(
  source: IdPhotoSource,
  { maxSide, compress }: { maxSide: number; compress: number },
): Promise<CaptureResult> {
  const MAX_SIDE = maxSide;
  try {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return { kind: 'denied', canAskAgain: permission.canAskAgain };
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false, base64: false };
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return { kind: 'cancelled' };

    const context = ImageManipulator.manipulate(asset.uri, { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE });
    if (asset.width > MAX_SIDE || asset.height > MAX_SIDE) {
      context.resize(asset.width >= asset.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
    }
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
    context.release();
    image.release();

    const base64 = saved.base64?.replace(/^data:[^,]*,/, '');
    if (!base64) return { kind: 'error' };
    return { kind: 'ok', photo: { uri: saved.uri, base64 } };
  } catch {
    return { kind: 'error' };
  }
}

/** DNI: 1280 px alcanza para leer los datos y comparar la cara (~200 KB). */
export function captureIdPhoto(source: IdPhotoSource) {
  return capturePhoto(source, { maxSide: 1280, compress: 0.7 });
}

/** Fotos de la solicitud para trabajar: más chicas, porque son muchas (~120 KB cada una). */
export function captureDocumentPhoto(source: IdPhotoSource) {
  return capturePhoto(source, { maxSide: 1024, compress: 0.6 });
}
