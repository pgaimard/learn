import { ClassKind, ClassMember, TextSize, Visibility } from './diagram';

// Mesures et textes d'une classe du diagramme de classes : sous son nom, le compartiment
// de ses attributs puis celui de ses opérations.

export const CLASS_TITLE_HEIGHT = 30;
// Ligne ajoutée au bandeau par le stéréotype d'une interface ou d'une énumération.
const STEREOTYPE_HEIGHT = 18;
export const CLASS_MEMBER_HEIGHT = 20;
// Marge au-dessus et au-dessous des membres d'un compartiment.
export const CLASS_COMPARTMENT_PADDING = 6;
const TEXT_PADDING = 32;
const GRID = 10;
const MINIMUM_WIDTH = 140;
const FONT_SIZES: Record<TextSize, number> = { small: 11, medium: 13, large: 16 };
// Largeur d'un caractère, en proportion du corps : une signature est faite pour beaucoup
// d'espaces et de ponctuation, bien plus étroits qu'une capitale.
const NARROW_WIDTH = 0.27;
const CAPITAL_WIDTH = 0.64;
const LETTER_WIDTH = 0.54;
// Le nom de la classe et son stéréotype s'écrivent en gras.
const BOLD_RATIO = 1.2;

function characterWidth(character: string): number {
  if (/[\s.,:;()'|ilj]/.test(character)) {
    return NARROW_WIDTH;
  }
  return /\p{Lu}/u.test(character) ? CAPITAL_WIDTH : LETTER_WIDTH;
}

// Largeur estimée d'un texte, en corps : l'unité est la taille de la police.
function textWidth(text: string, bold = false): number {
  const width = [...text].reduce((sum, character) => sum + characterWidth(character), 0);
  return bold ? width * BOLD_RATIO : width;
}

const SYMBOLS: Record<Visibility, string> = {
  public: '+',
  private: '-',
  protected: '#',
  package: '~',
};

export const VISIBILITIES = (Object.keys(SYMBOLS) as Visibility[]).map((visibility) => ({
  visibility,
  symbol: SYMBOLS[visibility],
}));

const STEREOTYPES: Partial<Record<ClassKind, string>> = {
  interface: '«interface»',
  enumeration: '«enumeration»',
};

// Stéréotype écrit au-dessus du nom ; vide pour une classe, abstraite ou non.
export function classStereotype(kind: ClassKind | undefined): string {
  return (kind && STEREOTYPES[kind]) ?? '';
}

export function classTitleHeight(kind: ClassKind | undefined): number {
  return CLASS_TITLE_HEIGHT + (classStereotype(kind) === '' ? 0 : STEREOTYPE_HEIGHT);
}

function typed(name: string, type: string | undefined): string {
  return type ? `${name} : ${type}` : name;
}

// Un membre tel que la notation l'écrit : « - nom : Type », « + payer(montant : float) :
// boolean ». La valeur d'une énumération n'est que son nom.
export function memberText(member: ClassMember, kind?: ClassKind): string {
  if (member.kind === 'attribute' && kind === 'enumeration') {
    return member.name;
  }
  const parameters = (member.parameters ?? [])
    .map((parameter) => typed(parameter.name, parameter.type))
    .join(', ');
  const name = member.kind === 'operation' ? `${member.name}(${parameters})` : member.name;
  const symbol = member.visibility ? `${SYMBOLS[member.visibility]} ` : '';
  return symbol + typed(name, member.type);
}

export interface ClassCompartments {
  attributes: ClassMember[];
  // null : le compartiment n'est pas dessiné (énumération sans opération).
  operations: ClassMember[] | null;
}

export function classCompartments(
  members: ClassMember[] = [],
  kind?: ClassKind,
): ClassCompartments {
  const operations = members.filter((member) => member.kind === 'operation');
  return {
    attributes: members.filter((member) => member.kind === 'attribute'),
    operations: kind === 'enumeration' && operations.length === 0 ? null : operations,
  };
}

export function compartmentHeight(rows: number): number {
  return rows * CLASS_MEMBER_HEIGHT + 2 * CLASS_COMPARTMENT_PADDING;
}

function snapUp(value: number): number {
  return Math.ceil(value / GRID) * GRID;
}

// Taille qui montre le nom de la classe et tous ses membres.
export function classSize(
  name: string,
  members: ClassMember[] = [],
  kind?: ClassKind,
  textSize: TextSize = 'medium',
): { width: number; height: number } {
  const { attributes, operations } = classCompartments(members, kind);
  const widest = Math.max(
    textWidth(name, true),
    textWidth(classStereotype(kind), true),
    ...members.map((member) => textWidth(memberText(member, kind))),
  );
  const body =
    compartmentHeight(attributes.length) +
    (operations === null ? 0 : compartmentHeight(operations.length));
  return {
    width: snapUp(Math.max(widest * FONT_SIZES[textSize] + TEXT_PADDING, MINIMUM_WIDTH)),
    height: snapUp(classTitleHeight(kind) + body),
  };
}
