import { Editor } from '@tiptap/core';
import { ContentNode } from '../content/content-node';
import { createCourseExtensions } from '../content/course-extensions';
import { hasCorrections, insertCorrection, setCorrecting, withoutCorrections } from './correction';

function paragraph(...content: ContentNode[]): ContentNode {
  return { type: 'paragraph', content };
}

function text(value: string, ...marks: string[]): ContentNode {
  return marks.length > 0
    ? { type: 'text', text: value, marks: marks.map((type) => ({ type })) }
    : { type: 'text', text: value };
}

describe('correction d’une réponse', () => {
  let editor: Editor | null = null;
  let element: HTMLElement | null = null;

  function setup(...content: ContentNode[]): Editor {
    element = document.createElement('div');
    document.body.append(element);
    editor = new Editor({
      element,
      extensions: createCourseExtensions(),
      content: { type: 'doc', content },
    });
    setCorrecting(editor.view, true);
    return editor;
  }

  afterEach(() => {
    editor?.destroy();
    element?.remove();
    editor = null;
  });

  it('retrouve la réponse d’origine sous ses corrections', () => {
    const corrected: ContentNode = {
      type: 'doc',
      content: [
        paragraph(text('Un '), text('programme', 'mistake', 'highlight'), text(' lancé')),
        paragraph(text('gras', 'bold'), text(' faux', 'bold', 'mistake')),
        { type: 'correction', content: [paragraph(text('Un processus.'))] },
      ],
    };

    expect(withoutCorrections(corrected)).toEqual({
      type: 'doc',
      content: [paragraph(text('Un programme lancé')), paragraph(text('gras faux', 'bold'))],
    });
    expect(hasCorrections(corrected)).toBe(true);
    expect(hasCorrections(withoutCorrections(corrected))).toBe(false);
  });

  it('laisse souligner et surligner une erreur, et ajouter un bloc de correction', () => {
    const created = setup(paragraph(text('Un programme lancé')));

    created.chain().setTextSelection({ from: 4, to: 13 }).toggleMark('mistake').run();
    created.chain().setTextSelection({ from: 4, to: 13 }).toggleMark('highlight').run();
    created
      .chain()
      .command(({ tr }) => insertCorrection(tr))
      .insertContent('Un processus.')
      .run();

    // toMatchObject : l'éditeur ajoute les attributs par défaut des paragraphes.
    expect(created.getJSON().content).toMatchObject([
      paragraph(text('Un '), text('programme', 'mistake', 'highlight'), text(' lancé')),
      { type: 'correction', content: [paragraph(text('Un processus.'))] },
    ]);
  });

  it('refuse de changer la réponse, dans son texte comme dans sa mise en forme', () => {
    const created = setup(paragraph(text('Réponse figée')));
    const before = created.getJSON();

    created.chain().setTextSelection(3).insertContent('X').run();
    created.chain().setTextSelection({ from: 1, to: 8 }).toggleMark('bold').run();
    created.chain().setTextSelection({ from: 1, to: 8 }).deleteSelection().run();

    expect(created.getJSON()).toEqual(before);
  });

  it('laisse recharger un contenu, et tout modifier une fois le verrou levé', () => {
    const created = setup(paragraph(text('Réponse figée')));

    created.commands.setContent(
      { type: 'doc', content: [paragraph(text('Autre réponse'))] },
      { emitUpdate: false },
    );
    expect(created.getText()).toBe('Autre réponse');

    setCorrecting(created.view, false);
    created.chain().setTextSelection(1).insertContent('X').run();
    expect(created.getText()).toBe('XAutre réponse');
  });
});
