/**
 * Escolha e preparo de fotos no aparelho.
 * A foto é reduzida (lado maior até 1600 px) e REGRAVADA como JPEG: a imagem
 * nova é gerada a partir dos pixels, sem os metadados da original (EXIF/GPS).
 * O servidor confere e limpa de novo (função comunidade-foto).
 */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { PreparedPhoto } from '@/services/types';

import { COMMUNITY_LIMITS, fitWithin } from './community';

export async function preparePhoto(uri: string, width: number, height: number): Promise<PreparedPhoto> {
  const ctx = ImageManipulator.manipulate(uri);
  if (width > 0 && height > 0 && Math.max(width, height) > COMMUNITY_LIMITS.photoMaxSide) {
    ctx.resize(fitWithin(width, height, COMMUNITY_LIMITS.photoMaxSide));
  } else if (!(width > 0 && height > 0)) {
    // Sem dimensões informadas: limita pela largura.
    ctx.resize({ width: COMMUNITY_LIMITS.photoMaxSide });
  }
  const ref = await ctx.renderAsync();
  const saved = await ref.saveAsync({ compress: COMMUNITY_LIMITS.photoQuality, format: SaveFormat.JPEG, base64: true });
  if (!saved.base64) throw new Error('Falha ao preparar a foto.');
  return { uri: saved.uri, width: saved.width, height: saved.height, base64: saved.base64 };
}

/** Abre a galeria. Devolve [] se a pessoa cancelar. */
export async function pickPhotos(max: number): Promise<PreparedPhoto[]> {
  if (max <= 0) return [];
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: max > 1,
    selectionLimit: max,
    allowsEditing: max === 1,
    aspect: max === 1 ? [1, 1] : undefined,
    quality: 1,
    exif: false,
  });
  if (result.canceled) return [];
  const out: PreparedPhoto[] = [];
  for (const a of result.assets.slice(0, max)) {
    out.push(await preparePhoto(a.uri, a.width, a.height));
  }
  return out;
}
