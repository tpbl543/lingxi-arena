import { rankedMode } from '../../../shared/modes';
import { practiceCityColor } from './city-team';
import type { Battle } from '../../../shared/battle';
import type { Config } from '../../../shared/protocol';
import { players, skinCard, fillCanvas } from '../portraits';
import { modeTitle } from '../lobby';
import './lineup.css';
import { frameArt, tint as applyInk } from './regalia';
import { titles, type Look } from '../../../shared/festival';
import { stage, trim, outfit } from './mastery';
import { crest, series } from './honors';
import type { DuelRound } from '../duel-series';
import { tier, feats, titleOf } from '../../../shared/career';

const colors = ['#6dbfff', '#ff7c87', '#c69aff'];
export function portrait(p: number | null, name: string, color?: string, look?: Look) {
  const card = players.find((c) => c.p === p);
  const face = document.createElement('div');
  face.className = 'playerFace';
  face.style.setProperty('--side', color || card?.color || '#a6acbf');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 160;
  if (card) fillCanvas(canvas, skinCard(card,look?.skin), true);
  const label = document.createElement('span');
  label.textContent = name;
  face.title = [name, card?.alias].filter(Boolean).join(' · ');
  face.append(canvas, label);
  applyInk(label, look);
  if (look?.frame) {
    const ring = document.createElement('i');
    ring.className = 'ringArt';
    ring.innerHTML = frameArt(look.frame);
    face.classList.add('decorated');
    face.prepend(ring);
  }
  return face;
}

// Wait for the first authoritative frame before displaying AI picks.
let shown: Battle | undefined;
let introTimer: number | undefined;
let activeIntro: HTMLElement | undefined;
let faces: HTMLElement[] = [];
let watched: HTMLElement | undefined;
export function watchFace(slot?: number) {
  const face = slot === undefined ? undefined : faces[slot];
  if (watched === face) return;
  watched?.classList.remove('watching');
  face?.classList.add('watching');
  watched = face;
}
export function dismissLineup() {
  if (!activeIntro) return;
  clearTimeout(introTimer);
  activeIntro.hidden = true;
  activeIntro = undefined;
}
export function resetLineup() {
  dismissLineup();
  shown = undefined;
  watchFace();
  faces = [];
  document.getElementById('matchIntro')!.replaceChildren();
  document.getElementById('battleLine')!.replaceChildren();
}

function build(b: Battle, config?: Config, round?: DuelRound) {
  const bar = document.getElementById('battleLine')!;
  const intro = document.getElementById('matchIntro')!;
  const spectating = document.getElementById('game')?.classList.contains('spectating');
  // Spectators and recoveries already in combat must see the field immediately.
  const opening = !spectating && !b.time && !(b.round > 1);
  const versus = b.teamGame || b.mode === 'duel';
  const groups = Array.from({ length: b.freight ? 3 : versus ? 2 : 1 }, () => document.createElement('div'));
  const strip = document.createElement('div');
  strip.className = 'lineupStrip';
  strip.dataset.mode = b.mode;
  // Duel scores always show the local seat first. Keep both portrait rows in that order.
  const side = (team: number) => (b.mode === 'duel' ? Number(team !== b.me.team) : versus ? team : 0);
  strip.style.setProperty('--slots', String(b.fighters.length));
  for (const [index, group] of groups.entries()) {
    if (index) {
      const vs = document.createElement('i');
      vs.className = 'lineupVs';
      vs.textContent = 'VS';
      strip.append(vs);
    }
    group.className = 'lineupTeam';
    strip.append(group);
  }
  const ordered = b.fighters.slice().sort((a, z) => side(a.team) - side(z.team));
  for (const f of ordered) {
    const card = players.find((c) => c.p === f.p);
    const seat = config?.seats[f.id];
    const costume = b.caseFile ? undefined : outfit(b, f.id);
    const slot = 'P' + (f.id + 1);
    const name = b.caseFile ? slot : seat?.name || costume?.name || (f.human ? slot : 'AI ' + (f.id + 1));
    const sideColor = practiceCityColor(b, f);
    const tint = sideColor ?? (versus ? colors[f.team] : card?.color);
    const look = sideColor && costume?.look ? { ...costume.look, ink: 0 } : costume?.look;
    const face = portrait(f.p, name, tint, look);
    const level = b.caseFile ? 1 : stage(b, f);
    trim(face, level, f.p, card?.color || f.color,b.caseFile?0:f.skin??0);
    face.classList.toggle('mine', f === b.me && !spectating);
    if (versus && bar.lastElementChild && bar.lastElementChild.getAttribute('data-team') !== String(f.team))
      face.classList.add('newSide');
    face.dataset.team = String(f.team);
    faces[f.id] = face;
    bar.append(face);
    if (!opening) continue;
    const banner = portrait(f.p, name, tint, look);
    if (sideColor) banner.style.color = sideColor;
    if (f === b.me && !spectating) {
      banner.classList.add('mine');
      const marker = document.createElement('b');
      marker.className = 'ownSeat';
      marker.textContent = '我';
      banner.append(marker);
    }
    if ((costume?.crystals ?? 0) >= 420) banner.classList.add('starArrival');
    trim(banner, level, f.p, card?.color || f.color,b.caseFile?0:f.skin??0);
    const caption = document.createElement('small');
    caption.className = 'heroName';
    caption.textContent = card?.alias || card?.ability || f.name;
    banner.append(caption);
    if (costume?.look?.title) {
      const title = document.createElement('small');
      title.className = 'gilt';
      title.textContent = titles[costume.look.title];
      banner.append(title);
    }
    if (!b.caseFile && seat?.points != null && Number.isSafeInteger(seat.points) && seat.points >= 0) {
      const honors = document.createElement('small');
      honors.className = 'lineHonor';
      if (rankedMode(b.mode)) {
        honors.innerHTML = crest(seat.points);
        honors.append(tier(seat.points) + ' · ');
      }
      honors.append(seat.feat ? feats[f.p][0] : titleOf(level));
      banner.append(honors);
    }
    groups[side(f.team)].append(banner);
  }
  const hasSeries = b.mode === 'duel' && (round || config?.duelScore) && !config?.seats.some(s => s?.takeover);
  if (hasSeries) {
    const scoreboard = series(config, b.me.id, round);
    bar.insertBefore(scoreboard, bar.lastElementChild);
  }
  if (!opening) return;
  const heading = document.createElement('h2');
  heading.textContent = modeTitle(b.mode, b.size);
  intro.replaceChildren(heading, strip);
  if (hasSeries) intro.append(series(config, b.me.id, round));
  intro.hidden = false;
  activeIntro = intro;
  // Follow the actual animation timeline, even when the first paint takes a while.
  const animation = intro.getAnimations()[0];
  const finish = () => { if (shown === b) dismissLineup(); };
  if (animation) void animation.finished.then(finish, finish);
  else introTimer = window.setTimeout(finish, 1800); // Static roster with reduced motion.
}
export function updateLineup(b: Battle, config?: Config, round?: DuelRound) {
  if (shown !== b) {
    shown = b;
    build(b, config, round);
  }
  for (const f of b.fighters) {
    const face = faces[f.id];
    face.classList.toggle('out', !!f.dead);
    face.classList.toggle('down', !!b.caseFile?.down[f.id]);
  }
}
