import { afterDuel, type Config, type DuelScore } from '../../shared/protocol';

// Scores in this view always put the local player first, even if seats change.
function facing(score: DuelScore, slot: number): DuelScore {
  return { wins: [score.wins[slot], score.wins[1 - slot]], draws: score.draws };
}

function games(score: DuelScore) {
  return score.wins[0] + score.wins[1] + score.draws;
}

export function scoreText(score: DuelScore) {
  return score.wins.join(' ∶ ');
}

export function duelNames(config: Config | undefined, slot: number) {
  return config
    ? [slot, 1 - slot].map(i => config.seats[i]?.name || 'P' + (i + 1))
    : ['你', 'AI'];
}

// A room owns only its latest round. No profile, storage or simulation writes.
export class DuelRound {
  readonly names: string[];
  history?: DuelScore;
  readonly number: number;
  score: DuelScore;
  streak: number;
  result?: number;

  constructor(config: Config | undefined, readonly slot: number, previous?: DuelRound) {
    this.names = duelNames(config, slot);
    const same = previous && previous.matches(this.names);
    const prior = config?.duelScore;
    const local = !previous && prior?.local ? facing(prior, slot) : undefined;
    this.score = same ? previous.score : local ?? { wins: [0, 0], draws: 0 };
    this.streak = same ? previous.streak : 0;
    this.number = games(this.score) + 1;
    if (prior && !prior.local && !config?.directId && games(prior) > games(this.score))
      this.history = facing(prior, slot);
  }

  matches(names: string[]) {
    return names.every((name, i) => name === this.names[i]);
  }

  finish(winner: number | null) {
    if (this.result !== undefined || (winner !== -1 && winner !== 0 && winner !== 1)) return;
    this.result = winner === -1 ? -1 : Number(winner !== this.slot);
    this.score = afterDuel(this.score, this.result);
    if (this.history) this.history = afterDuel(this.history, this.result);
    this.streak = this.result === -1 ? 0 : this.result === 0
      ? Math.max(0, this.streak) + 1 : Math.min(0, this.streak) - 1;
  }

  get momentum() {
    if (this.result === -1) return '本局战平';
    const gap = this.score.wins[0] - this.score.wins[1];
    if (!gap) return '比分追平';
    if (Math.abs(this.streak) >= 2) return (this.streak > 0 ? '你' : '对手') + '已连胜 ' + Math.abs(this.streak) + ' 局';
    return gap > 0 ? '领先 ' + gap + ' 局' : '落后 ' + -gap + ' 局';
  }
}

export function paired(config: Config) {
  return config.mode === 'duel' && config.seats.length === 2 && config.seats.every(s => s && !s.takeover && (!s.away || !!s.name));
}
