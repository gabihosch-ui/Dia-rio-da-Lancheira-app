import { parseTips } from './recipes';

describe('dicas da receita', () => {
  it('separa uma dica por linha', () => {
    expect(parseTips('Use forminhas de silicone.\nSirva frio.')).toEqual(['Use forminhas de silicone.', 'Sirva frio.']);
  });
  it('ignora linhas vazias, espaços e quebras do Windows', () => {
    expect(parseTips('  Primeira  \r\n\r\n   \nSegunda')).toEqual(['Primeira', 'Segunda']);
  });
  it('retira marcadores digitados no início', () => {
    expect(parseTips('• Uma\n- Duas\n* Três')).toEqual(['Uma', 'Duas', 'Três']);
  });
  it('sem texto, sem dicas', () => {
    expect(parseTips('')).toEqual([]);
    expect(parseTips(null)).toEqual([]);
    expect(parseTips(undefined)).toEqual([]);
  });
});
