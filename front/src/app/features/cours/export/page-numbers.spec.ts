import { pageAt } from './page-numbers';

describe('pageAt', () => {
  it('donne la page d’après la distance au bord gauche', () => {
    expect(pageAt(0, 703)).toBe(1);
    expect(pageAt(702, 703)).toBe(2);
    expect(pageAt(1406, 703)).toBe(3);
  });

  it('ne se laisse pas tromper par un arrondi', () => {
    expect(pageAt(702.6, 703)).toBe(2);
  });
});
