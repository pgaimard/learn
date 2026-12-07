import { ClassMember } from './diagram';
import { classSize, classStereotype, memberText } from './class-geometry';

const PAY: ClassMember = {
  id: 'm',
  kind: 'operation',
  name: 'payer',
  visibility: 'public',
  type: 'boolean',
  parameters: [{ name: 'montant', type: 'float' }, { name: 'date' }],
};

describe('memberText', () => {
  it('écrit un attribut avec sa visibilité et son type', () => {
    const name: ClassMember = { id: 'a', kind: 'attribute', name: 'nom' };

    expect(memberText({ ...name, visibility: 'private', type: 'String' })).toBe('- nom : String');
    expect(memberText({ ...name, visibility: 'protected' })).toBe('# nom');
    expect(memberText(name)).toBe('nom');
  });

  it('écrit une opération avec ses paramètres et son type de retour', () => {
    expect(memberText(PAY)).toBe('+ payer(montant : float, date) : boolean');
    expect(memberText({ id: 'o', kind: 'operation', name: 'valider', visibility: 'package' })).toBe(
      '~ valider()',
    );
  });

  it('n’écrit que le nom d’une valeur d’énumération', () => {
    const value: ClassMember = { id: 'v', kind: 'attribute', name: 'LIVREE', visibility: 'public' };

    expect(memberText(value, 'enumeration')).toBe('LIVREE');
  });
});

describe('classSize', () => {
  it('grandit d’une ligne par membre et d’une ligne pour le stéréotype', () => {
    const empty = classSize('Commande');
    const one = classSize('Commande', [PAY]);

    expect(empty).toEqual({ width: 140, height: 60 });
    expect(one.height).toBe(empty.height + 20);
    expect(one.width).toBeGreaterThan(empty.width);
    expect(classSize('Payable', [], 'interface').height).toBe(80);
  });

  it('mesure une signature au plus près : espaces et ponctuation sont étroits', () => {
    const add: ClassMember = {
      id: 'm1',
      kind: 'operation',
      name: 'ajouter',
      visibility: 'public',
      parameters: [
        { name: 'article', type: 'Article' },
        { name: 'quantite', type: 'Integer' },
      ],
    };

    // À l'écran, cette signature de 48 caractères mesure 254 px en corps 13. L'API
    // (class-size) donne la même largeur.
    expect(classSize('Commande', [add]).width).toBe(320);
  });

  it('ne garde qu’un compartiment pour une énumération sans opération', () => {
    expect(classSize('Etat', [], 'enumeration').height).toBe(60);
    expect(classSize('Etat', [PAY], 'enumeration').height).toBe(100);
  });

  it('n’annonce que l’interface et l’énumération', () => {
    expect(classStereotype('interface')).toBe('«interface»');
    expect(classStereotype('abstract')).toBe('');
    expect(classStereotype(undefined)).toBe('');
  });
});
