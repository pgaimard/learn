import { Params } from '@angular/router';

export type VersionKind =
  'term' | 'tool' | 'command' | 'project-note' | 'project-model' | 'project-diagram';

// Paramètres de la route d'une page de versions.
export interface VersionRoute {
  id: string;
  // UE d'un terme.
  code?: string;
  // Commande d'un outil.
  commandId?: string;
  // Projet d'un document ou d'un schéma.
  projectId?: string;
}

// Ce qu'il faut savoir de l'objet pour lister ses versions et y revenir.
export interface VersionTarget {
  api: string;
  back: string[];
  backParams?: Params;
  backLabel: string;
  title: string;
  intro: string;
  // Début de la phrase de confirmation : « Le terme reviendra… ».
  subject: string;
}

const KEPT =
  'les trente dernières modifications par l’IA et les dix dernières de chaque autre origine';
const EDITOR = 'Enregistrer depuis l’éditeur n’en crée pas.';

export function versionTarget(kind: VersionKind, route: VersionRoute): VersionTarget {
  switch (kind) {
    case 'term':
      return {
        api: `/api/terms/${route.id}/snapshots`,
        back: ['/ue', route.code ?? '', 'termes', route.id],
        backLabel: 'Retour au terme',
        title: 'Versions précédentes du terme',
        intro: `Une version du terme est gardée avant chaque modification par l’IA, avant son remplacement par un paquet et avant chaque restauration : ${KEPT}. ${EDITOR}`,
        subject: 'Le terme',
      };
    case 'tool':
      return {
        api: `/api/tools/${route.id}/snapshots`,
        back: ['/outils', route.id],
        backLabel: 'Retour à l’outil',
        title: 'Versions précédentes de l’outil',
        intro: `Une version de l’outil, avec ses modes et ses déclinaisons, est gardée avant chaque modification par l’IA et avant chaque restauration : ${KEPT}. ${EDITOR}`,
        subject: 'L’outil',
      };
    case 'command':
      return {
        api: `/api/tools/${route.id}/commands/${route.commandId ?? ''}/snapshots`,
        back: ['/outils', route.id],
        backParams: { volet: 'commandes', commande: route.commandId },
        backLabel: 'Retour à la commande',
        title: 'Versions précédentes de la commande',
        intro: `Une version de la commande est gardée avant chaque modification par l’IA, avant son remplacement par un import et avant chaque restauration : ${KEPT}. ${EDITOR}`,
        subject: 'La commande',
      };
    case 'project-note':
      return {
        api: `/api/project-notes/${route.id}/snapshots`,
        back: ['/modelisation', route.projectId ?? '', 'documents', route.id],
        backLabel: 'Retour au document',
        title: 'Versions précédentes du document',
        intro: `Une version du document est gardée avant chaque modification par l’IA et avant chaque restauration : ${KEPT}. ${EDITOR}`,
        subject: 'Le document',
      };
    case 'project-model':
      return {
        api: `/api/projects/${route.id}/model/snapshots`,
        back: ['/modelisation', route.id],
        backLabel: 'Retour au projet',
        title: 'Versions précédentes du modèle de données',
        intro: `Une version du modèle de données (dictionnaire, MCD et ses vues, disposition du MLD) est gardée avant chaque modification par l’IA et avant chaque restauration : ${KEPT}. Modifier le modèle dans l’application n’en crée pas.`,
        subject: 'Le modèle de données',
      };
    case 'project-diagram':
      return {
        api: `/api/project-diagrams/${route.id}/snapshots`,
        back: ['/modelisation', route.projectId ?? ''],
        backLabel: 'Retour au projet',
        title: 'Versions précédentes du schéma',
        intro: `Une version du schéma est gardée avant chaque modification par l’IA et avant chaque restauration : ${KEPT}. Dessiner dans l’application n’en crée pas.`,
        subject: 'Le schéma',
      };
  }
}
