import { Graph } from '@maxgraph/core';
import { Diagram } from './diagram';
import { createGraph, drawDiagram } from './diagram-graph';

// Dessine un schéma avec la bibliothèque de dessin. Ce fichier est le seul qui la charge
// pour l'affichage : il s'importe à la demande, quand un contenu porte un schéma.

// Marge gardée autour du dessin, pour que les traits du bord ne soient pas rognés.
const MARGIN = 4;

// Garde du dessin ce qui se voit : la bibliothèque y ajoute des tracés invisibles, qui ne
// servent qu'à la souris.
function staticDrawing(graph: Graph, source: SVGSVGElement): SVGSVGElement {
  const bounds = graph.getGraphBounds();
  const width = Math.ceil(bounds.width) + 2 * MARGIN;
  const height = Math.ceil(bounds.height) + 2 * MARGIN;
  const drawing = source.cloneNode(true) as SVGSVGElement;
  for (const hidden of drawing.querySelectorAll('[visibility="hidden"]')) {
    hidden.remove();
  }
  for (const element of drawing.querySelectorAll('[pointer-events], [style]')) {
    element.removeAttribute('pointer-events');
    element.removeAttribute('style');
  }
  drawing.removeAttribute('style');
  drawing.setAttribute(
    'viewBox',
    `${Math.floor(bounds.x) - MARGIN} ${Math.floor(bounds.y) - MARGIN} ${width} ${height}`,
  );
  drawing.setAttribute('width', String(width));
  drawing.setAttribute('height', String(height));
  return drawing;
}

// Rend le dessin d'un schéma, sans interaction. Ses couleurs sont des variables de la
// feuille de style : il suit le thème de la page où il est placé.
export function renderDiagram(diagram: Diagram): SVGSVGElement {
  // La bibliothèque mesure les textes : elle a besoin d'un conteneur dans la page.
  const stage = document.createElement('div');
  stage.style.cssText = 'position:absolute;left:-10000px;top:0;width:10px;height:10px;';
  document.body.append(stage);
  const graph = createGraph(stage);
  try {
    drawDiagram(graph, diagram);
    const source = stage.querySelector('svg');
    if (!source) {
      throw new Error('La bibliothèque de dessin n’a rien rendu.');
    }
    return staticDrawing(graph, source);
  } finally {
    graph.destroy();
    stage.remove();
  }
}
