// MLD d'un projet, tel que l'API le dérive du MCD : il se lit, il ne se modifie pas.

export interface LogicalColumn {
  id: string;
  name: string;
  // Donnée du dictionnaire qui donne son type à la colonne.
  data: string;
  primary: boolean;
  required: boolean;
}

export interface LogicalForeignKey {
  id: string;
  columns: string[];
  table: string;
  references: string[];
  unique: boolean;
}

export interface LogicalTable {
  id: string;
  name: string;
  origin: 'entity' | 'association';
  columns: LogicalColumn[];
  foreignKeys: LogicalForeignKey[];
}

export interface LogicalModel {
  tables: LogicalTable[];
}

// Une table en notation textuelle : Commande(numéro, date, #numéro_client).
export interface Relation {
  id: string;
  name: string;
  columns: { id: string; name: string; primary: boolean; foreign: boolean }[];
  // Ce que désigne chaque clé étrangère : « #numéro_client désigne Client(numéro) ».
  references: { id: string; columns: string; target: string; unique: boolean }[];
}

function names(table: LogicalTable | undefined, ids: string[]): string {
  return ids.map((id) => table?.columns.find((column) => column.id === id)?.name ?? id).join(', ');
}

export function relationsOf(model: LogicalModel): Relation[] {
  const tables = new Map(model.tables.map((table) => [table.id, table]));
  return model.tables.map((table) => {
    const foreign = new Set(table.foreignKeys.flatMap((key) => key.columns));
    return {
      id: table.id,
      name: table.name,
      columns: table.columns.map((column) => ({
        id: column.id,
        name: column.name,
        primary: column.primary,
        foreign: foreign.has(column.id),
      })),
      references: table.foreignKeys.map((key) => {
        const target = tables.get(key.table);
        return {
          id: key.id,
          columns: key.columns.map((id) => `#${names(table, [id])}`).join(', '),
          target: `${target?.name ?? key.table}(${names(target, key.references)})`,
          unique: key.unique,
        };
      }),
    };
  });
}
