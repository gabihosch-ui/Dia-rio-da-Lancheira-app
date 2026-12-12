import { isDemoBlocked } from './demo-mode';

describe('modo demonstração', () => {
  it('é bloqueado na versão publicada sem Supabase', () => {
    expect(isDemoBlocked(false, false)).toBe(true);
  });
  it('continua disponível em desenvolvimento e nunca atrapalha o app configurado', () => {
    expect(isDemoBlocked(false, true)).toBe(false);
    expect(isDemoBlocked(true, false)).toBe(false);
    expect(isDemoBlocked(true, true)).toBe(false);
  });
});
