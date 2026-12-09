import {
  base64ToBytes,
  communityErrorMessage,
  countLinks,
  fitWithin,
  initialsOf,
  kindFromDb,
  kindToDb,
  photoUploadErrorMessage,
  validatePostText,
} from './community';

describe('comunidade: regras do app', () => {
  it('converte o tipo de publicação para o banco e de volta', () => {
    expect(kindToDb('minha-receita')).toBe('minha_receita');
    expect(kindFromDb('minha_receita')).toBe('minha-receita');
    expect(kindFromDb('dica')).toBe('dica');
    expect(kindFromDb('desconhecido')).toBe('relato');
  });

  it('valida o texto antes de enviar', () => {
    expect(validatePostText('  oi ')).toMatch(/pelo menos 3/);
    expect(validatePostText('Lancheira de hoje')).toBeNull();
    expect(validatePostText('a'.repeat(2001))).toMatch(/no máximo 2000/);
    expect(validatePostText('http://a.com www.b.com https://c.com')).toMatch(/2 links/);
    expect(validatePostText('x', 1, 1000)).toBeNull();
    expect(validatePostText('   ', 1, 1000)).toBe('Escreva alguma coisa.');
  });

  it('conta links', () => {
    expect(countLinks('veja www.site.com e HTTPS://outro.com')).toBe(2);
    expect(countLinks('sem links')).toBe(0);
  });

  it('traduz os erros do servidor sem mostrar detalhes técnicos', () => {
    expect(communityErrorMessage('requer_clube', 'x')).toMatch(/Clube/);
    expect(communityErrorMessage('limite_excedido', 'x')).toMatch(/limite/);
    expect(communityErrorMessage('conta_suspensa', 'x')).toMatch(/pausada/);
    expect(communityErrorMessage('dados_invalidos: no máximo 3 fotos', 'x')).toBe('No máximo 3 fotos.');
    expect(communityErrorMessage('dados_invalidos: alvo', 'Falhou')).toBe('Falhou');
    expect(communityErrorMessage('relation "x" does not exist', 'Falhou')).toBe('Falhou');
    expect(communityErrorMessage(null, 'Falhou')).toBe('Falhou');
  });

  it('traduz os erros do envio de fotos (cenário 8)', () => {
    expect(photoUploadErrorMessage('too_large')).toMatch(/5 MB/);
    expect(photoUploadErrorMessage('unsupported_type')).toMatch(/JPG ou PNG/);
    expect(photoUploadErrorMessage('corrupt')).toMatch(/ler esta foto/);
    expect(photoUploadErrorMessage('qualquer')).toMatch(/Não foi possível/);
  });

  it('calcula iniciais', () => {
    expect(initialsOf('Ana Maria Dias')).toBe('AD');
    expect(initialsOf('bia')).toBe('B');
    expect(initialsOf('  ')).toBe('?');
  });

  it('reduz a foto mantendo a proporção e sem aumentar', () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it('decodifica base64', () => {
    expect(Array.from(base64ToBytes('/9j/'))).toEqual([0xff, 0xd8, 0xff]);
  });
});
