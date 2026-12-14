// WebView2 runs the short entrance and split animations. Live bars use CSS
// transitions so an unchanged band has no per-frame JavaScript work.
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const outExpo = 'cubic-bezier(0.16, 1, 0.3, 1)';

export function arrive(node: HTMLElement, { y = -10, delay = 0 } = {}) {
  if (reducedMotion()) return;
  node.animate(
    [{ opacity: 0, transform: 'translateY(' + y + 'px)' }, { opacity: 1, transform: 'translateY(0)' }],
    { duration: 560, delay, easing: outExpo, fill: 'backwards' },
  );
}

export function openRow(node: HTMLElement, height = 38) {
  if (reducedMotion()) return;
  const entry = node.animate(
    [{ height: '0px', opacity: 0, overflow: 'hidden' }, { height: height + 'px', opacity: 1, overflow: 'hidden' }],
    { duration: 520, easing: outExpo },
  );
  return { destroy: () => entry.cancel() };
}

// Keep the two-stage outro so the content fades before its row collapses.
export function closeRow(node: HTMLElement, { height = 38 }: { height?: number } = {}) {
  node.style.overflow = 'hidden';
  return {
    duration: reducedMotion() ? 0 : 340,
    tick: (t: number) => {
      node.style.height = `${Math.min(1, t * 2) * height}px`;
      node.style.opacity = `${Math.max(0, 2 * t - 1)}`;
    },
  };
}
