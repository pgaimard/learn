import { toDisplayedGroups } from './search-groups';
import { SearchResults } from './search.service';

const EMPTY = { total: 0, items: [] };

describe('toDisplayedGroups', () => {
  it('ne garde que les groupes qui ont des résultats', () => {
    expect(
      toDisplayedGroups({
        courses: EMPTY,
        definitions: EMPTY,
        acronyms: EMPTY,
        files: EMPTY,
        tools: EMPTY,
        commands: EMPTY,
      }),
    ).toEqual([]);
  });

  it('donne à chaque résultat son lien et sa précision', () => {
    const results: SearchResults = {
      courses: {
        total: 34,
        items: [{ id: 7, title: 'La mémoire', ueCode: 'UTC502', excerpt: [] }],
      },
      definitions: {
        total: 1,
        items: [{ id: 2, label: 'Pagination', ueCode: 'UTC502', expandedForm: null, excerpt: [] }],
      },
      acronyms: {
        total: 1,
        items: [
          {
            id: 3,
            label: 'MMU',
            ueCode: 'UTC502',
            expandedForm: 'Memory Management Unit',
            excerpt: [],
          },
        ],
      },
      files: EMPTY,
      tools: EMPTY,
      commands: EMPTY,
    };

    expect(toDisplayedGroups(results)).toEqual([
      {
        title: 'Cours',
        total: 34,
        results: [
          {
            link: ['/ue', 'UTC502', 'cours', 7],
            title: 'La mémoire',
            detail: 'UTC502',
            excerpt: [],
          },
        ],
      },
      {
        title: 'Définitions',
        total: 1,
        results: [
          {
            link: ['/ue', 'UTC502', 'termes', 2],
            title: 'Pagination',
            detail: 'UTC502',
            excerpt: [],
          },
        ],
      },
      {
        title: 'Acronymes',
        total: 1,
        results: [
          {
            link: ['/ue', 'UTC502', 'termes', 3],
            title: 'MMU',
            detail: 'UTC502 · Memory Management Unit',
            excerpt: [],
          },
        ],
      },
    ]);
  });

  it('mène un fichier à son dossier dans l’onglet des fichiers', () => {
    const file = {
      id: 9,
      name: 'TD3.pdf',
      ueCode: 'UTC502',
      courseId: null,
      courseTitle: null,
      courseFolderId: null,
      excerpt: [],
    };

    const [group] = toDisplayedGroups({
      courses: EMPTY,
      definitions: EMPTY,
      acronyms: EMPTY,
      files: {
        total: 2,
        items: [
          { ...file, folderId: 4, folderName: 'TD' },
          { ...file, id: 10, folderId: null, folderName: null },
        ],
      },
      tools: EMPTY,
      commands: EMPTY,
    });

    expect(group.title).toBe('Fichiers');
    expect(group.total).toBe(2);
  });

  it('mène le fichier d’un cours à l’onglet Fichiers de ce cours', () => {
    const file = {
      id: 9,
      name: 'TD3.pdf',
      ueCode: 'UTC502',
      courseId: 7,
      courseTitle: 'Les processus',
      courseFolderId: 20,
      excerpt: [],
    };

    const [group] = toDisplayedGroups({
      courses: EMPTY,
      definitions: EMPTY,
      acronyms: EMPTY,
      files: {
        total: 2,
        items: [
          // À la racine du cours, puis dans un de ses sous-dossiers.
          { ...file, folderId: 20, folderName: 'Les processus' },
          { ...file, id: 10, folderId: 21, folderName: 'TD' },
        ],
      },
      tools: EMPTY,
      commands: EMPTY,
    });

    expect(group.results).toEqual([
      {
        link: ['/ue', 'UTC502', 'cours', 7],
        queryParams: { vue: 'fichiers' },
        title: 'TD3.pdf',
        detail: 'UTC502 › Les processus',
        excerpt: [],
      },
      {
        link: ['/ue', 'UTC502', 'cours', 7],
        queryParams: { vue: 'fichiers', dossier: 21 },
        title: 'TD3.pdf',
        detail: 'UTC502 › Les processus › TD',
        excerpt: [],
      },
    ]);
  });

  it('garde un fichier de l’UE dans les fichiers de l’UE', () => {
    const file = {
      id: 9,
      name: 'TD3.pdf',
      ueCode: 'UTC502',
      courseId: null,
      courseTitle: null,
      courseFolderId: null,
      excerpt: [],
    };
    const [group] = toDisplayedGroups({
      courses: EMPTY,
      definitions: EMPTY,
      acronyms: EMPTY,
      files: {
        total: 2,
        items: [
          { ...file, folderId: 4, folderName: 'TD' },
          { ...file, id: 10, folderId: null, folderName: null },
        ],
      },
      tools: EMPTY,
      commands: EMPTY,
    });

    expect(group.results).toEqual([
      {
        link: ['/ue', 'UTC502'],
        queryParams: { onglet: 'fichiers', dossier: 4 },
        title: 'TD3.pdf',
        detail: 'UTC502 › TD',
        excerpt: [],
      },
      {
        link: ['/ue', 'UTC502'],
        queryParams: { onglet: 'fichiers' },
        title: 'TD3.pdf',
        detail: 'UTC502',
        excerpt: [],
      },
    ]);
  });

  it('ouvre un outil trouvé, et une commande trouvée dépliée dans son outil', () => {
    const groups = toDisplayedGroups({
      courses: EMPTY,
      definitions: EMPTY,
      acronyms: EMPTY,
      files: EMPTY,
      tools: { total: 1, items: [{ id: 3, name: 'Cisco IOS', excerpt: [] }] },
      commands: {
        total: 1,
        items: [{ id: 8, name: 'ping', toolId: 3, toolName: 'Cisco IOS', excerpt: [] }],
      },
    });

    expect(groups.map((group) => group.title)).toEqual(['Outils', 'Commandes']);
    expect(groups[0].results[0]).toMatchObject({ link: ['/outils', 3], title: 'Cisco IOS' });
    expect(groups[1].results[0]).toEqual({
      link: ['/outils', 3],
      queryParams: { volet: 'commandes', commande: 8 },
      title: 'ping',
      detail: 'Cisco IOS',
      excerpt: [],
    });
  });
});
