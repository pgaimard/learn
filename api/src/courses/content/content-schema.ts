import { isDiagram } from '../../diagrams/validate-diagram.js';
import { isImageSource } from './collect-figures.js';
import { isHeadingId } from './heading-ids.js';

// Liste blanche du contenu d'un cours. Tout ce qui n'y figure pas est refusé :
// le contenu reçu est traité comme hostile, même s'il vient de notre éditeur.

type AttributeCheck = (value: unknown) => boolean;

export interface NodeRule {
  // Groupe ou liste de types acceptés comme enfants ; « text » pour du texte sans marque.
  children: 'none' | 'text' | 'inline' | 'block' | readonly string[];
  minChildren?: number;
  maxChildren?: number;
  // Type imposé au premier enfant ; il n'est accepté qu'à cette place.
  firstChild?: string;
  // Type imposé au dernier enfant ; il n'est accepté qu'à cette place.
  lastChild?: string;
  attrs?: Record<string, AttributeCheck>;
}

const isNullable =
  (check: AttributeCheck): AttributeCheck =>
  (value) =>
    value === null || check(value);

const isIntegerBetween =
  (min: number, max: number): AttributeCheck =>
  (value) =>
    Number.isInteger(value) &&
    (value as number) >= min &&
    (value as number) <= max;

const isOneOf =
  (values: readonly string[]): AttributeCheck =>
  (value) =>
    typeof value === 'string' && values.includes(value);

const isShortString: AttributeCheck = (value) =>
  typeof value === 'string' && value.length <= 100;

const isColumnWidths: AttributeCheck = (value) =>
  Array.isArray(value) && value.every(isIntegerBetween(1, 5000));

// Alignement d'un paragraphe ou d'un titre ; absent ou null, celui par défaut.
const textAlign: Record<string, AttributeCheck> = {
  textAlign: isNullable(isOneOf(['left', 'center', 'right', 'justify'])),
};

const SAFE_LINK = /^(https?:\/\/|mailto:|#)/i;

export const isSafeLink: AttributeCheck = (value) =>
  typeof value === 'string' && value.length <= 2000 && SAFE_LINK.test(value);

export const BLOCK_TYPES = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'blockquote',
  'codeBlock',
  'table',
  'horizontalRule',
  'figure',
  'diagram',
  'callout',
] as const;

// Natures d'un encadré, sous le nom que leur donne le Markdown du contrat.
export const CALLOUT_KINDS = [
  'retenir',
  'change',
  'attention',
  'definition',
  'savoir',
  'noter',
  'astuce',
] as const;

export const INLINE_TYPES = ['text', 'hardBreak'] as const;

// Blocs réservés au document « Exercices » d'un cours : refusés dans le texte du cours,
// sa fiche de révision, une définition ou la fiche d'un outil.
export const EXERCISE_ONLY_TYPES = ['quiz', 'exercise'];

// Un diaporama ne se place qu'au premier niveau du document : ni dans un encadré, ni
// dans un tableau, ni dans un autre diaporama.
export const MAX_SLIDES = 60;

// Un QCM ne se place lui aussi qu'au premier niveau du document.
export const MAX_QUIZ_QUESTIONS = 50;
export const MAX_QUIZ_CHOICES = 10;
const QUIZ_PROMPT = [
  'paragraph',
  'bulletList',
  'orderedList',
  'codeBlock',
  'figure',
];
// L'explication accepte tout bloc du cours sauf un titre, qui entrerait dans le sommaire.
export const QUIZ_EXPLANATION = [
  'paragraph',
  'bulletList',
  'orderedList',
  'blockquote',
  'codeBlock',
  'table',
  'figure',
  'diagram',
  'callout',
];

// Un exercice ne se place lui aussi qu'au premier niveau du document. Son énoncé et son
// corrigé acceptent tout bloc du cours sauf un titre, qui entrerait dans le sommaire.
export const EXERCISE_BLOCKS = QUIZ_EXPLANATION;
const EXERCISE_KEY = /^[a-z0-9][a-z0-9-]{0,63}$/;

export const isExerciseKey: AttributeCheck = (value) =>
  typeof value === 'string' && EXERCISE_KEY.test(value);

const cellAttrs: Record<string, AttributeCheck> = {
  colspan: isIntegerBetween(1, 50),
  rowspan: isIntegerBetween(1, 500),
  colwidth: isNullable(isColumnWidths),
  align: isNullable(isOneOf(['left', 'center', 'right'])),
  // Alignement vertical du contenu ; absent ou null, en haut.
  verticalAlign: isNullable(isOneOf(['top', 'middle', 'bottom'])),
  // Case remplie d'une grille à cocher.
  checked: (value) => typeof value === 'boolean',
};

// Bloc épinglé à la fiche de révision du cours.
const pinned: Record<string, AttributeCheck> = {
  pinned: (value) => typeof value === 'boolean',
};

