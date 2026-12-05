import { getDocumentProxy, getResolvedPDFJS } from 'unpdf';

// Au-delà, les pages suivantes ne sont pas lues.
export const MAX_PDF_PAGES = 500;

export interface PdfText {
  text: string;
  pages: number;
  // Pages lues, quand le document en a plus que la limite.
  readPages: number;
}

// Texte d'un PDF, page par page. Un PDF scanné n'a pas de texte : le résultat est vide.
// Le fichier vient de l'extérieur : aucune police du système, aucun chargement annexe.
export async function pdfText(file: Buffer): Promise<PdfText> {
  const { VerbosityLevel } = await getResolvedPDFJS();
  const document = await getDocumentProxy(new Uint8Array(file), {
    useSystemFonts: false,
    useWorkerFetch: false,
    useWasm: false,
    disableFontFace: true,
    verbosity: VerbosityLevel.ERRORS,
  });
  try {
    const readPages = Math.min(document.numPages, MAX_PDF_PAGES);
    const pages: string[] = [];
    for (let number = 1; number <= readPages; number++) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) =>
          'str' in item ? `${item.str}${item.hasEOL ? '\n' : ''}` : '',
        )
        .join('')
        .trim();
      pages.push(text);
      page.cleanup();
    }
    return {
      text: pages.filter((page) => page !== '').join('\n\n'),
      pages: document.numPages,
      readPages,
    };
  } finally {
    await document.loadingTask.destroy();
  }
}
