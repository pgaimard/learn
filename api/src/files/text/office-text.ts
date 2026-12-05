import { readZipEntries } from './zip-entries.js';

// Texte d'un document bureautique (Word, Excel, PowerPoint, OpenDocument) : une archive de
// fichiers XML, dont on ne garde que le texte. Aucune mise en forme n'est rendue.

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decode(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (whole, code: string) => {
      if (code.startsWith('#')) {
        const point =
          code[1].toLowerCase() === 'x'
            ? Number.parseInt(code.slice(2), 16)
            : Number.parseInt(code.slice(1), 10);
        return point > 0 && point <= 0x10ffff
          ? String.fromCodePoint(point)
          : '';
      }
      return ENTITIES[code.toLowerCase()] ?? whole;
    },
  );
}

// Remplace les balises qui séparent le texte, retire les autres, puis range les blancs.
function strip(xml: string, breaks: [RegExp, string][]): string {
  const marked = breaks.reduce(
    (text, [pattern, mark]) => text.replace(pattern, mark),
    xml,
  );
  return decode(marked.replace(/<[^>]*>/g, ''))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function join(parts: string[]): string {
  return parts.filter((part) => part !== '').join('\n\n');
}

async function word(file: Buffer): Promise<string> {
  const files = await readZipEntries(
    file,
    (name) => name === 'word/document.xml',
  );
  return strip(files.get('word/document.xml') ?? '', [
    [/<\/w:p>/g, '\n'],
    [/<w:(br|cr)\b[^>]*\/>/g, '\n'],
    [/<w:tab\b[^>]*\/>/g, '\t'],
    [/<\/w:tc>/g, '\t'],
  ]);
}

async function powerpoint(file: Buffer): Promise<string> {
  const files = await readZipEntries(file, (name) =>
    /^ppt\/slides\/slide\d+\.xml$/.test(name),
  );
  return join(
    [...files.values()].map((slide, index) => {
      const text = strip(slide, [
        [/<\/a:p>/g, '\n'],
        [/<a:br\b[^>]*\/>/g, '\n'],
      ]);
      return text === '' ? '' : `Diapositive ${index + 1}\n${text}`;
    }),
  );
}

// Chaînes partagées d'un classeur : une cellule de texte les désigne par leur rang.
function sharedStrings(xml: string): string[] {
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(([, item]) =>
    // Les lectures phonétiques (rPh) doublent le texte : on les écarte.
    strip(item.replace(/<rPh\b[\s\S]*?<\/rPh>/g, ''), []),
  );
}

function cellText(attributes: string, body: string, strings: string[]): string {
  const type = /\bt="([^"]*)"/.exec(attributes)?.[1];
  if (type === 'inlineStr') {
    return strip(body, []);
  }
  const value = decode(/<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '');
  return type === 's' ? (strings[Number(value)] ?? '') : value;
}

function sheetText(xml: string, strings: string[]): string {
  return [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)]
    .map(([, row]) =>
      [...row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)]
        .map(([, attributes, body]) =>
          cellText(attributes, body ?? '', strings),
        )
        .join('\t')
        .trimEnd(),
    )
    .filter((line) => line !== '')
    .join('\n');
}

async function excel(file: Buffer): Promise<string> {
  const files = await readZipEntries(
    file,
    (name) =>
      name === 'xl/sharedStrings.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/.test(name),
  );
  const strings = sharedStrings(files.get('xl/sharedStrings.xml') ?? '');
  files.delete('xl/sharedStrings.xml');
  return join(
    [...files.values()].map((sheet, index) => {
      const text = sheetText(sheet, strings);
      return text === '' ? '' : `Feuille ${index + 1}\n${text}`;
    }),
  );
}

async function openDocument(file: Buffer): Promise<string> {
  const files = await readZipEntries(file, (name) => name === 'content.xml');
  return strip(files.get('content.xml') ?? '', [
    [/<\/text:(p|h)>/g, '\n'],
    [/<text:line-break\b[^>]*\/>/g, '\n'],
    [/<text:tab\b[^>]*\/>/g, '\t'],
    [/<\/table:table-cell>/g, '\t'],
    [/<text:s\b[^>]*\/>/g, ' '],
  ]);
}

export const OFFICE_READERS: Record<string, (file: Buffer) => Promise<string>> =
  {
    docx: word,
    pptx: powerpoint,
    xlsx: excel,
    odt: openDocument,
    ods: openDocument,
    odp: openDocument,
  };
