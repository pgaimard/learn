import { mergeAttributes, Node } from '@tiptap/core';
import { Diagram } from '../../schemas/diagram';

// Schéma dessiné dans l'application, avec sa légende. La légende est le contenu modifiable
// du bloc ; le dessin est porté par l'attribut « diagram », au format des schémas.

const EMPTY_DIAGRAM: Diagram = { version: 1, mode: 'free', nodes: [], edges: [] };

function parseDiagram(text: string | null): Diagram {
  try {
    return text === null ? EMPTY_DIAGRAM : (JSON.parse(text) as Diagram);
  } catch {
    return EMPTY_DIAGRAM;
  }
}

// Remplit la zone du dessin. La bibliothèque de dessin n'est chargée qu'ici, quand un
// contenu porte un schéma ; le dessin rendu est du SVG construit par elle, jamais du HTML reçu.
async function showDrawing(holder: HTMLElement, diagram: Diagram): Promise<void> {
  holder.dataset['state'] = 'loading';
  try {
    const { renderDiagram } = await import('../../schemas/diagram-renderer');
    holder.replaceChildren(renderDiagram(diagram));
    holder.dataset['state'] = 'ready';
  } catch {
    holder.textContent = 'Le schéma ne peut pas être affiché.';
    holder.dataset['state'] = 'failed';
  }
}

export const DiagramBlock = Node.create({
  name: 'diagram',
  group: 'block',
  content: 'inline*',
  draggable: true,
  isolating: true,

  addAttributes() {
    return {
      diagram: {
        default: EMPTY_DIAGRAM,
        parseHTML: (element) => parseDiagram(element.getAttribute('data-diagram')),
        renderHTML: (attributes) => ({ 'data-diagram': JSON.stringify(attributes['diagram']) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'figure.diagram', contentElement: 'figcaption' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['figure', mergeAttributes(HTMLAttributes, { class: 'diagram' }), ['figcaption', 0]];
  },

  addNodeView() {
    return ({ node, editor }) => {
      const dom = document.createElement('figure');
      dom.className = 'diagram';
      const holder = document.createElement('div');
      holder.className = 'diagram-drawing';
      holder.contentEditable = 'false';
      holder.setAttribute('role', 'img');
      if (!editor.isEditable) {
        // En lecture, le schéma s'ouvre en grand : il doit pouvoir recevoir le curseur.
        holder.tabIndex = 0;
      }
      const contentDOM = document.createElement('figcaption');
      dom.append(holder, contentDOM);
      let shown: unknown = node.attrs['diagram'];
      void showDrawing(holder, shown as Diagram);

      return {
        dom,
        contentDOM,
        update: (updated) => {
          if (updated.type.name !== 'diagram') {
            return false;
          }
          if (updated.attrs['diagram'] !== shown) {
            shown = updated.attrs['diagram'];
            void showDrawing(holder, shown as Diagram);
          }
          return true;
        },
        ignoreMutation: (mutation) => !contentDOM.contains(mutation.target),
      };
    };
  },
});
