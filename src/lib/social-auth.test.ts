import {
  accountProviders,
  enabledProvidersFromSettings,
  fullNameFromMetadata,
  isPlaceholderPublicName,
  parseAuthRedirect,
  publicNameFromFullName,
} from './social-auth';

describe('enabledProvidersFromSettings', () => {
  it('liga só os provedores marcados como true', () => {
    expect(enabledProvidersFromSettings({ external: { google: true, apple: false, email: true } })).toEqual({
      google: true,
      apple: false,
    });
  });
  it('desliga tudo quando a resposta é inesperada', () => {
    expect(enabledProvidersFromSettings(null)).toEqual({ google: false, apple: false });
    expect(enabledProvidersFromSettings({ external: { google: 'true' } })).toEqual({ google: false, apple: false });
  });
});

describe('parseAuthRedirect', () => {
  it('lê os tokens do fragmento', () => {
    expect(parseAuthRedirect('diariodalancheira://auth-retorno#access_token=a&refresh_token=r&type=bearer')).toEqual({
      kind: 'tokens',
      access_token: 'a',
      refresh_token: 'r',
    });
  });
  it('lê erros no fragmento ou na query', () => {
    expect(parseAuthRedirect('x://y#error=access_denied&error_description=Cancelado')).toEqual({
      kind: 'error',
      message: 'Cancelado',
    });
    expect(parseAuthRedirect('x://y?error=server_error')).toEqual({ kind: 'error', message: 'server_error' });
  });
  it('ignora endereços sem tokens nem erro', () => {
    expect(parseAuthRedirect('x://y#access_token=a')).toBeNull();
    expect(parseAuthRedirect(null)).toBeNull();
  });
});

describe('nomes vindos do provedor', () => {
  it('usa full_name ou name, aparados', () => {
    expect(fullNameFromMetadata({ full_name: '  Ana   Souza ' })).toBe('Ana Souza');
    expect(fullNameFromMetadata({ name: 'Bia' })).toBe('Bia');
    expect(fullNameFromMetadata({})).toBe('');
    expect(fullNameFromMetadata(undefined)).toBe('');
  });
  it('sugere o primeiro nome como nome público', () => {
    expect(publicNameFromFullName('Ana Souza')).toBe('Ana');
    expect(publicNameFromFullName('A Souza')).toBe('A Souza');
    expect(publicNameFromFullName('A')).toBeNull();
    expect(publicNameFromFullName('x'.repeat(60))).toHaveLength(40);
  });
  it('reconhece o nome público provisório criado pelo banco', () => {
    expect(isPlaceholderPublicName('Membro 3fa8')).toBe(true);
    expect(isPlaceholderPublicName('Membro Ana')).toBe(false);
  });
});

describe('accountProviders', () => {
  it('lê a lista de provedores da conta', () => {
    expect(accountProviders({ provider: 'email', providers: ['email', 'google'] })).toEqual(['email', 'google']);
    expect(accountProviders({ provider: 'apple' })).toEqual(['apple']);
    expect(accountProviders(undefined)).toEqual([]);
  });
});
