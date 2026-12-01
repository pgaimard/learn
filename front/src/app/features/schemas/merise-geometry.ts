import { DiagramAttribute, TextSize } from './diagram';

// Mesures d'une association du mode Merise : elle suit la longueur de son nom. Les mêmes
// règles servent à la mise en page de l'API (layout-diagram) : les deux se suivent.

// Hauteur du bandeau du nom d'une entité ou d'une association, puis de chaque attribut.
export const MERISE_TITLE_HEIGHT = 30;
export const MERISE_ATTRIBUTE_HEIGHT = 20;
const ATTRIBUTES_PADDING = 16;
const NAME_ONLY_PADDING = 10;
const TEXT_PADDING = 32;
const GRID = 10;
const FONT_SIZES: Record<TextSize, number> = { small: 11, medium: 13, large: 16 };
// Largeur moyenne d'un caractère, en proportion du corps : nom en gras, attribut en maigre.
const NAME_CHARACTER_WIDTH = 0.62;
const ATTRIBUTE_CHARACTER_WIDTH = 0.58;
const MINIMUM_WIDTH = 80;
const MAXIMUM_WIDTH = 200;
const NAME_LINE_HEIGHT = 18;

function snapUp(value: number): number {
  return Math.ceil(value / GRID) * GRID;
}

// Coupe un nom trop long pour une ligne en deux lignes, à l'espace le plus proche du
// milieu. Un nom sans espace reste entier.
export function wrapAssociationName(name: string, textSize: TextSize = 'medium'): string[] {
  const room = MAXIMUM_WIDTH - TEXT_PADDING;
  if (name.length * FONT_SIZES[textSize] * NAME_CHARACTER_WIDTH <= room) {
    return [name];
  }
  const middle = name.length / 2;
  const spaces = [...name.matchAll(/ /g)].map((match) => match.index);
  if (spaces.length === 0) {
    return [name];
  }
  const cut = spaces.reduce((best, index) =>
    Math.abs(index - middle) < Math.abs(best - middle) ? index : best,
  );
  return [name.slice(0, cut), name.slice(cut + 1)];
}

// Hauteur du bandeau du nom : une ligne, ou deux pour un nom d'association coupé.
export function associationTitleHeight(name: string, textSize: TextSize = 'medium'): number {
  const lines = wrapAssociationName(name, textSize).length;
  return MERISE_TITLE_HEIGHT + (lines - 1) * NAME_LINE_HEIGHT;
}

const MINIMUM_ENTITY_WIDTH = 140;

// Taille qui montre le nom d'une entité et ses attributs ; vide, elle garde une ligne.
export function entitySize(
  name: string,
  attributes: DiagramAttribute[] = [],
  textSize: TextSize = 'medium',
): { width: number; height: number } {
  const font = FONT_SIZES[textSize];
  const longest = Math.max(name.length, ...attributes.map((attribute) => attribute.name.length));
  const rows = Math.max(attributes.length, 1);
  return {
    width: snapUp(
      Math.max(longest * font * ATTRIBUTE_CHARACTER_WIDTH + TEXT_PADDING, MINIMUM_ENTITY_WIDTH),
    ),
    height: snapUp(MERISE_TITLE_HEIGHT + rows * MERISE_ATTRIBUTE_HEIGHT + ATTRIBUTES_PADDING),
  };
}

// Taille qui montre le nom d'une association et ses attributs.
export function associationSize(
  name: string,
  attributes: DiagramAttribute[] = [],
  textSize: TextSize = 'medium',
): { width: number; height: number } {
  const font = FONT_SIZES[textSize];
  const longest = Math.max(...wrapAssociationName(name, textSize).map((line) => line.length));
  const nameWidth = Math.min(longest * font * NAME_CHARACTER_WIDTH + TEXT_PADDING, MAXIMUM_WIDTH);
  const attributesWidth =
    attributes.length === 0
      ? 0
      : Math.max(...attributes.map((attribute) => attribute.name.length)) *
          font *
          ATTRIBUTE_CHARACTER_WIDTH +
        TEXT_PADDING;
  const body =
    attributes.length === 0
      ? NAME_ONLY_PADDING
      : attributes.length * MERISE_ATTRIBUTE_HEIGHT + ATTRIBUTES_PADDING;
  return {
    width: snapUp(Math.max(nameWidth, attributesWidth, MINIMUM_WIDTH)),
    height: snapUp(associationTitleHeight(name, textSize) + body),
  };
}
