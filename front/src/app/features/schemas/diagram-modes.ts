import { IconName } from '../../core/ui/icon';
import { Diagram, NodeShape } from './diagram';

// Registre des modes de l'éditeur de schémas. Un mode apporte ce qui change d'une notation à
// l'autre ; tout le reste (sélection, liens, styles, export) est commun.

// Forme proposée par la palette : sa taille et son texte à la création.
export interface PaletteShape {
  shape: NodeShape;
  label: string;
  icon: IconName;
  width: number;
  height: number;
  text: string;
}

const FREE_PALETTE: PaletteShape[] = [
  {
    shape: 'rectangle',
    label: 'Rectangle',
    icon: 'shape-rectangle',
    width: 120,
    height: 60,
    text: '',
  },
  {
    shape: 'rounded',
    label: 'Rectangle arrondi',
    icon: 'shape-rounded',
    width: 120,
    height: 60,
    text: '',
  },
  { shape: 'ellipse', label: 'Ellipse', icon: 'shape-ellipse', width: 120, height: 70, text: '' },
  { shape: 'diamond', label: 'Losange', icon: 'shape-diamond', width: 120, height: 80, text: '' },
  { shape: 'cylinder', label: 'Cylindre', icon: 'shape-cylinder', width: 80, height: 90, text: '' },
  { shape: 'note', label: 'Note', icon: 'shape-note', width: 140, height: 70, text: '' },
  {
    shape: 'text',
    label: 'Texte libre',
    icon: 'shape-text',
    width: 120,
    height: 30,
    text: 'Texte',
  },
  {
    shape: 'container',
    label: 'Conteneur',
    icon: 'shape-container',
    width: 260,
    height: 180,
    text: 'Zone',
  },
];

export interface DiagramModeDefinition {
  // Nom du mode, affiché dans l'en-tête de l'éditeur.
  label: string;
  // Nom du mode quand on le choisit, pour un schéma encore vide ; absent : le mode ne se
  // choisit pas dans l'éditeur, le schéma est créé avec.
  choice?: string;
  palette: PaletteShape[];
}

// Un MCD se dessine avec des entités, des associations et des contraintes entre
// associations ; la note et le texte libre du schéma libre servent à l'annoter.
const MERISE_PALETTE: PaletteShape[] = [
  {
    shape: 'entity',
    label: 'Entité',
    icon: 'shape-entity',
    width: 160,
    height: 70,
    text: 'Entité',
  },
  {
    shape: 'association',
    label: 'Association',
    icon: 'shape-association',
    width: 130,
    height: 40,
    text: 'association',
  },
  {
    shape: 'constraint',
    label: 'Contrainte (X, T, XT, I, S, =)',
    icon: 'shape-ellipse',
    width: 40,
    height: 40,
    text: 'X',
  },
  ...FREE_PALETTE.filter((entry) => entry.shape === 'note' || entry.shape === 'text'),
];

// Un diagramme de cas d'utilisation : des acteurs, des cas, la frontière du système qui
// contient les cas, et de quoi annoter.
const USE_CASE_PALETTE: PaletteShape[] = [
  { shape: 'actor', label: 'Acteur', icon: 'shape-actor', width: 32, height: 64, text: 'Acteur' },
  {
    shape: 'use-case',
    label: 'Cas d’utilisation',
    icon: 'shape-ellipse',
    width: 160,
    height: 60,
    text: 'Cas d’utilisation',
  },
  {
    shape: 'system',
    label: 'Frontière du système',
    icon: 'shape-container',
    width: 380,
    height: 300,
    text: 'Système',
  },
  ...FREE_PALETTE.filter((entry) => entry.shape === 'note' || entry.shape === 'text'),
];

// Un diagramme de classes : des classes, dont la nature (abstraite, interface, énumération)
// se règle dans le panneau, et de quoi annoter.
const CLASS_PALETTE: PaletteShape[] = [
  { shape: 'class', label: 'Classe', icon: 'shape-entity', width: 160, height: 60, text: 'Classe' },
  ...FREE_PALETTE.filter((entry) => entry.shape === 'note' || entry.shape === 'text'),
];

// Un diagramme d'états-transitions : l'état initial, des états, l'état final, et de quoi
// annoter.
const STATE_PALETTE: PaletteShape[] = [
  {
    shape: 'initial',
    label: 'État initial',
    icon: 'shape-initial',
    width: 20,
    height: 20,
    text: '',
  },
  { shape: 'state', label: 'État', icon: 'shape-rounded', width: 120, height: 50, text: 'État' },
  { shape: 'final', label: 'État final', icon: 'shape-final', width: 30, height: 30, text: '' },
  {
    shape: 'choice',
    label: 'Point de choix',
    icon: 'shape-diamond',
    width: 40,
    height: 40,
    text: '',
  },
  ...FREE_PALETTE.filter((entry) => entry.shape === 'note' || entry.shape === 'text'),
];

export const DIAGRAM_MODES: Record<Diagram['mode'], DiagramModeDefinition> = {
  free: { label: 'Schéma', choice: 'Schéma libre', palette: FREE_PALETTE },
  merise: { label: 'MCD', choice: 'MCD (Merise)', palette: MERISE_PALETTE },
  'use-case': { label: 'Cas d’utilisation', palette: USE_CASE_PALETTE },
  class: { label: 'Classes', palette: CLASS_PALETTE },
  state: { label: 'États-transitions', palette: STATE_PALETTE },
};
