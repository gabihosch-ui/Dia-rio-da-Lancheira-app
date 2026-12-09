import { pickApiKey } from './purchases';

jest.mock('react-native-purchases', () => ({ __esModule: true, default: {} }));

describe('chave da RevenueCat', () => {
  const keys = { ios: 'appl_x', android: 'goog_x', test: 'test_x' };
  it('usa a chave da loja do aparelho', () => {
    expect(pickApiKey('ios', { ios: 'appl_x', android: 'goog_x' }, false)).toBe('appl_x');
    expect(pickApiKey('android', { ios: 'appl_x', android: 'goog_x' }, false)).toBe('goog_x');
  });
  it('loja de testes só em desenvolvimento', () => {
    expect(pickApiKey('ios', keys, true)).toBe('test_x');
    expect(pickApiKey('ios', keys, false)).toBe('appl_x');
  });
  it('sem chave = não configurado', () => {
    expect(pickApiKey('android', {}, false)).toBeNull();
    expect(pickApiKey('web', keys, false)).toBeNull();
  });
});
