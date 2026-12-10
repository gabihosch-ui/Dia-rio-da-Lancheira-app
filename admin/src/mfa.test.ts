import { describe, expect, it } from 'vitest';

import { cleanTotpCode, mfaGate } from './mfa';
import { dbMessage } from './validation';

describe('MFA do painel', () => {
  it('pede o código de quem já cadastrou o autenticador', () => {
    expect(mfaGate({ current: 'aal1', next: 'aal2', required: false })).toBe('challenge');
    expect(mfaGate({ current: 'aal1', next: 'aal2', required: true })).toBe('challenge');
  });
  it('pede o cadastro quando a administração exige e a pessoa não tem', () => {
    expect(mfaGate({ current: 'aal1', next: 'aal1', required: true })).toBe('enroll');
  });
  it('libera quem já confirmou o código ou quando não é exigido', () => {
    expect(mfaGate({ current: 'aal2', next: 'aal2', required: true })).toBe('ok');
    expect(mfaGate({ current: 'aal1', next: 'aal1', required: false })).toBe('ok');
    expect(mfaGate({ current: null, next: null, required: false })).toBe('ok');
  });
  it('aceita só códigos de 6 dígitos', () => {
    expect(cleanTotpCode(' 123 456 ')).toBe('123456');
    expect(cleanTotpCode('12345')).toBeNull();
    expect(cleanTotpCode('abcdef')).toBeNull();
  });
  it('explica o erro ao ligar a exigência sem ter confirmado o código', () => {
    expect(dbMessage({ code: '42501', message: 'mfa_necessaria: cadastre e confirme seu autenticador antes de ligar' })).toMatch(
      /Minha segurança/,
    );
  });
});
