import {
  applyConceptual,
  ConceptualEditError,
  detachData,
} from './conceptual-operations.js';
import { DataItem, DataModel } from './data-model.js';
import { validateDataModel } from './validate-data-model.js';

// Retouches du modèle de données, sans le réécrire en entier : l'interface et l'IA
// passent par les mêmes opérations. Tout le lot s'applique, ou rien.

// null retire une propriété facultative.
type DataChanges = {
  [Key in keyof Omit<DataItem, 'id'>]?: DataItem[Key] | null;
};

export type DataModelOperation =
  | { op: 'add_data'; data: Omit<DataItem, 'id'> & { id?: string } }
  | { op: 'update_data'; id: string; changes: DataChanges }
  | { op: 'remove_data'; id: string };

export class DataModelEditError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function freshId(model: DataModel): string {
  const taken = new Set(model.data.map((item) => item.id));
  let number = 1;
  while (taken.has(`data-${number}`)) {
    number += 1;
  }
  return `data-${number}`;
}

function indexOf(model: DataModel, id: unknown): number {
  const index = model.data.findIndex((item) => item.id === id);
  if (index < 0) {
    throw new DataModelEditError(
      `Il n’y a pas de donnée « ${String(id)} » dans le dictionnaire.`,
    );
  }
  return index;
}

function updated(item: DataItem, changes: unknown): DataItem {
  if (!isRecord(changes) || 'id' in changes) {
    throw new DataModelEditError(
      '« changes » doit lister les propriétés à changer, sans l’identifiant.',
    );
  }
  const result: Record<string, unknown> = { ...item };
  for (const [name, value] of Object.entries(trimmed(changes))) {
    if (value === null) {
      delete result[name];
    } else {
      result[name] = value;
    }
  }
  return result as unknown as DataItem;
}

// Un nom s'enregistre sans ses espaces de bord.
function trimmed(fields: Record<string, unknown>): Record<string, unknown> {
  const name = fields['name'];
  return typeof name === 'string' ? { ...fields, name: name.trim() } : fields;
}

// La forme des opérations est vérifiée ici ; les valeurs le sont par la liste blanche du
// modèle, sur le résultat.
function apply(model: DataModel, operation: unknown): void {
  if (!isRecord(operation)) {
    throw new DataModelEditError('L’opération est mal formée.');
  }
  switch (operation['op']) {
    case 'add_data': {
      const data = operation['data'];
      if (!isRecord(data)) {
        throw new DataModelEditError(
          '« data » doit décrire la donnée à ajouter.',
        );
      }
      model.data.push({
        ...trimmed(data),
        id: data['id'] ?? freshId(model),
      } as DataItem);
      break;
    }
    case 'update_data': {
      const index = indexOf(model, operation['id']);
      model.data[index] = updated(model.data[index], operation['changes']);
      break;
    }
    case 'remove_data': {
      const [removed] = model.data.splice(indexOf(model, operation['id']), 1);
      detachData(model, removed.id);
      break;
    }
    // La disposition du diagramme du MLD se remplace d'un bloc.
    case 'set_logical_layout': {
      const layout = operation['layout'];
      if (!isRecord(layout)) {
        throw new DataModelEditError(
          '« layout » doit décrire la disposition du MLD.',
        );
      }
      model.logical = layout as unknown as DataModel['logical'];
      break;
    }
    default:
      if (!applyConceptual(model, operation)) {
        throw new DataModelEditError(
          `Opération inconnue : « ${String(operation['op'])} ».`,
        );
      }
  }
}

// Applique les opérations dans l'ordre et rend le modèle obtenu, s'il est accepté.
export function editDataModel(
  model: DataModel,
  operations: unknown[],
): DataModel {
  const edited: DataModel = {
    ...model,
    data: [...model.data],
    entities: [...model.entities],
    associations: [...model.associations],
    links: [...model.links],
    views: [...model.views],
  };
  for (const [index, operation] of operations.entries()) {
    try {
      apply(edited, operation);
    } catch (error) {
      if (
        error instanceof DataModelEditError ||
        error instanceof ConceptualEditError
      ) {
        throw new DataModelEditError(
          `Opération ${index + 1} : ${error.message}`,
        );
      }
      throw error;
    }
  }
  const errors = validateDataModel(edited);
  if (errors.length > 0) {
    throw new DataModelEditError(errors.join(' '));
  }
  return edited;
}
