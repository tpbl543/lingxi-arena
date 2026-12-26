import { showHero } from './handbook';
import { players } from './portraits';

type BoardEntry = { name: string; power: number; mute?: { active: boolean; toggle(): void } };
type Hold = { id: number; x: number; y: number; timer: number };
const inspectTarget = '[data-inspect]';
const nativeMenu = 'input, textarea, select, [contenteditable], a[href], .gameAddress, .groupInvite strong, .readerDetail';
const popup = document.createElement('dialog');
popup.id = 'heroInspect';
popup.addEventListener('click', event => {
  if (event.target !== popup) return;
  const rect = popup.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)
    popup.close();
});
popup.addEventListener('close', () => {
  if (!popup.open) popup.replaceChildren();
});

export function closeInspect() {
  if (popup.open) popup.close();
}

export function bindInspect(moves: (p: number) => string, board: (slot: number) => BoardEntry | undefined) {
  document.body.append(popup);
  function inspect(power: number) {
    const card = players.find(hero => hero.p === power);
    if (!card) return;
    popup.className = 'inspectSheet';
    popup.removeAttribute('style');
    popup.setAttribute('aria-label', card.alias + ' · 角色图鉴');
    showHero(popup, card, moves(power), '返回', closeInspect, true);
    if (!popup.open) popup.showModal();
    popup.scrollTop = 0;
  }
  function action(label: string, run: () => void) {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = run;
    popup.append(button);
  }
  function playerMenu(entry: BoardEntry, x: number, y: number) {
    popup.className = 'inspectActions';
    popup.setAttribute('aria-label', '选手操作');
    const title = document.createElement('strong');
    title.textContent = entry.name;
    popup.replaceChildren(title);
    action('查看角色图鉴', () => inspect(entry.power));
    const mute = entry.mute;
    if (mute) action(mute.active ? '取消屏蔽发言' : '本局屏蔽发言', () => {
      mute.toggle();
      closeInspect();
    });
    popup.showModal();
    popup.style.left = Math.max(6, Math.min(x, innerWidth - popup.offsetWidth - 8)) + 'px';
    popup.style.top = Math.max(6, Math.min(y, innerHeight - popup.offsetHeight - 8)) + 'px';
  }
  let hold: Hold | undefined;
  let suppressTap = false;
  function cancel() {
    if (hold) clearTimeout(hold.timer);
    hold = undefined;
  }
  document.addEventListener('contextmenu', event => {
    if (!(event.target instanceof Element) || event.target.closest(nativeMenu)) return;
    event.preventDefault();
    if (popup.open || hold || ('pointerType' in event && event.pointerType === 'touch')) return;
    const row = event.target.closest<HTMLElement>('#liveRows [data-slot]');
    if (row) {
      const entry = board(Number(row.dataset.slot));
      if (entry) playerMenu(entry, event.clientX, event.clientY);
      return;
    }
    const card = event.target.closest<HTMLElement>(inspectTarget);
    if (card) inspect(Number(card.dataset.inspect));
  }, true);
  document.addEventListener('pointerdown', event => {
    cancel();
    suppressTap = false;
    if (!event.isPrimary || event.pointerType !== 'touch' || popup.open || !(event.target instanceof Element)) return;
    const card = event.target.closest<HTMLElement>(inspectTarget);
    if (!card) return;
    const power = card.dataset.inspect;
    const x = event.clientX, y = event.clientY;
    hold = { id: event.pointerId, x, y, timer: window.setTimeout(() => {
      hold = undefined;
      // A room update may have replaced a seat or removed a takeover option during the hold.
      const current = document.elementFromPoint(x, y)?.closest<HTMLElement>(inspectTarget);
      if (!current || current.dataset.inspect !== power) return;
      suppressTap = true;
      inspect(Number(power));
    }, 480) };
  }, true);
  document.addEventListener('pointermove', event => {
    if (hold?.id === event.pointerId && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > 10) cancel();
  }, {capture:true, passive:true});
  for (const name of ['pointerup', 'pointercancel', 'scroll', 'visibilitychange'])
    document.addEventListener(name, cancel, true);
  window.addEventListener('blur', cancel);
  document.addEventListener('click', event => {
    if (!suppressTap || !event.detail) return;
    suppressTap = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}
