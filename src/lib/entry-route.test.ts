import { entryRoute } from './entry-route';

describe('entryRoute', () => {
  it('sem login, vai para a entrada', () => {
    expect(entryRoute({ signedIn: false, accountPending: false, mustAcceptTerms: false })).toBe('/entrar');
  });
  it('conta que ainda não aceitou os Termos nunca é mandada para a Início', () => {
    expect(entryRoute({ signedIn: true, accountPending: false, mustAcceptTerms: true })).toBe('/aceitar-termos');
  });
  it('com tudo certo, vai para a Início', () => {
    expect(entryRoute({ signedIn: true, accountPending: false, mustAcceptTerms: false })).toBe('/');
  });
  it('espera enquanto a conta não foi carregada', () => {
    expect(entryRoute({ signedIn: true, accountPending: true, mustAcceptTerms: false })).toBeNull();
  });
});
