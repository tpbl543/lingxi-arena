import type { Mode } from './protocol.ts';

export function validName(value: unknown): value is string {
  return typeof value === 'string' && /^[一-鿿a-zA-Z0-9]{2,12}$/.test(value);
}

export function validKey(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

// Presence tokens can authorize routine account actions. Password, manager and
// login operations always require fresh proof, including session creation.
export function allowsSession(action: string) {
  return [
    'history', 'training', 'controls', 'admit', 'direct', 'career', 'rewards', 'leaders', 'rivals', 'follow', 'unfollow',
    'collection', 'mail', 'claimChallenge', 'suggestion', 'festival', 'buy', 'equip',
    'noticeReads', 'readNotice',
  ].includes(action);
}

export const suggestionCategories = ['玩法建议', '平衡性', 'Bug 反馈', '其他'] as const;
export type Suggestion = { category: string; title: string; content: string } & (
  | { mode: 'lobby'; arena: -1 }
  | { mode: Mode; arena: number }
);
export const suggestionStatuses = {
  new: '待处理',
  ignored: '忽略',
  planned: '计划中',
  completed: '已完成',
} as const;
export type SuggestionStatus = keyof typeof suggestionStatuses;
export function isSuggestionStatus(value: unknown): value is SuggestionStatus {
  return typeof value === 'string' && Object.hasOwn(suggestionStatuses, value);
}
export type InboxItem = Suggestion & {
  id: number;
  player: number | null;
  name: string;
  created: number;
  status: SuggestionStatus;
};

type Stat = 'kills' | 'deaths' | 'assists' | 'damage' | 'online' | 'won' | 'mvp';
export type Score = Record<Stat, number> & {
  mode: Mode;
  uuid: string;
  arena: number;
  power: number;
  rank: number;
  played: number;
  silver?: number;
  siege?: number;
  towers?: number;
};
export type Action = {
  name: string;
  key: string;
  action: string;
  collection?: import('./collection.ts').CollectionCommand;
  look?: import('./festival.ts').Look;
  login?: boolean;
  token?: string;
  leave?: boolean;
  activity?: import('./game-activity').ActivityChange;
  card?: import('./cards.ts').Card;
  cursor?: number;
  id?: number;
  revision?: number;
  disabled?: number;
  issue?: boolean;
  nextKey?: string;
  code?: string;
  suggestion?: Suggestion;
  power?: number;
  friend?: string;
  direct?: import('./direct-score').DirectScore;
  controls?: import('./controls').Controls;
  progress?: import('./training').Checkpoint[];
};

export type PerformanceRow = Pick<Score,'mode'|'power'|'kills'|'deaths'|'assists'|'damage'> & {games:number;wins:number};
export type HistoryPage = {
  roomCode?: string;
  controls?: import('./controls').Controls[];
  breakdown?:PerformanceRow[];
  look?: import('./festival.ts').Look;
  crystals?: number;
  heroes?: import('./career.ts').Mastery[];
  playerId?: number;
  session?: string;
  name: string;
  manager: boolean;
  games: number;
  wins: number;
  mvp: number;
  silver: number;
  history: (Omit<Score, 'uuid'> & { id: number; verified: number; direct?: number; agreement?: number | null })[];
  more: boolean;
  recovery?: string;
};
export type AdminReply =
  | { players: { id: number; name: string; manager?: boolean; disabled: number }[] }
  | { code: string; until: number }
  | { ok: true };
