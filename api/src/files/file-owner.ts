// Propriétaire d'un dossier ou d'un fichier : une UE ou un projet, jamais les deux.
export type FileOwner =
  { ueId: number; projectId: null } | { ueId: null; projectId: number };

// Propriétaire lu sur une ligne de dossier ou de fichier ; la base garantit qu'il est unique.
export function ownerOf(entry: {
  ueId: number | null;
  projectId: number | null;
}): FileOwner {
  return { ueId: entry.ueId, projectId: entry.projectId } as FileOwner;
}

// « cette UE » ou « ce projet », pour les messages.
export function ownerLabel(owner: FileOwner): string {
  return owner.projectId === null ? 'cette UE' : 'ce projet';
}
