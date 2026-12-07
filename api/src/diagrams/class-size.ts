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
const CHARACTER_WIDTH = 0.6;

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
  const longest = Math.max(
    (node.text ?? '').length,
    stereotype.length,
    ...members.map((member) => memberText(member, node.classKind).length),
  );
  const title = TITLE_HEIGHT + (stereotype === '' ? 0 : STEREOTYPE_HEIGHT);
  return {
    width: snapUp(
      Math.max(
        longest * FONT_SIZES[node.textSize ?? 'medium'] * CHARACTER_WIDTH +
          TEXT_PADDING,
        MINIMUM_WIDTH,
      ),
    ),
    height: snapUp(title + compartments),
  };
}
