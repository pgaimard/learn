// Largeur estimée d'un texte du dessin, sans le mesurer : l'API fait le même calcul
// (class-size, côté API) pour donner leur taille aux formes posées par le connecteur.

// Largeur d'un caractère, en proportion du corps : une signature est faite pour beaucoup
// d'espaces et de ponctuation, bien plus étroits qu'une capitale.
const NARROW_WIDTH = 0.27;
const CAPITAL_WIDTH = 0.64;
const LETTER_WIDTH = 0.54;
// Un nom écrit en gras est plus large.
const BOLD_RATIO = 1.2;

function characterWidth(character: string): number {
  if (/[\s.,:;()'|ilj]/.test(character)) {
    return NARROW_WIDTH;
  }
  return /\p{Lu}/u.test(character) ? CAPITAL_WIDTH : LETTER_WIDTH;
}

// Largeur estimée d'un texte, en corps : l'unité est la taille de la police.
export function textWidth(text: string, bold = false): number {
  const width = [...text].reduce((sum, character) => sum + characterWidth(character), 0);
  return bold ? width * BOLD_RATIO : width;
}
