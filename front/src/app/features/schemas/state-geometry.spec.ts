import { activityLines, stateSize } from './state-geometry';

describe('activityLines', () => {
  it('écrit les activités dans l’ordre de la notation, sans celles qui manquent', () => {
    expect(activityLines({ exit: 'notifier', entry: 'réserver' })).toEqual([
      'entry / réserver',
      'exit / notifier',
    ]);
    expect(activityLines()).toEqual([]);
  });
});

describe('stateSize', () => {
  it('garde la taille minimale d’un état sans activité', () => {
    expect(stateSize('Ouvert')).toEqual({ width: 120, height: 50 });
  });

  it('grandit d’une ligne par activité', () => {
    const one = stateSize('Ouvert', { entry: 'a' });
    const three = stateSize('Ouvert', { entry: 'a', do: 'b', exit: 'c' });

    expect(one.height).toBe(70);
    expect(three.height - one.height).toBe(40);
  });

  it('s’élargit pour l’activité la plus longue', () => {
    const wide = stateSize('Ouvert', { do: 'emballer les articles de la commande' });

    expect(wide.width).toBeGreaterThan(stateSize('Ouvert', { do: 'emballer' }).width);
  });
});
