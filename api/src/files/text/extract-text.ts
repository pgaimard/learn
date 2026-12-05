import { OFFICE_READERS } from './office-text.js';
import { MAX_PDF_PAGES, pdfText } from './pdf-text.js';

// Texte d'un fichier déposé, d'après son extension. Le fichier vient de l'extérieur : tout
// ce qui ne se lit pas rend un refus motivé, jamais une erreur du serveur.

const PLAIN_TEXT = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'xml',
  'yaml',
  'yml',
  'sql',
  'log',
  'html',
  'htm',
]);
const LEGACY_OFFICE = new Set(['doc', 'xls', 'ppt', 'rtf']);

export type ExtractedText =
  // « note » signale une lecture partielle.
  | { readable: true; text: string; note?: string }
  | { readable: false; reason: string };

function unreadable(reason: string): ExtractedText {
  return { readable: false, reason };
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

function plainText(file: Buffer): ExtractedText {
  // Un octet nul trahit un fichier binaire sous une extension de texte.
  if (file.includes(0)) {
    return unreadable('Ce fichier n’est pas un fichier texte.');
  }
  return { readable: true, text: file.toString('utf8') };
}

async function pdf(file: Buffer): Promise<ExtractedText> {
  const { text, pages, readPages } = await pdfText(file);
  if (text === '') {
    return unreadable(
      'Ce PDF ne contient pas de texte : c’est sans doute un document scanné.',
    );
  }
  return {
    readable: true,
    text,
    note:
      readPages < pages
        ? `Seules les ${MAX_PDF_PAGES} premières pages sur ${pages} ont été lues.`
        : undefined,
  };
}

async function read(extension: string, file: Buffer): Promise<ExtractedText> {
  if (PLAIN_TEXT.has(extension)) {
    return plainText(file);
  }
  if (extension === 'pdf') {
    return pdf(file);
  }
  const office = OFFICE_READERS[extension];
  if (office) {
    const text = await office(file);
    return text === ''
      ? unreadable('Ce document ne contient pas de texte.')
      : { readable: true, text };
  }
  if (LEGACY_OFFICE.has(extension)) {
    return unreadable(
      `Le format .${extension} n’est pas lu : enregistrez le document au format récent (.docx, .xlsx, .pptx) ou en PDF.`,
    );
  }
  return unreadable(
    extension === ''
      ? 'Ce fichier n’a pas d’extension : son format n’est pas reconnu.'
      : `Le format .${extension} ne contient pas de texte lisible par l’application.`,
  );
}

export async function extractText(
  name: string,
  file: Buffer,
): Promise<ExtractedText> {
  try {
    return await read(extensionOf(name), file);
  } catch {
    // Archive abîmée, PDF illisible ou protégé : le détail n'apprend rien à l'appelant.
    return unreadable('Ce fichier est illisible ou abîmé.');
  }
}
