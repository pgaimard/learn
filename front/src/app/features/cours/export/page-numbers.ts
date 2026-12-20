// Pages d'un cours du document : celle où il commence, puis celle de chacun de ses titres.
export interface ChapterPages {
  first: number;
  headings: number[];
}

// Numéros de page des titres d'un document à imprimer. Chrome ne sait pas les écrire lui-même
// dans une table des matières. Le document est donc disposé un instant en colonnes de la taille
// d'une page : le navigateur les remplit avec les règles de coupure de l'impression, et la colonne
// d'un titre est sa page.
export function chapterPages(sheet: HTMLElement): ChapterPages[] {
  sheet.classList.add('is-paginated');
  // La largeur exacte, et non clientWidth : arrondie, elle décale d'une page après 65 pages.
  const { left, width } = sheet.getBoundingClientRect();
  const pageOf = (element: Element): number =>
    pageAt(element.getBoundingClientRect().left - left, width);
  const pages = Array.from(sheet.querySelectorAll('.chapter'), (chapter) => ({
    first: pageOf(chapter.querySelector('.chapter-title') ?? chapter),
    headings: Array.from(chapter.querySelectorAll('.course-content :is(h2, h3, h4, h5)'), pageOf),
  }));
  sheet.classList.remove('is-paginated');
  return pages;
}

// Page qui se trouve à cette distance du bord gauche. Une fraction de pixel d'arrondi ne doit pas
// renvoyer un titre à la page précédente.
export function pageAt(distance: number, pageWidth: number): number {
  return Math.floor((distance + 1) / pageWidth) + 1;
}

// Attend que les images et les schémas soient dessinés : avant, leur hauteur n'est pas connue.
export async function drawn(sheet: HTMLElement): Promise<void> {
  const images = Array.from(sheet.querySelectorAll('img'));
  await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
  while (sheet.querySelector('[data-state="loading"]')) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await document.fonts.ready;
}
