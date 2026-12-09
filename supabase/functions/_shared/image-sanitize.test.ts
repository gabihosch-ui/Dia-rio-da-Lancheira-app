/// <reference types="node" />
// Cenário 8 de docs/SEGURANCA.md (upload inválido) — parte que roda sem servidor.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MAX_IMAGE_BYTES, detectKind, sanitizeImage } from './image-sanitize';

const fixture = (name: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures', name)));
const has = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(Buffer.from(text));

describe('sanitizeImage', () => {
  it('JPEG: remove EXIF, GPS e comentário e mantém a imagem', () => {
    const input = fixture('com-gps.jpg');
    expect(has(input, 'CameraTeste')).toBe(true);
    expect(has(input, 'secreto')).toBe(true);
    const r = sanitizeImage(input);
    if (!r.ok) throw new Error(r.reason);
    expect(r.kind).toBe('jpeg');
    expect([r.width, r.height]).toEqual([16, 8]);
    expect(r.removedSegments).toBeGreaterThanOrEqual(2);
    expect(has(r.bytes, 'Exif')).toBe(false);
    expect(has(r.bytes, 'CameraTeste')).toBe(false);
    expect(has(r.bytes, 'secreto')).toBe(false);
    // Continua sendo JPEG: começa com SOI e termina com EOI.
    expect([r.bytes[0], r.bytes[1]]).toEqual([0xff, 0xd8]);
    expect([r.bytes[r.bytes.length - 2], r.bytes[r.bytes.length - 1]]).toEqual([0xff, 0xd9]);
    // Limpar de novo não muda nada.
    const again = sanitizeImage(r.bytes);
    if (!again.ok) throw new Error(again.reason);
    expect(Buffer.from(again.bytes).equals(Buffer.from(r.bytes))).toBe(true);
  });

  it('JPEG: descarta dados escondidos depois do fim da imagem', () => {
    const input = fixture('com-gps.jpg');
    const withTrailer = new Uint8Array([...input, ...Buffer.from('<?php echo 1; ?>')]);
    const r = sanitizeImage(withTrailer);
    if (!r.ok) throw new Error(r.reason);
    expect(has(r.bytes, 'php')).toBe(false);
  });

  it('PNG: remove blocos de texto e mantém a imagem', () => {
    const input = fixture('com-texto.png');
    expect(has(input, 'Secreta')).toBe(true);
    const r = sanitizeImage(input);
    if (!r.ok) throw new Error(r.reason);
    expect(r.kind).toBe('png');
    expect([r.width, r.height]).toEqual([16, 8]);
    expect(has(r.bytes, 'Secreta')).toBe(false);
    expect(has(r.bytes, 'IDAT')).toBe(true);
    expect(has(r.bytes, 'IEND')).toBe(true);
  });

  it('recusa arquivo vazio', () => {
    expect(sanitizeImage(new Uint8Array())).toEqual({ ok: false, reason: 'empty' });
  });

  it('recusa arquivo grande demais', () => {
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set([0xff, 0xd8, 0xff]);
    expect(sanitizeImage(big)).toEqual({ ok: false, reason: 'too_large' });
  });

  it('recusa tipos que não são JPEG nem PNG, mesmo com nome de foto', () => {
    const gif = Buffer.from('GIF89a\x01\x00\x01\x00', 'binary');
    const exe = Buffer.from('MZ\x90\x00 programa', 'binary');
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    for (const b of [gif, exe, html, svg]) {
      expect(sanitizeImage(new Uint8Array(b))).toEqual({ ok: false, reason: 'unsupported_type' });
    }
  });

  it('recusa JPEG e PNG truncados ou corrompidos', () => {
    const jpg = fixture('com-gps.jpg');
    expect(sanitizeImage(jpg.subarray(0, 40))).toEqual({ ok: false, reason: 'corrupt' });
    const png = fixture('com-texto.png');
    expect(sanitizeImage(png.subarray(0, 30))).toEqual({ ok: false, reason: 'corrupt' });
    expect(sanitizeImage(new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01]))).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('recusa dimensões absurdas (bomba de descompressão)', () => {
    const png = new Uint8Array(fixture('com-texto.png'));
    // IHDR: largura começa no byte 16.
    png.set([0x00, 0x01, 0x86, 0xa0], 16); // 100000 px
    expect(sanitizeImage(png)).toEqual({ ok: false, reason: 'bad_dimensions' });
  });

  it('detectKind ignora o que o nome ou o cabeçalho dizem', () => {
    expect(detectKind(new Uint8Array(Buffer.from('não é imagem')))).toBeNull();
    expect(detectKind(fixture('com-gps.jpg'))).toBe('jpeg');
    expect(detectKind(fixture('com-texto.png'))).toBe('png');
  });
});
