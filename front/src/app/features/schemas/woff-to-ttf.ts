// Convertit une police WOFF en TrueType. L'application sert ses polices en WOFF, et la
// bibliothèque PDF ne lit que le TrueType : un fichier WOFF contient les mêmes tables,
// compressées une à une.

const WOFF_SIGNATURE = 0x774f4646;
const WOFF_HEADER = 44;
const WOFF_ENTRY = 20;
const SFNT_HEADER = 12;
const SFNT_ENTRY = 16;

interface Table {
  tag: number;
  checksum: number;
  data: Uint8Array;
}

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function readTables(woff: ArrayBuffer): Promise<Table[]> {
  const view = new DataView(woff);
  const count = view.getUint16(12);
  const tables: Table[] = [];
  for (let index = 0; index < count; index += 1) {
    const entry = WOFF_HEADER + index * WOFF_ENTRY;
    const stored = new Uint8Array(woff, view.getUint32(entry + 4), view.getUint32(entry + 8));
    const length = view.getUint32(entry + 12);
    tables.push({
      tag: view.getUint32(entry),
      checksum: view.getUint32(entry + 16),
      // Une table que la compression n'aurait pas réduite est stockée telle quelle.
      data: stored.length < length ? await inflate(stored) : stored,
    });
  }
  return tables;
}

// Une table commence toujours sur un multiple de quatre octets.
function padded(length: number): number {
  return (length + 3) & ~3;
}

export async function woffToTtf(woff: ArrayBuffer): Promise<Uint8Array> {
  const source = new DataView(woff);
  if (source.getUint32(0) !== WOFF_SIGNATURE) {
    throw new Error('Le fichier de police n’est pas au format WOFF.');
  }
  const tables = await readTables(woff);
  const directory = SFNT_HEADER + tables.length * SFNT_ENTRY;
  const size = tables.reduce((total, table) => total + padded(table.data.length), directory);
  const font = new Uint8Array(size);
  const view = new DataView(font.buffer);
  // En-tête : les trois derniers champs décrivent le nombre de tables en puissances de deux.
  const power = Math.floor(Math.log2(tables.length));
  view.setUint32(0, source.getUint32(4));
  view.setUint16(4, tables.length);
  view.setUint16(6, 2 ** power * SFNT_ENTRY);
  view.setUint16(8, power);
  view.setUint16(10, (tables.length - 2 ** power) * SFNT_ENTRY);
  let offset = directory;
  for (const [index, table] of tables.entries()) {
    const entry = SFNT_HEADER + index * SFNT_ENTRY;
    view.setUint32(entry, table.tag);
    view.setUint32(entry + 4, table.checksum);
    view.setUint32(entry + 8, offset);
    view.setUint32(entry + 12, table.data.length);
    font.set(table.data, offset);
    offset += padded(table.data.length);
  }
  return font;
}
