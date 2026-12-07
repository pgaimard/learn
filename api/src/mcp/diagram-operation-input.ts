import { BadRequestException } from '@nestjs/common';
import { DiagramOperation } from '../diagrams/diagram-operations.js';

// Opération de edit_diagram telle que l'outil la reçoit : un objet à plat, dont les champs
// utiles dépendent de « op ». Les valeurs elles-mêmes sont vérifiées ensuite par la liste
// blanche des schémas.
export interface DiagramOperationInput {
  op: DiagramOperation['op'];
  id?: string;
  shape?: string;
  text?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  parent?: string | null;
  attributes?: { id: string; name: string; identifier?: boolean }[];
  classKind?: string | null;
  members?: object[];
  source?: string;
  target?: string;
  routing?: string;
  startArrow?: string;
  endArrow?: string;
  dashed?: boolean;
  label?: string;
  cardinality?: string;
  role?: string;
  relative?: boolean;
  relation?: string | null;
  sourceMultiplicity?: string | null;
  targetMultiplicity?: string | null;
  sourceRole?: string | null;
  targetRole?: string | null;
  navigability?: string | null;
  color?: string;
  strokeWidth?: number;
  textSize?: string;
}

const STYLE_FIELDS = ['color', 'strokeWidth', 'textSize'] as const;
const NODE_FIELDS = [
  'shape',
  'text',
  'x',
  'y',
  'width',
  'height',
  'parent',
  'attributes',
  'classKind',
  'members',
  ...STYLE_FIELDS,
] as const;
const EDGE_FIELDS = [
  'source',
  'target',
  'routing',
  'startArrow',
  'endArrow',
  'dashed',
  'label',
  'cardinality',
  'role',
  'relative',
  'relation',
  'sourceMultiplicity',
  'targetMultiplicity',
  'sourceRole',
  'targetRole',
  'navigability',
  ...STYLE_FIELDS,
] as const;

// Champs donnés parmi ceux qui valent pour ce genre d'élément ; les autres sont refusés,
// pour qu'une faute (« label » sur une forme) ne passe pas inaperçue.
function fieldsOf(
  input: DiagramOperationInput,
  allowed: readonly string[],
  number: number,
): Record<string, unknown> {
  const given = Object.entries(input).filter(
    ([name, value]) => name !== 'op' && name !== 'id' && value !== undefined,
  );
  const refused = given.find(([name]) => !allowed.includes(name));
  if (refused) {
    throw new BadRequestException(
      `Opération ${number} : « ${refused[0]} » ne vaut pas pour « ${input.op} ».`,
    );
  }
  return Object.fromEntries(given);
}

function idOf(input: DiagramOperationInput, number: number): string {
  if (input.id === undefined) {
    throw new BadRequestException(
      `Opération ${number} : « ${input.op} » demande « id », l’identifiant de l’élément visé.`,
    );
  }
  return input.id;
}

// Traduit une opération reçue en opération sur le schéma. Le contenu des champs n'est pas
// jugé ici : un schéma mal formé est refusé à l'application des opérations.
export function diagramOperationOf(
  input: DiagramOperationInput,
  number: number,
): DiagramOperation {
  const id = input.id === undefined ? {} : { id: input.id };
  switch (input.op) {
    case 'add_node':
      return {
        op: input.op,
        node: { ...fieldsOf(input, NODE_FIELDS, number), ...id },
      } as DiagramOperation;
    case 'add_edge':
      return {
        op: input.op,
        edge: { ...fieldsOf(input, EDGE_FIELDS, number), ...id },
      } as DiagramOperation;
    case 'update_node':
      return {
        op: input.op,
        id: idOf(input, number),
        changes: fieldsOf(input, NODE_FIELDS, number),
      };
    case 'update_edge':
      return {
        op: input.op,
        id: idOf(input, number),
        changes: fieldsOf(input, EDGE_FIELDS, number),
      };
    default:
      fieldsOf(input, [], number);
      return { op: input.op, id: idOf(input, number) };
  }
}
