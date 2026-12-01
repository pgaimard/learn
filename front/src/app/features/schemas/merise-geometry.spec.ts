import { associationSize, wrapAssociationName } from './merise-geometry';

describe('associationSize', () => {
  it('suit la longueur du nom, sans descendre sous la largeur minimale', () => {
    expect(associationSize('a')).toEqual({ width: 80, height: 40 });
    expect(associationSize('est composée de')).toEqual({ width: 160, height: 40 });
  });

  it('s’arrête à la largeur maximale et passe le nom sur deux lignes', () => {
    expect(wrapAssociationName('est rattachée administrativement à')).toEqual([
      'est rattachée',
      'administrativement à',
    ]);
    expect(associationSize('est rattachée administrativement à')).toEqual({
      width: 200,
      height: 60,
    });
  });

  it('laisse entier un nom sans espace', () => {
    expect(wrapAssociationName('a'.repeat(40))).toEqual(['a'.repeat(40)]);
  });

  it('fait la place des attributs', () => {
    expect(associationSize('porte', [{ id: 'q', name: 'quantité commandée' }])).toEqual({
      width: 170,
      height: 70,
    });
  });
});
