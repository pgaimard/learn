import { Diagram } from './diagram';
import { woffToTtf } from './woff-to-ttf';

// Export d'un schéma en SVG et en PDF, sur fond clair, avec la police de l'application. Le
// dessin est celui de la lecture ; seules ses couleurs sont figées dans le thème clair.

const FONT_FAMILY = 'IBM Plex Sans';
const FONT_WEIGHTS = [400, 600] as const;
type FontWeight = (typeof FONT_WEIGHTS)[number];
const BACKGROUND = '#ffffff';
// Marge blanche gardée autour du dessin dans le fichier.
const MARGIN = 12;
// Attributs du dessin qui portent une couleur.
const COLOR_ATTRIBUTES = ['fill', 'stroke'];

// Adresse du fichier de la police de l'application, lue dans la feuille de style : son nom
// change à chaque construction. L'application ne charge que le jeu latin de la police.
function fontUrl(weight: FontWeight, format: 'woff' | 'woff2'): string | null {
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSFontFaceRule)) {
        continue;
      }
      const { style } = rule;
      const family = style.getPropertyValue('font-family').replace(/["']/g, '');
      const source = new RegExp(`url\\(["']?([^"')]+)["']?\\)\\s*format\\(["']${format}["']\\)`)
        .exec(style.getPropertyValue('src'))
        ?.at(1);
      if (
        family === FONT_FAMILY &&
        style.getPropertyValue('font-weight') === String(weight) &&
        style.getPropertyValue('font-style') === 'normal' &&
        source
      ) {
        return new URL(source, sheet.href ?? document.baseURI).href;
      }
    }
  }
  return null;
}

async function fontFile(weight: FontWeight, format: 'woff' | 'woff2'): Promise<ArrayBuffer | null> {
  const url = fontUrl(weight, format);
  const response = url ? await fetch(url) : null;
  return response?.ok ? response.arrayBuffer() : null;
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

// Remplace les variables de couleur du dessin par leur valeur dans le thème clair.
function fixColors(drawing: SVGSVGElement): void {
  const probe = document.createElement('span');
  // Le thème clair est imposé à cet élément seul : il sert à lire la valeur des variables.
  probe.style.cssText = 'color-scheme: light; position: absolute; visibility: hidden;';
  document.body.append(probe);
  for (const element of drawing.querySelectorAll('*')) {
    for (const attribute of COLOR_ATTRIBUTES) {
      const value = element.getAttribute(attribute);
      if (value?.includes('var(')) {
        probe.style.color = value;
        element.setAttribute(attribute, getComputedStyle(probe).color);
      }
    }
  }
  probe.remove();
}

// Élargit le cadre du dessin d'une marge, et pose un fond blanc dessous.
function frame(drawing: SVGSVGElement): void {
  const [left, top, width, height] = (drawing.getAttribute('viewBox') ?? '0 0 0 0')
    .split(' ')
    .map(Number);
  const box = {
    x: left - MARGIN,
    y: top - MARGIN,
    width: width + 2 * MARGIN,
    height: height + 2 * MARGIN,
  };
  drawing.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
  drawing.setAttribute('width', String(box.width));
  drawing.setAttribute('height', String(box.height));
  const background = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  for (const [name, value] of Object.entries({ ...box, fill: BACKGROUND })) {
    background.setAttribute(name, String(value));
  }
  drawing.prepend(background);
}

// Dessin du schéma prêt à quitter l'application : couleurs fixes, fond blanc.
async function lightDrawing(diagram: Diagram): Promise<SVGSVGElement> {
  const { renderDiagram } = await import('./diagram-renderer');
  const drawing = renderDiagram(diagram);
  drawing.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  fixColors(drawing);
  frame(drawing);
  return drawing;
}

// Déclare la police dans le SVG lui-même : le fichier s'affiche pareil sur un poste qui
// ne l'a pas.
async function embedFonts(drawing: SVGSVGElement): Promise<void> {
  const faces: string[] = [];
  for (const weight of FONT_WEIGHTS) {
    const file = await fontFile(weight, 'woff2');
    if (file) {
      const data = base64(new Uint8Array(file));
      faces.push(
        `@font-face{font-family:'${FONT_FAMILY}';font-weight:${weight};` +
          `src:url(data:font/woff2;base64,${data}) format('woff2');}`,
      );
    }
  }
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = faces.join('');
  drawing.prepend(style);
}

export async function diagramSvg(diagram: Diagram): Promise<Blob> {
  const drawing = await lightDrawing(diagram);
  await embedFonts(drawing);
  const text = new XMLSerializer().serializeToString(drawing);
  return new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${text}`], { type: 'image/svg+xml' });
}

// PDF vectoriel d'une page, à la taille du dessin. La bibliothèque PDF n'est chargée qu'ici.
export async function diagramPdf(diagram: Diagram): Promise<Blob> {
  const [{ jsPDF }, drawing] = await Promise.all([
    import('jspdf'),
    lightDrawing(diagram),
    import('svg2pdf.js'),
  ]);
  const width = Number(drawing.getAttribute('width'));
  const height = Number(drawing.getAttribute('height'));
  const pdf = new jsPDF({
    unit: 'pt',
    format: [width, height],
    orientation: width >= height ? 'landscape' : 'portrait',
  });
  for (const weight of FONT_WEIGHTS) {
    const file = await fontFile(weight, 'woff');
    if (file) {
      const name = `plex-${weight}.ttf`;
      pdf.addFileToVFS(name, base64(await woffToTtf(file)));
      pdf.addFont(name, FONT_FAMILY, 'normal', weight);
    }
  }
  await pdf.svg(drawing, { x: 0, y: 0, width, height });
  return pdf.output('blob');
}

// Nom de fichier tiré de la légende du schéma : sans accents, ni espaces, ni ponctuation.
export function exportName(caption: string): string {
  const slug = caption
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'schema';
}

export type ExportFormat = 'svg' | 'pdf';

// Produit le fichier du schéma dans le format demandé et le fait télécharger.
export async function exportDiagram(
  diagram: Diagram,
  caption: string,
  format: ExportFormat,
): Promise<void> {
  const blob = format === 'svg' ? await diagramSvg(diagram) : await diagramPdf(diagram);
  download(blob, `${exportName(caption)}.${format}`);
}

function download(blob: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
