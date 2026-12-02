import type { CARDINALITIES } from '../../diagrams/diagram.js';
import type { DiagramPoint } from '../../diagrams/diagram.js';

// MCD d'un projet, dans son modèle de données : entités, associations et liens, puis les
// vues qui les dessinent. Un attribut n'y est pas un texte : c'est une donnée du
// dictionnaire, désignée par son identifiant.

export const MAX_MODEL_ELEMENTS = 300;
export const MAX_MODEL_LINKS = 1000;
export const MAX_MODEL_VIEWS = 50;
export const MAX_ELEMENT_NAME = 100;
export const MAX_ELEMENT_ATTRIBUTES = 60;

// Attribut d'une entité : une donnée, qui peut faire partie de son identifiant.
export interface EntityAttribute {
  data: string;
  identifier?: boolean;
}

export interface ModelEntity {
  id: string;
  name: string;
  attributes: EntityAttribute[];
}

// Une association porte des données, jamais d'identifiant.
export interface ModelAssociation {
  id: string;
  name: string;
  attributes: string[];
}

// Patte d'une association vers une entité, avec la cardinalité de l'entité. Une
// association réflexive a deux liens vers la même entité, distingués par leur rôle.
export interface ModelLink {
  id: string;
  entity: string;
  association: string;
  cardinality?: (typeof CARDINALITIES)[number];
  role?: string;
  // Identification relative ; demande la cardinalité 1,1.
  relative?: boolean;
}

// Place d'une entité ou d'une association dans une vue. Ce qui est dessiné appartient à
// la vue ; ce qui est dit (nom, attributs, cardinalités) appartient au modèle.
export interface ViewNode {
  // Identifiant de l'entité ou de l'association placée.
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
}

// Tracé d'un lien dans une vue, quand il n'est pas droit.
export interface ViewLink {
  // Identifiant du lien tracé.
  id: string;
  routing?: 'straight' | 'orthogonal';
  points?: DiagramPoint[];
}

// Disposition du diagramme du MLD : la place des tables, désignées par leur entité ou leur
// association d'origine, et le tracé des clés étrangères, désignées par leur lien. Le MLD
// lui-même n'est pas enregistré.
export interface LogicalLayout {
  nodes: ViewNode[];
  links: ViewLink[];
}

// Vue nommée du MCD : elle ne montre que ce qu'on y pose. Un lien y apparaît dès que son
// entité et son association y sont toutes deux.
export interface ModelView {
  id: string;
  name: string;
  nodes: ViewNode[];
  links: ViewLink[];
}
