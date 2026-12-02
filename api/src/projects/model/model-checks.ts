import { DataModel } from './data-model.js';

// Vérifications du modèle de données : ce qui est permis par le format mais ne tient pas
// comme MCD. Elles sont recalculées à chaque lecture, jamais enregistrées.

export type AlertSeverity = 'error' | 'warning';

// Élément que l'alerte désigne, pour y mener d'un clic.
export interface AlertTarget {
  kind: 'entity' | 'association' | 'link' | 'data';
  id: string;
}

export interface ModelAlert {
  code:
    | 'entity-without-identifier'
    | 'link-without-cardinality'
    | 'association-with-one-link'
    | 'duplicate-name'
    | 'unused-data'
    | 'unqualified-data'
    | 'stored-computed-data';
  severity: AlertSeverity;
  message: string;
  target: AlertTarget;
}

function alert(
  code: ModelAlert['code'],
  severity: AlertSeverity,
  target: AlertTarget,
  message: string,
): ModelAlert {
  return { code, severity, message, target };
}

function entityAlerts(model: DataModel): ModelAlert[] {
  return model.entities
    .filter((entity) => !entity.attributes.some((a) => a.identifier === true))
    .map((entity) =>
      alert(
        'entity-without-identifier',
        'error',
        { kind: 'entity', id: entity.id },
        `L’entité « ${entity.name} » n’a pas d’identifiant.`,
      ),
    );
}

function linkAlerts(model: DataModel): ModelAlert[] {
  const names = new Map(
    [...model.entities, ...model.associations].map((e) => [e.id, e.name]),
  );
  const missing = model.links
    .filter((link) => link.cardinality === undefined)
    .map((link) =>
      alert(
        'link-without-cardinality',
        'error',
        { kind: 'link', id: link.id },
        `Le lien entre « ${names.get(link.entity)} » et « ${names.get(link.association)} » n’a pas de cardinalité.`,
      ),
    );
  // Une association relie au moins deux pattes ; réflexive, ses deux pattes vont à la
  // même entité.
  const lonely = model.associations
    .filter(
      (association) =>
        model.links.filter((link) => link.association === association.id)
          .length < 2,
    )
    .map((association) =>
      alert(
        'association-with-one-link',
        'error',
        { kind: 'association', id: association.id },
        `L’association « ${association.name} » doit relier au moins deux entités, ou deux fois la même si elle est réflexive.`,
      ),
    );
  return [...missing, ...lonely];
}

// Deux entités ou associations ne portent pas le même nom, sans tenir compte de la casse.
function nameAlerts(model: DataModel): ModelAlert[] {
  const elements = [
    ...model.entities.map((e) => ({ ...e, kind: 'entity' as const })),
    ...model.associations.map((a) => ({ ...a, kind: 'association' as const })),
  ];
  const counts = new Map<string, number>();
  for (const element of elements) {
    const key = element.name.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return elements
    .filter((element) => (counts.get(element.name.toLowerCase()) ?? 0) > 1)
    .map((element) =>
      alert(
        'duplicate-name',
        'error',
        { kind: element.kind, id: element.id },
        `Plusieurs entités ou associations portent le nom « ${element.name} ».`,
      ),
    );
}

function dataAlerts(model: DataModel): ModelAlert[] {
  const carried = new Set([
    ...model.entities.flatMap((entity) => entity.attributes.map((a) => a.data)),
    ...model.associations.flatMap((association) => association.attributes),
  ]);
  const alerts: ModelAlert[] = [];
  for (const item of model.data) {
    const target: AlertTarget = { kind: 'data', id: item.id };
    if (!carried.has(item.id)) {
      alerts.push(
        alert(
          'unused-data',
          'warning',
          target,
          `La donnée « ${item.name} » n’est portée par aucune entité ni association.`,
        ),
      );
    }
    if (item.type === undefined) {
      alerts.push(
        alert(
          'unqualified-data',
          'warning',
          target,
          `La donnée « ${item.name} » reste à qualifier.`,
        ),
      );
    }
    if (item.computed === true && carried.has(item.id)) {
      alerts.push(
        alert(
          'stored-computed-data',
          'warning',
          target,
          `La donnée « ${item.name} » est calculée : la stocker fait double emploi avec sa règle de calcul.`,
        ),
      );
    }
  }
  return alerts;
}

// Alertes du modèle, les erreurs d'abord.
export function checkModel(model: DataModel): ModelAlert[] {
  const alerts = [
    ...entityAlerts(model),
    ...linkAlerts(model),
    ...nameAlerts(model),
    ...dataAlerts(model),
  ];
  return [
    ...alerts.filter((entry) => entry.severity === 'error'),
    ...alerts.filter((entry) => entry.severity === 'warning'),
  ];
}
