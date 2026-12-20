type Stat = 'kills' | 'deaths' | 'assists' | 'damage' | 'online' | 'won' | 'mvp';
export type Score = Record<Stat, number> & {
  mode: string;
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
  card?: import('./cards.ts').Card;
  record?: Score;
  cursor?: number;
  id?: number;
  disabled?: number;
  issue?: boolean;
  nextKey?: string;
  code?: string;
  suggestion?: { category: string; title: string; content: string; mode: string; arena: number };
};

export type HistoryPage = {
  name: string;
  manager: boolean;
  cardEditor?: boolean;
  games: number;
  wins: number;
  mvp: number;
  silver: number;
  history: (Omit<Score, 'uuid'> & { id: number })[];
  more: boolean;
  recovery?: string;
};
export type AdminReply =
  | { players: { id: number; name: string; manager?: boolean; disabled: number }[] }
  | { code: string; until: number }
  | { ok: true };
