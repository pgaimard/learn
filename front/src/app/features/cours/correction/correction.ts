import { Extension, Mark, mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, Transaction } from '@tiptap/pm/state';
import { EditorView } from '@tiptap/pm/view';
import { ContentNode } from '../content/content-node';

// Blocs admis dans une correction : ceux du corrigé d'un exercice. La même liste que dans
// l'API.
const BODY =
  '(paragraph | bulletList | orderedList | blockquote | codeBlock | table | figure | diagram | callout)+';

const CORRECTION_MARKS = ['mistake', 'highlight'];

// Bloc de correction, ajouté à une réponse validée. Son libellé et sa couleur viennent de
// la feuille de style.
export const Correction = Node.create({
  name: 'correction',
  // Hors du groupe « block » : il ne se place qu'au premier niveau de la réponse.
  content: BODY,
  defining: true,
  isolating: true,

  addAttributes() {
    return {
      // « ai » quand l'IA a écrit la correction ; absent quand c'est l'utilisateur.
      author: {
        default: null,
        parseHTML: (element) => (element.getAttribute('data-author') === 'ai' ? 'ai' : null),
        renderHTML: (attributes) => (attributes['author'] === 'ai' ? { 'data-author': 'ai' } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'aside[data-correction]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'aside',
      mergeAttributes(HTMLAttributes, { 'data-correction': '', class: 'correction' }),
      0,
    ];
  },
});

// Erreur soulignée dans une réponse validée.
export const Mistake = Mark.create({
  name: 'mistake',

  parseHTML() {
    return [{ tag: 'span[data-mistake]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-mistake': '', class: 'mistake' }), 0];
  },
});

// Erreur surlignée dans une réponse validée.
export const Highlight = Mark.create({
  name: 'highlight',

  parseHTML() {
    return [{ tag: 'mark' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['mark', mergeAttributes(HTMLAttributes, { class: 'highlight' }), 0];
  },
});

// Pose un bloc de correction vide après le bloc de premier niveau du curseur, qui y entre.
export function insertCorrection(transaction: Transaction): boolean {
  const { $from } = transaction.selection;
  if ($from.depth === 0) {
    return false;
  }
  const { nodes } = transaction.doc.type.schema;
  const pos = $from.after(1);
  transaction.insert(pos, nodes['correction'].create(null, nodes['paragraph'].create()));
  // Correction, paragraphe : deux balises avant le texte.
  transaction.setSelection(TextSelection.create(transaction.doc, pos + 2));
  return true;
}

function sameMarks(first: ContentNode, second: ContentNode): boolean {
  return JSON.stringify(first.marks ?? []) === JSON.stringify(second.marks ?? []);
}

// Recolle les textes voisins de mêmes marques, qu'une marque d'erreur avait séparés.
function joinTexts(nodes: ContentNode[]): ContentNode[] {
  const joined: ContentNode[] = [];
  for (const node of nodes) {
    const previous = joined.at(-1);
    if (previous?.type === 'text' && node.type === 'text' && sameMarks(previous, node)) {
      joined[joined.length - 1] = { ...previous, text: (previous.text ?? '') + (node.text ?? '') };
    } else {
      joined.push(node);
    }
  }
  return joined;
}

// La réponse sans ce qu'une correction lui ajoute : ni blocs de correction, ni erreurs
// soulignées ou surlignées.
export function withoutCorrections(node: ContentNode): ContentNode {
  const bare: ContentNode = { ...node };
  if (node.marks) {
    const marks = node.marks.filter((mark) => !CORRECTION_MARKS.includes(mark.type));
    if (marks.length > 0) {
      bare.marks = marks;
    } else {
      delete bare.marks;
    }
  }
  if (node.content) {
    bare.content = joinTexts(
      node.content.filter((child) => child.type !== 'correction').map(withoutCorrections),
    );
  }
  return bare;
}

// Vrai quand la réponse porte une correction : un bloc, ou une erreur marquée.
export function hasCorrections(node: ContentNode): boolean {
  return JSON.stringify(node) !== JSON.stringify(withoutCorrections(node));
}

const lockKey = new PluginKey<boolean>('correctionLock');

// Active ou lève le verrou de correction de l'éditeur.
export function setCorrecting(view: EditorView, correcting: boolean): void {
  if (lockKey.getState(view.state) !== correcting) {
    view.dispatch(view.state.tr.setMeta(lockKey, correcting));
  }
}

// Verrou de correction : la réponse validée reste figée. Seuls passent les ajouts d'une
// correction, c'est-à-dire ce qui laisse la réponse intacte une fois les corrections ôtées.
export const CorrectionLock = Extension.create({
  name: 'correctionLock',

  addProseMirrorPlugins() {
    return [
      new Plugin<boolean>({
        key: lockKey,
        state: {
          init: () => false,
          apply: (transaction, locked) => {
            const requested = transaction.getMeta(lockKey) as boolean | undefined;
            return requested ?? locked;
          },
        },
        filterTransaction: (transaction, state) => {
          // « preventUpdate » : un contenu chargé par l'application, pas une saisie.
          if (
            !transaction.docChanged ||
            lockKey.getState(state) !== true ||
            transaction.getMeta('preventUpdate') === true
          ) {
            return true;
          }
          const before = withoutCorrections(state.doc.toJSON() as ContentNode);
          const after = withoutCorrections(transaction.doc.toJSON() as ContentNode);
          return JSON.stringify(before) === JSON.stringify(after);
        },
      }),
    ];
  },
});
