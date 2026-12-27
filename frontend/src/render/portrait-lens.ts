// Reveal the original pixels of the same image or live model through the lens.
// The outer popover handles colour. Each intersecting portrait needs only its
// local mask position. Reuse filters across pointer moves and menu changes.
const mask = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 2 2%22%3E%3Ccircle cx=%221%22 cy=%221%22 r=%221%22 fill=%22white%22/%3E%3C/svg%3E';
const targets = ':is(#lobby, dialog[open]) :is(.portraitArt, #skinWall > img, .skinChoices img, .wardPrint, .wardModel canvas)';

function createFilter(index: number) {
  const base = document.getElementById('inkContours')!;
  const filter = base.cloneNode(true) as SVGFilterElement;
  filter.id = 'portraitLens' + index;
  filter.insertAdjacentHTML('beforeend',
    '<feImage href="' + mask + '" result="mask"/>' +
    '<feComposite in="SourceGraphic" in2="mask" operator="in" result="detail"/>' +
    '<feComposite in="detail" in2="lines" operator="over"/>');
  base.after(filter);
  return { filter, circle: filter.querySelector('feImage')!, target: undefined as HTMLElement | undefined };
}

export function portraitLens() {
  const pool: ReturnType<typeof createFilter>[] = [];
  let frame = 0;
  const dirty = () => { if (!frame) frame = requestAnimationFrame(paint); };
  const changes = new MutationObserver(dirty);
  let x = 0, y = 0, radius = 0;

  function paint() {
    frame = 0;
    const visible = [];
    for (const target of document.querySelectorAll<HTMLElement>(targets)) {
      const box = target.getBoundingClientRect();
      if (!box.width || !box.height || box.right < x - radius || box.left > x + radius ||
        box.bottom < y - radius || box.top > y + radius) continue;
      visible.push({target, left: x - box.left - radius, top: y - box.top - radius});
    }
    for (const [i, item] of pool.entries()) {
      if (item.target !== visible[i]?.target) {
        item.target?.style.removeProperty('--portrait-lens');
        item.target = undefined;
      }
    }
    for (const [i, {target, left, top}] of visible.entries()) {
      const item = pool[i] ??= createFilter(i);
      for (const [key, value] of Object.entries({x:left, y:top, width:2*radius, height:2*radius})) {
        if (item.circle.getAttribute(key) !== String(value)) item.circle.setAttribute(key, String(value));
      }
      if (item.target !== target) {
        item.target = target;
        target.style.setProperty('--portrait-lens', 'url(#' + item.filter.id + ')');
      }
    }
  }

  return {
    start() {
      for (const host of document.querySelectorAll('#lobby, dialog'))
        changes.observe(host, { childList:true, subtree:true, attributes:true, attributeFilter:['open', 'hidden'] });
      window.addEventListener('scroll', dirty, true);
      window.addEventListener('resize', dirty);
    },
    position(px: number, py: number, size: number) {
      x = px;
      y = py;
      radius = size;
      dirty();
    },
    stop() {
      changes.disconnect();
      window.removeEventListener('scroll', dirty, true);
      window.removeEventListener('resize', dirty);
      cancelAnimationFrame(frame);
      frame = 0;
      for (const item of pool.splice(0)) {
        item.target?.style.removeProperty('--portrait-lens');
        item.filter.remove();
      }
    },
  };
}
