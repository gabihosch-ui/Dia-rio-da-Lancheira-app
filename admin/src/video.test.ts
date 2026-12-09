import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: {} }));

import { checkVideoFile, formatSeconds, MAX_VIDEO_BYTES, TUS_CHUNK_BYTES, videoErrorMessage, videoLabel } from './video';

describe('checkVideoFile', () => {
  it('aceita vídeo por tipo ou extensão', () => {
    expect(checkVideoFile({ name: 'a.bin', type: 'video/mp4', size: 10 })).toBeNull();
    expect(checkVideoFile({ name: 'Receita.MOV', type: '', size: 10 })).toBeNull();
  });
  it('recusa outros arquivos, vazios e grandes demais', () => {
    expect(checkVideoFile({ name: 'foto.jpg', type: 'image/jpeg', size: 10 })).toMatch(/arquivo de vídeo/);
    expect(checkVideoFile({ name: 'a.mp4', type: 'video/mp4', size: 0 })).toMatch(/vazio/);
    expect(checkVideoFile({ name: 'a.mp4', type: 'video/mp4', size: MAX_VIDEO_BYTES + 1 })).toMatch(/30 GB/);
  });
});

describe('rótulos', () => {
  it('mostra a situação e a duração', () => {
    expect(videoLabel(null)).toBe('Sem vídeo');
    expect(videoLabel({ provider_video_id: 'x', status: 'pronto', duracao_segundos: 95 })).toBe(
      'Pronto para assistir · 1 min 35 s',
    );
    expect(videoLabel({ provider_video_id: 'x', status: 'pendente', duracao_segundos: null })).toMatch(/Processando/);
    expect(formatSeconds(null)).toBe('');
    expect(formatSeconds(40)).toBe('40 s');
  });
  it('traduz códigos de erro do servidor', () => {
    expect(videoErrorMessage('video_not_protected')).toMatch(/Require signed URLs/);
    expect(videoErrorMessage('qualquer')).toMatch(/Tente novamente/);
  });
  it('partes do envio são múltiplas de 256 KB', () => {
    expect(TUS_CHUNK_BYTES % (256 * 1024)).toBe(0);
  });
});

describe('detalhe do erro da Cloudflare', () => {
  it('mostra a dica e o código técnico', () => {
    expect(videoErrorMessage('video_provider_error', { http: 403, codigo: 10000, dica: 'Token sem permissão.' })).toBe(
      'Token sem permissão. (Cloudflare HTTP 403, código 10000)',
    );
    expect(videoErrorMessage('video_provider_error', { http: 500 })).toMatch(/Cloudflare HTTP 500\)$/);
  });
});
