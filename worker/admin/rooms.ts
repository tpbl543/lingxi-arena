import type { GameHeartbeat } from '../../shared/cloud';
import { modeNames } from '../../shared/modes';

type Room = GameHeartbeat['rooms'][number] & {server?:string};

function label(text: string, style = '') {
  const span = document.createElement('span');
  span.textContent = text;
  span.className = style;
  return span;
}

export function renderRooms(container: HTMLElement, rooms: Room[], kick: (id: number, name: string) => void) {
  const existing = new Map(Array.from(container.querySelectorAll('details'), (el) => [el.dataset.code, el]));
  if (!rooms.length) {
    container.textContent = '暂无在线对局';
    return;
  }
  if (!existing.size) container.replaceChildren();
  for (const room of rooms) {
    const { code, players, seconds, ...info } = room;
    const item = existing.get(code) ?? document.createElement('details');
    existing.delete(code);
    if (!item.isConnected) {
      item.dataset.code = code;
      item.append(
        document.createElement('summary'),
        document.createElement('div'),
        document.createElement('div'),
      );
      container.append(item);
    }
    const [summary, meta, members] = item.children;
    const clock = [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
    meta.textContent = [
      code,
      info.server ?? '大厅选角',
      info.quick ? (info.casual ? '休闲匹配' : '竞技匹配') : info.listed ? '公开房间' : '私有房间',
      info.map,
      info.status,
      '已连接 ' + info.online + ' / ' + info.capacity,
      '暂离 ' + info.away,
      '局内 ' + clock,
    ].join('　·　');
    // 每次轮询只更新计时和状态，保留展开状态与键盘焦点。
    const roster = JSON.stringify([players, info.mode, info.quick]);
    if (item.dataset.roster === roster) continue;
    item.dataset.roster = roster;
    const host = players.find((p) => p.slot === 0)?.name;
    const title = info.quick ? '快速匹配 ' + code : host ? host + '的房间' : '房间 ' + code;
    const badges = label('', 'badges');
    summary.replaceChildren(label(title, 'room-title'), label(modeNames[info.mode], 'room-mode'), badges);
    members.replaceChildren();
    for (const p of players) {
      const name = p.name ?? '账号 #' + p.id;
      const badge = label(name, p.online ? 'badge' : 'badge away');
      badge.title = p.online ? '在线' : '暂离';
      badges.append(badge);
      const line = document.createElement('div');
      line.append(
        label('席位 ' + (p.slot + 1)),
        label(name + '  #' + p.id),
        label(p.online ? '在线' : '暂离', p.online ? 'active' : 'muted'),
      );
      if (p.id !== undefined) {
        const btn = document.createElement('button');
        btn.textContent = '踢出对局';
        btn.onclick = () => kick(p.id!, name);
        line.append(btn);
      }
      members.append(line);
    }
  }
  for (const removed of existing.values()) removed.remove();
}
