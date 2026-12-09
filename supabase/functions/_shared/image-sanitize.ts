// Validação e limpeza de imagens enviadas pela comunidade (SERVIDOR APENAS).
//
// Sem dependências do Deno: testado com o Jest (image-sanitize.test.ts).
//
// O que faz:
//  * Descobre o tipo REAL pelo conteúdo (assinatura do arquivo), não pelo nome
//    nem pelo cabeçalho enviado. Aceita só JPEG e PNG.
//  * Recusa arquivo vazio, grande demais, truncado ou com dimensões absurdas.
//  * Remove metadados: no JPEG, todos os blocos APP1..APP15 (EXIF, GPS, XMP,
//    ICC, Photoshop/IPTC) e comentários; no PNG, todos os blocos que não são
//    necessários para desenhar a imagem (textos, eXIf, datas etc.).
//
// O app já reduz e regrava a foto antes de enviar; esta é a segunda barreira.

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_DIMENSION = 6000;

export type ImageKind = 'jpeg' | 'png';

export type SanitizeResult =
  | { ok: true; kind: ImageKind; bytes: Uint8Array; width: number; height: number; removedSegments: number }
  | { ok: false; reason: 'empty' | 'too_large' | 'unsupported_type' | 'corrupt' | 'bad_dimensions' };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function detectKind(b: Uint8Array): ImageKind | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && PNG_SIGNATURE.every((v, i) => b[i] === v)) return 'png';
  return null;
}

export function sanitizeImage(input: Uint8Array): SanitizeResult {
  if (!input || input.length === 0) return { ok: false, reason: 'empty' };
  if (input.length > MAX_IMAGE_BYTES) return { ok: false, reason: 'too_large' };
  const kind = detectKind(input);
  if (!kind) return { ok: false, reason: 'unsupported_type' };
  const r = kind === 'jpeg' ? sanitizeJpeg(input) : sanitizePng(input);
  if (!r) return { ok: false, reason: 'corrupt' };
  if (r.width < 1 || r.height < 1 || r.width > MAX_DIMENSION || r.height > MAX_DIMENSION) {
    return { ok: false, reason: 'bad_dimensions' };
  }
  return { ok: true, kind, ...r };
}

// ---------------------------------------------------------------- JPEG

// Marcadores de início de quadro (SOF) que trazem altura e largura.
const SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function sanitizeJpeg(b: Uint8Array) {
  const out: Uint8Array[] = [b.subarray(0, 2)]; // SOI
  let i = 2;
  let width = 0;
  let height = 0;
  let removed = 0;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    // Bytes de preenchimento 0xFF são permitidos entre marcadores.
    while (i < b.length && b[i] === 0xff) i++;
    if (i >= b.length) return null;
    const marker = b[i];
    const start = i - 1;
    i++;
    if (marker === 0xd9) {
      out.push(new Uint8Array([0xff, 0xd9]));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(new Uint8Array([0xff, marker]));
      continue;
    }
    if (i + 2 > b.length) return null;
    const len = (b[i] << 8) | b[i + 1];
    if (len < 2 || i + len > b.length) return null;
    const segEnd = i + len;

    if (SOF_MARKERS.has(marker)) {
      if (len < 7) return null;
      height = (b[i + 3] << 8) | b[i + 4];
      width = (b[i + 5] << 8) | b[i + 6];
    }

    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (isMetadata) {
      removed++;
    } else {
      out.push(new Uint8Array([0xff, marker]), b.subarray(i, segEnd));
    }
    i = segEnd;

    if (marker === 0xda) {
      // Dados da imagem até o fim; após o último marcador EOI qualquer lixo é descartado.
      const eoi = lastIndexOfEoi(b, i);
      if (eoi < 0) return null;
      out.push(b.subarray(i, eoi + 2));
      i = eoi + 2;
      break;
    }
  }
  if (!width || !height) return null;
  return { bytes: concat(out), width, height, removedSegments: removed };
}

function lastIndexOfEoi(b: Uint8Array, from: number) {
  for (let k = b.length - 2; k >= from; k--) {
    if (b[k] === 0xff && b[k + 1] === 0xd9) return k;
  }
  return -1;
}

// ---------------------------------------------------------------- PNG

// Blocos mantidos: os essenciais e os que afetam cor/transparência.
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'sBIT', 'bKGD', 'pHYs']);

function sanitizePng(b: Uint8Array) {
  const out: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  let width = 0;
  let height = 0;
  let removed = 0;
  let sawEnd = false;
  let first = true;
  while (i + 12 <= b.length) {
    const len = ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    const end = i + 12 + len;
    if (end > b.length || !/^[A-Za-z]{4}$/.test(type)) return null;
    if (first) {
      if (type !== 'IHDR' || len !== 13) return null;
      width = readU32(b, i + 8);
      height = readU32(b, i + 12);
      first = false;
    }
    if (PNG_KEEP.has(type)) out.push(b.subarray(i, end));
    else removed++;
    i = end;
    if (type === 'IEND') {
      sawEnd = true;
      break;
    }
  }
  if (!sawEnd || !width || !height) return null;
  return { bytes: concat(out), width, height, removedSegments: removed };
}

function readU32(b: Uint8Array, i: number) {
  return ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
}

function concat(parts: Uint8Array[]) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
