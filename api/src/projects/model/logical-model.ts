import type {
  ModelAssociation,
  ModelEntity,
  ModelLink,
} from './conceptual-model.js';
import type { DataModel } from './data-model.js';

// MLD d'un projet : les tables que donne le MCD par les règles de passage habituelles.
// Il est recalculé à chaque lecture, jamais enregistré. Chaque table, chaque colonne et
// chaque clé étrangère garde un identifiant tiré du MCD, qui ne change pas tant que
// l'élément d'origine existe : la disposition du diagramme s'y accroche.

export interface LogicalColumn {
  // Identifiant de la donnée, précédé pour une clé étrangère de celui du lien suivi.
  id: string;
  name: string;
  // Donnée du dictionnaire qui donne son type à la colonne.
  data: string;
  primary: boolean;
  required: boolean;
}

export interface LogicalForeignKey {
  // Identifiant du lien du MCD que la clé suit.
  id: string;
  columns: string[];
  // Table désignée, et ses colonnes dans le même ordre.
  table: string;
  references: string[];
  // Association « un à un » : la clé ne désigne qu'une ligne à la fois.
  unique: boolean;
}

export interface LogicalTable {
  // Identifiant de l'entité ou de l'association d'origine.
  id: string;
  name: string;
  origin: 'entity' | 'association';
  columns: LogicalColumn[];
  foreignKeys: LogicalForeignKey[];
}

export interface LogicalModel {
  tables: LogicalTable[];
}

// Ce que devient une association : une clé étrangère portée par l'entité d'une de ses
// pattes, ou une table.
interface Passage {
  association: ModelAssociation;
  links: ModelLink[];
  // Patte dont l'entité reçoit les clés étrangères ; absente, l'association est une table.
  holder?: ModelLink;
}

function isSingle(link: ModelLink): boolean {
  return link.cardinality === '0,1' || link.cardinality === '1,1';
}

// L'entité qui ne participe qu'une fois reçoit la clé : celle qui est identifiée par
// l'association d'abord, puis celle qui y participe forcément, sinon la première.
function holderOf(links: ModelLink[]): ModelLink | undefined {
  const single = links.filter(isSingle);
  return (
    single.find((link) => link.relative === true) ??
    single.find((link) => link.cardinality === '1,1') ??
    single[0]
  );
}

// Une association incomplète (moins de deux pattes, cardinalité manquante) ne donne rien :
// les vérifications la signalent.
function passages(model: DataModel): Passage[] {
  return model.associations.flatMap((association) => {
    const links = model.links.filter(
      (link) => link.association === association.id,
    );
    const complete =
      links.length >= 2 && links.every((link) => link.cardinality);
    return complete ? [{ association, links, holder: holderOf(links) }] : [];
  });
}

class Derivation {
  private readonly tables = new Map<string, LogicalTable>();
  private readonly data: Map<string, { name: string; required: boolean }>;
  private readonly passages: Passage[];
  // Entités dont la clé primaire est établie, ou en train de l'être.
  private readonly keyed = new Set<string>();

  constructor(private readonly model: DataModel) {
    this.data = new Map(
      model.data.map((item) => [
        item.id,
        { name: item.name, required: item.required === true },
      ]),
    );
    this.passages = passages(model);
  }

  derive(): LogicalModel {
    for (const entity of this.model.entities) {
      this.tables.set(entity.id, this.entityTable(entity));
    }
    // Les clés primaires d'abord : une clé étrangère recopie celle de la table désignée,
    // qui peut elle-même venir d'une identification relative.
    for (const entity of this.model.entities) {
      this.resolveKey(entity.id);
    }
    for (const passage of this.passages) {
      if (passage.holder === undefined) {
        this.tables.set(passage.association.id, this.associationTable(passage));
      } else if (passage.holder.relative !== true) {
        this.carry(passage, passage.holder);
      }
    }
    return { tables: [...this.tables.values()] };
  }

  private entityTable(entity: ModelEntity): LogicalTable {
    return {
      id: entity.id,
      name: entity.name,
      origin: 'entity',
      columns: entity.attributes.map((attribute) =>
        this.column(attribute.data, attribute.identifier === true, true),
      ),
      foreignKeys: [],
    };
  }

