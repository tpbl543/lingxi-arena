import { createGame } from '../../shared/simulation/kernel';
import { setup } from '../../shared/test/scenario';
import { updateCityHud } from '../src/city-hud';

const game = createGame(setup('city', true), 77);
const tower = game.city!.towers[2];
Object.assign(game.me, { x: tower.x - 88, y: tower.y });
tower.lock = 10;

export function disableTower() {
  game.damageUnit(tower, 1000, game.me);
}

export function advance(frames: number, interact: boolean, spectator = false) {
  for (let i = 0; i < frames; i++) game.tick(1 / 60, { interact }, {});
  updateCityHud(game, spectator, 0, 'F', () => {});
}
