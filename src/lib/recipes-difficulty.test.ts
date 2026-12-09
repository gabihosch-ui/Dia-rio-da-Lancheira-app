import { difficultyLabel, isDifficulty } from './recipes';

describe('dificuldade da receita', () => {
  it('mostra o rótulo em português', () => {
    expect(difficultyLabel('facil')).toBe('Fácil');
    expect(difficultyLabel('media')).toBe('Média');
    expect(difficultyLabel('dificil')).toBe('Difícil');
    expect(difficultyLabel(undefined)).toBe('—');
  });
  it('reconhece só valores válidos', () => {
    expect(isDifficulty('media')).toBe(true);
    expect(isDifficulty('facilimo')).toBe(false);
    expect(isDifficulty(null)).toBe(false);
  });
});
