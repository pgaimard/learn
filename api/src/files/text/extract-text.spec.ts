import { createPdf } from '../../../test/create-pdf.js';
import { createZip } from '../../../test/create-zip.js';
import { extractText } from './extract-text.js';

const DOCX = createZip({
  'word/document.xml':
    '<w:document><w:body><w:p><w:r><w:t>Cahier des charges</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t xml:space="preserve">Stock &amp; ventes </w:t></w:r><w:r><w:t>&#233;t&#xE9;</w:t></w:r></w:p>' +
    '</w:body></w:document>',
  'word/styles.xml': '<w:styles><w:t>ignoré</w:t></w:styles>',
});

const PPTX = createZip({
  'ppt/slides/slide10.xml':
    '<p:sld><a:p><a:r><a:t>Dixième</a:t></a:r></a:p></p:sld>',
  'ppt/slides/slide2.xml':
    '<p:sld><a:p><a:r><a:t>Deuxième</a:t></a:r></a:p></p:sld>',
  'ppt/slides/slide1.xml':
    '<p:sld><a:p><a:r><a:t>Titre</a:t></a:r></a:p><a:p><a:r><a:t>Sous-titre</a:t></a:r></a:p></p:sld>',
});

const XLSX = createZip({
  'xl/sharedStrings.xml':
    '<sst><si><t>Article</t></si><si><r><t>Qua</t></r><r><t>ntité</t></r></si></sst>',
  'xl/worksheets/sheet1.xml':
    '<worksheet><sheetData>' +
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
    '<row r="2"><c r="A2" t="inlineStr"><is><t>Vis</t></is></c><c r="B2"><v>42</v></c><c r="C2"/></row>' +
    '</sheetData></worksheet>',
});

const ODT = createZip({
  'content.xml':
    '<office:document-content><text:h>Besoin</text:h><text:p>Suivre le<text:s/>stock</text:p></office:document-content>',
});

async function textOf(name: string, file: Buffer | string): Promise<string> {
  const extracted = await extractText(name, Buffer.from(file));
  if (!extracted.readable) {
    throw new Error(extracted.reason);
  }
  return extracted.text;
}

async function refusalOf(name: string, file: Buffer | string): Promise<string> {
  const extracted = await extractText(name, Buffer.from(file));
  return extracted.readable ? '' : extracted.reason;
}

describe('extractText', () => {
  it('rend un fichier texte tel quel, quelle que soit la casse de l’extension', async () => {
    expect(await textOf('Notes.TXT', 'Réunion du 12\nPoints ouverts')).toBe(
      'Réunion du 12\nPoints ouverts',
    );
  });

  it('refuse un binaire sous une extension de texte', async () => {
    expect(await refusalOf('notes.txt', Buffer.from([65, 0, 66]))).toBe(
      'Ce fichier n’est pas un fichier texte.',
    );
  });

  it('lit le texte d’un document Word, paragraphe par paragraphe', async () => {
    expect(await textOf('cahier.docx', DOCX)).toBe(
      'Cahier des charges\nStock & ventes été',
    );
  });

  it('lit un diaporama PowerPoint dans l’ordre de ses diapositives', async () => {
    expect(await textOf('revue.pptx', PPTX)).toBe(
      'Diapositive 1\nTitre\nSous-titre\n\nDiapositive 2\nDeuxième\n\nDiapositive 3\nDixième',
    );
  });

  it('lit un classeur Excel, cellules séparées par des tabulations', async () => {
    expect(await textOf('stock.xlsx', XLSX)).toBe(
      'Feuille 1\nArticle\tQuantité\nVis\t42',
    );
  });

  it('lit un document OpenDocument', async () => {
    expect(await textOf('besoin.odt', ODT)).toBe('Besoin\nSuivre le stock');
  });

  it('lit le texte d’un PDF', async () => {
    expect(await textOf('contrat.pdf', createPdf('Bonjour le stock'))).toBe(
      'Bonjour le stock',
    );
  });

  it('refuse un PDF sans texte, un fichier abîmé, un format ancien ou inconnu', async () => {
    expect(await refusalOf('scan.pdf', createPdf(''))).toContain(
      'ne contient pas de texte',
    );
    expect(await refusalOf('faux.pdf', 'pas un PDF')).toBe(
      'Ce fichier est illisible ou abîmé.',
    );
    expect(await refusalOf('faux.docx', 'pas une archive')).toBe(
      'Ce fichier est illisible ou abîmé.',
    );
    expect(
      await refusalOf('vide.docx', createZip({ 'autre.xml': '<a/>' })),
    ).toBe('Ce document ne contient pas de texte.');
    expect(await refusalOf('ancien.doc', 'x')).toContain('.doc n’est pas lu');
    expect(await refusalOf('photo.png', 'x')).toContain('.png');
    expect(await refusalOf('LISEZMOI', 'x')).toContain('pas d’extension');
  });
});
