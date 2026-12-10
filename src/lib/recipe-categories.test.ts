import type { RecipeCategory } from '@/domain/models';

import { pickVisibleCategories } from './recipe-categories';

const cat = (name: string, sortOrder: number): RecipeCategory => ({ id: name, name, emoji: '', sortOrder });

describe('pickVisibleCategories', () => {
  it('mostra só Pães, Bolinhos, Salgados, Doces e Sem glúten, nessa ordem', () => {
    const all = [
      cat('Lancheiras', 1),
      cat('Sem Glúten', 7),
      cat('Congelamento', 6),
      cat('Doces', 5),
      cat('Pães', 2),
      cat('Salgados', 4),
      cat('Bolinhos', 3),
    ];
    expect(pickVisibleCategories(all).map((c) => c.name)).toEqual(['Pães', 'Bolinhos', 'Salgados', 'Doces', 'Sem Glúten']);
  });

  it('ignora diferenças de acento e maiúsculas e não quebra se faltar alguma', () => {
    expect(pickVisibleCategories([cat(' paes ', 1), cat('Outra', 2)]).map((c) => c.id)).toEqual([' paes ']);
  });
});