export const NODE_RULES: Record<string, NodeRule> = {
  doc: {
    children: [...BLOCK_TYPES, 'slideshow', 'quiz', 'exercise'],
    minChildren: 1,
  },
  paragraph: { children: 'inline', attrs: { ...pinned, ...textAlign } },
  heading: {
    children: 'inline',
    // Le niveau 1 est réservé au titre du cours.
    // L'identifiant désigne la section du titre ; il survit à son renommage.
    attrs: {
      level: isIntegerBetween(2, 5),
      id: isNullable(isHeadingId),
      ...textAlign,
    },
  },
  bulletList: { children: ['listItem'], minChildren: 1, attrs: pinned },
  orderedList: {
    children: ['listItem'],
    minChildren: 1,
    attrs: {
      ...pinned,
      start: isIntegerBetween(0, 100000),
      type: isNullable(isShortString),
    },
  },
  listItem: { children: 'block', minChildren: 1 },
  blockquote: { children: 'block', minChildren: 1, attrs: pinned },
  codeBlock: {
    children: 'text',
    attrs: { ...pinned, language: isNullable(isShortString) },
  },
  // « grid » : grille à cocher, dont les cellules ordinaires sont des cases.
  table: {
    children: ['tableRow'],
    minChildren: 1,
    attrs: { ...pinned, grid: (value) => typeof value === 'boolean' },
  },
  tableRow: { children: ['tableCell', 'tableHeader'], minChildren: 1 },
  tableCell: { children: 'block', minChildren: 1, attrs: cellAttrs },
  tableHeader: { children: 'block', minChildren: 1, attrs: cellAttrs },
  horizontalRule: { children: 'none' },
  // Image du cours avec sa légende ; la source désigne toujours une image interne.
  figure: {
    children: 'inline',
    attrs: {
      ...pinned,
      src: isImageSource,
      alt: (value) => typeof value === 'string' && value.length <= 500,
    },
  },
  // Schéma dessiné dans l'application, avec sa légende ; son dessin est porté par le bloc.
  diagram: { children: 'inline', attrs: { diagram: isDiagram } },
  // Encadré typé : « À retenir », « Ce qui a changé », « Attention », « Définition »,
  // « À savoir », « À noter », « Astuce ».
  callout: {
    children: 'block',
    minChildren: 1,
    attrs: {
      ...pinned,
      kind: isOneOf([...CALLOUT_KINDS]),
    },
  },
  // Diaporama : une suite d'étapes qu'on fait défiler, pour suivre un déroulement image
  // par image. Son titre est facultatif.
  slideshow: {
    children: ['slide'],
    minChildren: 1,
    maxChildren: MAX_SLIDES,
    attrs: {
      title: (value) => typeof value === 'string' && value.length <= 200,
    },
  },
  // Étape d'un diaporama : son image (dont la légende sert de titre d'étape), puis son
  // explication.
  slide: {
    children: ['paragraph', 'bulletList', 'orderedList'],
    firstChild: 'figure',
    minChildren: 1,
  },
  // QCM : une suite de questions auxquelles on répond dans le cours. Son titre est
  // facultatif.
  quiz: {
    children: ['quizQuestion'],
    minChildren: 1,
    maxChildren: MAX_QUIZ_QUESTIONS,
    attrs: {
      title: (value) => typeof value === 'string' && value.length <= 200,
    },
  },
  // Question d'un QCM : son énoncé, ses choix (deux au moins), puis l'explication montrée
  // une fois la réponse validée.
  quizQuestion: {
    children: ['quizChoice'],
    firstChild: 'quizPrompt',
    lastChild: 'quizExplanation',
    minChildren: 4,
    maxChildren: MAX_QUIZ_CHOICES + 2,
  },
  quizPrompt: { children: QUIZ_PROMPT, minChildren: 1 },
  quizChoice: {
    children: 'inline',
    attrs: { correct: (value) => typeof value === 'boolean' },
  },
  quizExplanation: { children: QUIZ_EXPLANATION, minChildren: 1 },
  // Exercice : un énoncé et son corrigé, caché en lecture tant qu'on n'a pas répondu. Sa
  // clé le désigne dans le cours ; elle rattachera ses réponses enregistrées.
  exercise: {
    children: [],
    firstChild: 'exerciseStatement',
    lastChild: 'exerciseSolution',
    minChildren: 2,
    maxChildren: 2,
    attrs: {
      title: (value) => typeof value === 'string' && value.length <= 200,
      key: isExerciseKey,
    },
  },
  exerciseStatement: { children: EXERCISE_BLOCKS, minChildren: 1 },
  exerciseSolution: { children: EXERCISE_BLOCKS, minChildren: 1 },
  // Bloc de correction, ajouté à une réponse validée. Il ne se place qu'au premier niveau
  // de la correction d'une réponse, nulle part ailleurs.
  // « author » : « ai » quand l'IA l'a écrit, absent quand c'est l'utilisateur.
  correction: {
    children: EXERCISE_BLOCKS,
    minChildren: 1,
    attrs: { author: isNullable(isOneOf(['ai'])) },
  },
  hardBreak: { children: 'none' },
};

// Erreur soulignée ou surlignée dans une réponse validée : des marques réservées, comme le
// bloc de correction, à la correction d'une réponse.
export const CORRECTION_MARKS = ['mistake', 'highlight'];

export const MARK_RULES: Record<string, Record<string, AttributeCheck>> = {
  bold: {},
  italic: {},
  strike: {},
  underline: {},
  code: {},
  mistake: {},
  highlight: {},
  link: {
    href: isSafeLink,
    target: isNullable((value) => value === '_blank'),
    rel: isNullable(isShortString),
    class: (value) => value === null,
    title: isNullable(isShortString),
  },
};
