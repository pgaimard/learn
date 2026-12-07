import { ClassMember, DiagramNodeDraft } from './diagram.js';

// Taille d'une classe d'un diagramme de classes : un bandeau pour son nom, puis le
// compartiment de ses attributs et celui de ses opérations. Ces mesures sont celles du
// dessin dans l'éditeur (class-geometry, côté front) : les deux se suivent.
const TITLE_HEIGHT = 30;
// Ligne ajoutée au bandeau par le stéréotype d'une interface ou d'une énumération.
const STEREOTYPE_HEIGHT = 18;
const MEMBER_HEIGHT = 20;
const COMPARTMENT_PADDING = 6;
const TEXT_PADDING = 32;
const GRID = 10;
const MINIMUM_WIDTH = 140;
const FONT_SIZES = { small: 11, medium: 13, large: 16 };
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
  const width = [...text].reduce(
    (sum, character) => sum + characterWidth(character),
    0,
  );
  return bold ? width * BOLD_RATIO : width;
}

const SYMBOLS = { public: '+', private: '-', protected: '#', package: '~' };
const STEREOTYPES: Partial<Record<string, string>> = {
  interface: '«interface»',
  enumeration: '«enumeration»',
};

function typed(name: string, type: string | undefined): string {
  return type ? `${name} : ${type}` : name;
}

// Un membre tel que la notation l'écrit : « - nom : Type », « + payer(montant : float) :
// boolean ». La valeur d'une énumération n'est que son nom.
function memberText(member: ClassMember, kind: string | undefined): string {
  if (member.kind === 'attribute' && kind === 'enumeration') {
    return member.name;
  }
  const parameters = (member.parameters ?? [])
    .map((parameter) => typed(parameter.name, parameter.type))
    .join(', ');
  const name =
    member.kind === 'operation' ? `${member.name}(${parameters})` : member.name;
  const symbol = member.visibility ? `${SYMBOLS[member.visibility]} ` : '';
  return symbol + typed(name, member.type);
}

function compartmentHeight(rows: number): number {
  return rows * MEMBER_HEIGHT + 2 * COMPARTMENT_PADDING;
}

function snapUp(value: number): number {
  return Math.ceil(value / GRID) * GRID;
}

// Taille qui montre le nom de la classe et tous ses membres.
export function classSize(node: DiagramNodeDraft): {
  width: number;
  height: number;
} {
  const members = node.members ?? [];
  const stereotype = (node.classKind && STEREOTYPES[node.classKind]) ?? '';
  const operations = members.filter((member) => member.kind === 'operation');
  // Une énumération sans opération n'a que le compartiment de ses valeurs.
  const compartments =
    node.classKind === 'enumeration' && operations.length === 0
      ? compartmentHeight(members.length)
      : compartmentHeight(members.length - operations.length) +
        compartmentHeight(operations.length);
  const widest = Math.max(
    textWidth(node.text ?? '', true),
    textWidth(stereotype, true),
    ...members.map((member) => textWidth(memberText(member, node.classKind))),
  );
  const title = TITLE_HEIGHT + (stereotype === '' ? 0 : STEREOTYPE_HEIGHT);
  return {
    width: snapUp(
      Math.max(
        widest * FONT_SIZES[node.textSize ?? 'medium'] + TEXT_PADDING,
        MINIMUM_WIDTH,
      ),
    ),
    height: snapUp(title + compartments),
  };
}
