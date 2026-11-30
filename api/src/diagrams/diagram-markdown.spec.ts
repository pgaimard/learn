import { Diagram } from './diagram.js';
import {
  captionOf,
  diagramFromMarkdown,
  diagramToMarkdown,
  isDiagramFence,
} from './diagram-markdown.js';

const DIAGRAM: Diagram = {
  version: 1,
  mode: 'free',
  nodes: [
    {
      id: 'a',
      shape: 'rectangle',
      x: 0,
      y: 0,
      width: 120,
      height: 60,
      text: 'Client',
    },
    {
      id: 'b',
      shape: 'cylinder',
      x: 300,
      y: 0,
      width: 100,
      height: 80,
      text: 'Base',
    },
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b', label: 'lit' }],
};

function body(lines: string[]): string {
  return lines.slice(1, -1).join('\n');
}

describe('notation Markdown d’un schéma', () => {
  it('reconnaît un bloc de code « schema », avec ou sans légende', () => {
    expect(isDiagramFence('schema')).toBe(true);
    expect(isDiagramFence(' schema Figure 1 : le réseau')).toBe(true);
    expect(isDiagramFence('schematic')).toBe(false);
    expect(isDiagramFence('json')).toBe(false);
    expect(captionOf('schema Figure 1 : le réseau ')).toBe(
      'Figure 1 : le réseau',
    );
    expect(captionOf('schema')).toBe('');
  });

  it('écrit la légende sur la ligne d’ouverture et un élément par ligne', () => {
    const lines = diagramToMarkdown(DIAGRAM, 'Figure 1 : accès à la base');

    expect(lines[0]).toBe('```schema Figure 1 : accès à la base');
    expect(lines.at(-1)).toBe('```');
    expect(lines.filter((line) => line.includes('"shape"'))).toHaveLength(2);
    expect(lines.join('\n')).toContain('"edges": [\n    {"id":"ab"');
  });

  it('garde la légende sur une ligne, sans accent grave', () => {
    const [opening] = diagramToMarkdown(
      DIAGRAM,
      'Le mot `clé`\nsur deux lignes',
    );

    expect(opening).toBe('```schema Le mot clé sur deux lignes');
  });

  it('relit à l’identique un schéma qu’elle a écrit', () => {
    const parsed = diagramFromMarkdown(body(diagramToMarkdown(DIAGRAM, '')));

    expect(parsed.diagram).toEqual(DIAGRAM);
  });

  it('écrit un schéma vide sur des listes vides', () => {
    const empty: Diagram = { version: 1, mode: 'free', nodes: [], edges: [] };

    expect(
      diagramFromMarkdown(body(diagramToMarkdown(empty, ''))).diagram,
    ).toEqual(empty);
  });

  it('place les formes d’une ébauche sans positions', () => {
    const parsed = diagramFromMarkdown(
      JSON.stringify({
        version: 1,
        mode: 'free',
        nodes: [
          { id: 'a', shape: 'rectangle', text: 'Client' },
          { id: 'b', shape: 'rectangle', text: 'Serveur' },
        ],
        edges: [{ id: 'ab', source: 'a', target: 'b' }],
      }),
    );

    expect(parsed.diagram?.nodes.map((node) => typeof node.x)).toEqual([
      'number',
      'number',
    ]);
    expect(parsed.diagram?.nodes[0].x).toBeLessThan(
      parsed.diagram?.nodes[1].x ?? 0,
    );
  });

  it('refuse un texte qui n’est pas du JSON', () => {
    expect(diagramFromMarkdown('{ nodes: [').errors).toEqual([
      'le schéma n’est pas un JSON valide.',
    ]);
  });

  it('rend les refus de la liste blanche', () => {
    const parsed = diagramFromMarkdown(
      JSON.stringify({
        version: 1,
        mode: 'free',
        nodes: [{ id: 'a', shape: 'étoile' }],
        edges: [],
      }),
    );

    expect(parsed.errors).toEqual([
      'Valeur non autorisée pour « shape » sur la forme « a ».',
    ]);
  });
});
