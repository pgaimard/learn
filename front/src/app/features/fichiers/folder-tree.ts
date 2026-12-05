import { Folder } from './file.service';

// Sous-dossiers directs d'un dossier, ou dossiers de la racine quand parentId est null.
// Le dossier « candidateId » est-il le dossier « folderId » ou l'un de ses descendants ?
export function isInside(folders: Folder[], candidateId: number, folderId: number): boolean {
  const parents = new Map(folders.map((folder) => [folder.id, folder.parentId]));
  let current: number | null | undefined = candidateId;
  // Borne de sécurité : une arborescence ne peut pas être plus profonde que sa taille.
  for (let depth = 0; depth <= folders.length && current != null; depth += 1) {
    if (current === folderId) {
      return true;
    }
    current = parents.get(current);
  }
  return false;
}

export function childrenOf(folders: Folder[], parentId: number | null): Folder[] {
  return folders.filter((folder) => folder.parentId === parentId);
}

// Chemin de la racine jusqu'au dossier, celui-ci compris ; null si le dossier est inconnu.
export function pathTo(folders: Folder[], folderId: number | null): Folder[] | null {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const path: Folder[] = [];
  let current = folderId;
  // La borne protège d'une boucle si les données étaient incohérentes.
  while (current !== null && path.length <= folders.length) {
    const folder = byId.get(current);
    if (!folder) {
      return null;
    }
    path.unshift(folder);
    current = folder.parentId;
  }
  return path;
}

// Dossiers que l'explorateur montre. Dans une UE : ses dossiers, sans ceux des cours ni ce
// qu'ils contiennent. Dans un cours (courseId) : ce que contient son dossier, dont les
// sous-dossiers directs sont présentés comme étant à la racine.
export function visibleFolders(folders: Folder[], courseId?: number): Folder[] {
  const courseFolders = folders.filter((folder) => folder.courseId !== null);
  if (courseId === undefined) {
    return folders.filter(
      (folder) => !courseFolders.some((course) => isInside(folders, folder.id, course.id)),
    );
  }
  const root = courseFolders.find((folder) => folder.courseId === courseId);
  if (!root) {
    return [];
  }
  return folders
    .filter((folder) => folder.id !== root.id && isInside(folders, folder.id, root.id))
    .map((folder) => (folder.parentId === root.id ? { ...folder, parentId: null } : folder));
}

export interface TreeEntry {
  folder: Folder;
  // Profondeur dans l'arborescence : 0 pour un dossier de la racine.
  depth: number;
}

// Tous les dossiers dans l'ordre d'affichage d'une arborescence : chaque dossier est
// suivi de ses sous-dossiers.
export function flattenTree(
  folders: Folder[],
  parentId: number | null = null,
  depth = 0,
): TreeEntry[] {
  if (depth > folders.length) {
    return [];
  }
  return childrenOf(folders, parentId).flatMap((folder) => [
    { folder, depth },
    ...flattenTree(folders, folder.id, depth + 1),
  ]);
}
