import { ContentNode } from './content-node.js';

// Ressource à laquelle une image est rattachée, telle qu'elle apparaît dans son adresse.
export type ImageOwner = 'courses' | 'terms' | 'project-notes' | 'assessments';

export interface FigureReference {
  owner: ImageOwner;
  ownerId: number;
  imageId: number;
  altText: string;
}

const IMAGE_SOURCE =
  /^\/api\/(courses|terms|project-notes|assessments)\/(\d+)\/images\/(\d+)$/;

export function buildImageSource(
  owner: ImageOwner,
  ownerId: number,
  imageId: number,
): string {
  return `/api/${owner}/${ownerId}/images/${imageId}`;
}

export function isImageSource(value: unknown): boolean {
  return typeof value === 'string' && IMAGE_SOURCE.test(value);
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

// Ce que désigne l'adresse d'une image ; null si ce n'en est pas une.
export function parseImageSource(
  value: unknown,
): Omit<FigureReference, 'altText'> | null {
  const match = IMAGE_SOURCE.exec(readString(value));
  return match
    ? {
        owner: match[1] as ImageOwner,
        ownerId: Number(match[2]),
        imageId: Number(match[3]),
      }
    : null;
}

function collect(node: ContentNode, figures: FigureReference[]): void {
  if (node.type === 'figure') {
    const source = parseImageSource(node.attrs?.['src']);
    if (source) {
      figures.push({ ...source, altText: readString(node.attrs?.['alt']) });
    }
    return;
  }
  for (const child of node.content ?? []) {
    collect(child, figures);
  }
}

// Images référencées par un contenu déjà validé par la liste blanche.
export function collectFigures(document: ContentNode): FigureReference[] {
  const figures: FigureReference[] = [];
  collect(document, figures);
  return figures;
}