  // Colonne d'une donnée ; hors clé primaire, elle n'est obligatoire que si la donnée
  // l'est et que la ligne existe forcément (« certain »).
  private column(
    dataId: string,
    primary: boolean,
    certain: boolean,
  ): LogicalColumn {
    const item = this.data.get(dataId);
    return {
      id: dataId,
      name: item?.name ?? dataId,
      data: dataId,
      primary,
      required: primary || (certain && item?.required === true),
    };
  }

  // Identification relative : la clé primaire de l'entité prend celle des entités dont
  // elle dépend. Une boucle de dépendances s'arrête à la clé déjà connue.
  private resolveKey(entityId: string): void {
    if (this.keyed.has(entityId)) {
      return;
    }
    this.keyed.add(entityId);
    for (const passage of this.passages) {
      const holder = passage.holder;
      if (holder?.relative === true && holder.entity === entityId) {
        for (const link of passage.links) {
          this.resolveKey(link.entity);
        }
        this.carry(passage, holder);
      }
    }
  }

  // L'entité de la patte « holder » reçoit une clé étrangère vers l'entité de chaque autre
  // patte, et les données de l'association.
  private carry(passage: Passage, holder: ModelLink): void {
    const table = this.tables.get(holder.entity);
    if (table === undefined) {
      return;
    }
    const others = passage.links.filter((link) => link !== holder);
    const certain = holder.cardinality === '1,1';
    for (const link of others) {
      this.reference(table, link, {
        primary: holder.relative === true,
        required: certain,
        unique: others.length === 1 && isSingle(link),
      });
    }
    for (const dataId of passage.association.attributes) {
      table.columns.push(this.column(dataId, false, certain));
    }
  }

  // Une association « plusieurs à plusieurs », ou sans patte à participation unique,
  // devient une table : sa clé réunit celles des entités reliées.
  private associationTable(passage: Passage): LogicalTable {
    const table: LogicalTable = {
      id: passage.association.id,
      name: passage.association.name,
      origin: 'association',
      columns: [],
      foreignKeys: [],
    };
    for (const link of passage.links) {
      this.reference(table, link, {
        primary: true,
        required: true,
        unique: false,
      });
    }
    for (const dataId of passage.association.attributes) {
      table.columns.push(this.column(dataId, false, true));
    }
    return table;
  }

  // Ajoute à la table une clé étrangère vers l'entité de la patte : une colonne par
  // colonne de la clé primaire désignée.
  private reference(
    table: LogicalTable,
    link: ModelLink,
    options: { primary: boolean; required: boolean; unique: boolean },
  ): void {
    const target = this.tables.get(link.entity);
    const key = target?.columns.filter((column) => column.primary) ?? [];
    if (target === undefined || key.length === 0) {
      return;
    }
    const columns = key.map((column) => ({
      id: `${link.id}:${column.id}`,
      name: this.freeName(table, column.name, link.role, target.name),
      data: column.data,
      primary: options.primary,
      required: options.primary || options.required,
    }));
    table.columns.push(...columns);
    table.foreignKeys.push({
      id: link.id,
      columns: columns.map((column) => column.id),
      table: target.id,
      references: key.map((column) => column.id),
      unique: options.unique,
    });
  }

  // Nom d'une colonne de clé étrangère : celui de la colonne désignée, suivi du rôle de
  // la patte quand elle en a un, ou du nom de la table désignée quand le nom est pris.
  private freeName(
    table: LogicalTable,
    name: string,
    role: string | undefined,
    target: string,
  ): string {
    const taken = new Set(
      table.columns.map((column) => column.name.toLowerCase()),
    );
    const isFree = (candidate: string): boolean =>
      !taken.has(candidate.toLowerCase());
    const base = role ? `${name}_${role}` : name;
    const qualified = `${name}_${(role ?? target).toLowerCase()}`;
    if (isFree(base)) {
      return base;
    }
    if (isFree(qualified)) {
      return qualified;
    }
    let rank = 2;
    while (!isFree(`${qualified}_${rank}`)) {
      rank++;
    }
    return `${qualified}_${rank}`;
  }
}

export function deriveLogicalModel(model: DataModel): LogicalModel {
  return new Derivation(model).derive();
}
