import { lockPageScroll } from './page-scroll-lock';

describe('lockPageScroll', () => {
  afterEach(() => vi.restoreAllMocks());

  it('fige la page à son défilement, puis la remet où elle était', () => {
    const root = document.documentElement;
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(240);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);

    const unlock = lockPageScroll();
    expect(root.style.position).toBe('fixed');
    expect(root.style.top).toBe('-240px');

    unlock();
    expect(root.style.position).toBe('');
    expect(root.style.top).toBe('');
    expect(scrollTo).toHaveBeenCalledWith(0, 240);
  });
});
