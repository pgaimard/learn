// Fige la page derrière une fenêtre qui occupe l'écran : elle ne défile plus, et son
// défilement vaut zéro tant que la fenêtre est ouverte. La fonction rendue remet la page
// où elle était.
export function lockPageScroll(): () => void {
  const root = document.documentElement;
  const top = window.scrollY;
  const previous = root.style.cssText;
  root.style.position = 'fixed';
  root.style.top = `-${top}px`;
  root.style.width = '100%';
  return () => {
    root.style.cssText = previous;
    window.scrollTo(0, top);
  };
}
