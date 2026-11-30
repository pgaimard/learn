import { exportName } from './diagram-export';

describe('exportName', () => {
  it('tire le nom du fichier de la légende, sans accents ni ponctuation', () => {
    expect(exportName('Figure 1 : états d’un processus')).toBe('figure-1-etats-d-un-processus');
  });

  it('donne un nom par défaut à un schéma sans légende', () => {
    expect(exportName('')).toBe('schema');
    expect(exportName(' … ')).toBe('schema');
  });

  it('limite la longueur du nom', () => {
    expect(exportName('a'.repeat(200))).toHaveLength(60);
  });
});
