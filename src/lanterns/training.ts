import { clamp } from './course';
import { newRace, riderY, teamBoost, teamGateMatches, tick, type Race, type TeamCrossing } from './race';
import { gatePose, sprintGates } from './slalom';

const silent = () => {};

export class TeamTraining {
  private bot = newRace(true);
  private playerGates = new Map<number, TeamCrossing>();
  private botGates = new Map<number, TeamCrossing>();
  private frame = 0;
  pairs = 0;

  constructor() {
    this.bot.phase = 'run';
  }

  get pose() {
    const { z, x, high, speed, spin, phase } = this.bot;
    return { z, x, high, speed, spin, y: riderY(this.bot), done: phase !== 'run' };
  }

  step(player: Race, previousHits: number) {
    this.frame++;
    const bot = this.bot;
    const hits = bot.gatesHit;
    if (bot.phase === 'run') {
      const gate = sprintGates[bot.nextGate];
      const distance = gate ? gate.z - bot.z : Infinity;
      const target = gate && distance < 85
        ? gatePose(gate, bot.high, bot.time + distance / Math.max(1, bot.speed)).x
        : -7.4;
      tick(bot, clamp((target - bot.x) * 0.39, -1, 1), silent);
    }
    const playerGate = player.gatesHit > previousHits ? player.nextGate - 1 : -1;
    const botGate = bot.gatesHit > hits ? bot.nextGate - 1 : -1;
    if (playerGate < 0 && botGate < 0) return false;
    if (playerGate >= 0) this.playerGates.set(playerGate, { frame: this.frame, high: player.high });
    if (botGate >= 0) this.botGates.set(botGate, { frame: this.frame, high: bot.high });

    const before = this.pairs;
    for (const index of new Set([playerGate, botGate])) {
      const a = this.playerGates.get(index);
      const b = this.botGates.get(index);
      if (!a || !b || !teamGateMatches(index, a, b)) continue;
      this.pairs++;
      teamBoost(player);
      teamBoost(bot);
    }
    return this.pairs > before;
  }
}
