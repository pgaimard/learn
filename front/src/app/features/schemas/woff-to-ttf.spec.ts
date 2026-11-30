import { woffToTtf } from './woff-to-ttf';

function tag(name: string): number {
  return [...name].reduce((value, letter) => value * 256 + letter.charCodeAt(0), 0);
}

// Police WOFF minimale : deux tables stockées sans compression, de 5 et 4 octets.
function woff(): ArrayBuffer {
  const tables = [
    { name: 'cmap', data: [1, 2, 3, 4, 5], checksum: 11 },
    { name: 'head', data: [9, 8, 7, 6], checksum: 22 },
  ];
  const bytes = new Uint8Array(44 + 20 * tables.length + 8 + 4);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, tag('wOFF'));
  view.setUint32(4, 0x00010000);
  view.setUint16(12, tables.length);
  let offset = 44 + 20 * tables.length;
  for (const [index, table] of tables.entries()) {
    const entry = 44 + index * 20;
    view.setUint32(entry, tag(table.name));
    view.setUint32(entry + 4, offset);
    view.setUint32(entry + 8, table.data.length);
    view.setUint32(entry + 12, table.data.length);
    view.setUint32(entry + 16, table.checksum);
    bytes.set(table.data, offset);
    offset += 8;
  }
  return bytes.buffer;
}

describe('woffToTtf', () => {
  it('refuse un fichier qui n’est pas une police WOFF', async () => {
    await expect(woffToTtf(new ArrayBuffer(64))).rejects.toThrow('WOFF');
  });

  it('écrit l’en-tête TrueType et une entrée par table', async () => {
    const view = new DataView((await woffToTtf(woff())).buffer);

    expect(view.getUint32(0)).toBe(0x00010000);
    expect(view.getUint16(4)).toBe(2);
    // Deux tables : plus grande puissance de deux 2, soit 32 octets d'entrées.
    expect([view.getUint16(6), view.getUint16(8), view.getUint16(10)]).toEqual([32, 1, 0]);
    expect(view.getUint32(12)).toBe(tag('cmap'));
    expect(view.getUint32(16)).toBe(11);
    expect(view.getUint32(28)).toBe(tag('head'));
  });

  it('recopie chaque table à un multiple de quatre octets, avec sa longueur d’origine', async () => {
    const font = await woffToTtf(woff());
    const view = new DataView(font.buffer);
    const first = { offset: view.getUint32(20), length: view.getUint32(24) };
    const second = { offset: view.getUint32(36), length: view.getUint32(40) };

    expect(first).toEqual({ offset: 44, length: 5 });
    expect(second).toEqual({ offset: 52, length: 4 });
    expect([...font.slice(44, 49)]).toEqual([1, 2, 3, 4, 5]);
    expect([...font.slice(52, 56)]).toEqual([9, 8, 7, 6]);
    expect(font.length).toBe(56);
  });
});
