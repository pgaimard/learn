import { markdownToContent } from '../import/markdown-to-content.js';
import {
  COLLAPSED_SLIDESHOW_LOSS,
  contentToMarkdown,
} from './content-to-markdown.js';

const SLIDESHOW = `> [!diaporama] Exécution d'une instruction
>
> ![État initial](images/etape-01.svg "Étape 1")
>
> Le compteur ordinal contient l'adresse.
>
> ![Lecture](images/etape-02.svg "Étape 2")
>
> La mémoire répond.
`;
const COURSE = `## 1. Processeur\n\nTexte.\n\n${SLIDESHOW}\nSuite.\n`;
const document = markdownToContent(COURSE).document;

describe('contentToMarkdown, diaporamas réduits', () => {
  it('rend le diaporama en entier quand rien n’est demandé', () => {
    expect(contentToMarkdown(document)).toEqual({
      markdown: COURSE,
      losses: [],
    });
  });

  it('le réduit à son titre et au nombre de ses étapes, et le signale', () => {
    const collapsed = contentToMarkdown(document, { collapseSlideshows: true });

    expect(collapsed.markdown).toBe(
      "## 1. Processeur\n\nTexte.\n\n> [!diaporama] Exécution d'une instruction\n>\n> (diaporama de 2 étapes, non rendu ici)\n\nSuite.\n",
    );
    expect(collapsed.losses).toEqual([COLLAPSED_SLIDESHOW_LOSS]);
  });

  it('ne signale rien quand le contenu n’a pas de diaporama', () => {
    const plain = markdownToContent('## 1. Titre\n\nTexte.\n').document;

    expect(
      contentToMarkdown(plain, { collapseSlideshows: true }).losses,
    ).toEqual([]);
  });

  it('donne un texte que l’écriture refuse : un diaporama réduit ne se réécrit pas', () => {
    const { markdown } = contentToMarkdown(document, {
      collapseSlideshows: true,
    });

    expect(markdownToContent(markdown).errors.join('\n')).toMatch(
      /un diaporama commence par une image|diaporama sans image/,
    );
  });
});
