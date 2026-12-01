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
  palette: PaletteShape[];
}

export const DIAGRAM_MODES: Record<Diagram['mode'], DiagramModeDefinition> = {
  free: { label: 'Schéma', palette: FREE_PALETTE },
};
