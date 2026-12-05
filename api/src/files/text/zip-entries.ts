import { Readable } from 'node:stream';
import yauzl, { Entry, ZipFile } from 'yauzl';

// Lecture bornée de quelques entrées d'une archive ZIP venue de l'extérieur : un document
// bureautique est une archive de fichiers XML. yauzl refuse de lui-même les chemins absolus
// ou contenant « .. », et une entrée plus grosse que sa taille annoncée.

const MAX_ENTRIES = 5000;
// Taille décompressée totale des entrées lues.
export const MAX_UNZIPPED_SIZE = 50 * 1024 * 1024;

export class UnreadableArchiveError extends Error {}

function open(zip: Buffer): Promise<ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(zip, { lazyEntries: true }, (error, zipFile) => {
      if (error) {
        reject(new UnreadableArchiveError());
      } else {
        resolve(zipFile);
      }
    });
  });
}

function listEntries(zipFile: ZipFile): Promise<Entry[]> {
  return new Promise((resolve, reject) => {
    const entries: Entry[] = [];
    zipFile.on('entry', (entry: Entry) => {
      entries.push(entry);
      if (entries.length > MAX_ENTRIES) {
        reject(new UnreadableArchiveError());
      } else {
        zipFile.readEntry();
      }
    });
    zipFile.on('end', () => resolve(entries));
    zipFile.on('error', () => reject(new UnreadableArchiveError()));
    zipFile.readEntry();
  });
}

function extract(zipFile: ZipFile, entry: Entry): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    zipFile.openReadStream(entry, (error, stream: Readable) => {
      if (error) {
        reject(new UnreadableArchiveError());
        return;
      }
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', () => reject(new UnreadableArchiveError()));
    });
  });
}

// Rend, en texte, les entrées dont le nom est retenu, dans l'ordre de leur nom.
export async function readZipEntries(
  zip: Buffer,
  wanted: (name: string) => boolean,
): Promise<Map<string, string>> {
  const zipFile = await open(zip);
  try {
    const entries = (await listEntries(zipFile))
      .filter((entry) => wanted(entry.fileName))
      .sort((a, b) =>
        a.fileName.localeCompare(b.fileName, 'en', { numeric: true }),
      );
    const total = entries.reduce(
      (sum, entry) => sum + entry.uncompressedSize,
      0,
    );
    if (total > MAX_UNZIPPED_SIZE) {
      throw new UnreadableArchiveError();
    }
    const files = new Map<string, string>();
    for (const entry of entries) {
      files.set(
        entry.fileName,
        (await extract(zipFile, entry)).toString('utf8'),
      );
    }
    return files;
  } finally {
    zipFile.close();
  }
}
