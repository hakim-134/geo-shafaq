// A duel (P1111 5.1, GeoGuessr's way): two players, the same health, and after each round the
// lower score loses the difference times the winner's multiplier. The server keeps the duel
// (`RoomState.duel`, `RoomResult.duel`); these are the small pure rules of how a phone shows it.
import type { RoomResult, Schemas } from '#lib/api/client.js';

export type RoomDuel = Schemas['RoomDuel'];
export type DuelSide = Schemas['DuelSide'];
export type DuelHit = Schemas['DuelHit'];

/** Under this the bar turns the warning colour (gold), under DANGER the danger red. */
export const WARN = 3000;
export const DANGER = 1000;

export type BarTone = 'ok' | 'warn' | 'danger';

/** How a health bar looks at this health: healthy, careful, in danger. */
export function barTone(health: number): BarTone {
	if (health < DANGER) return 'danger';
	if (health < WARN) return 'warn';
	return 'ok';
}

/** How full a bar is, 0 to 1. */
export function barShare(health: number, start: number): number {
	if (!(start > 0)) return 0;
	return Math.min(Math.max(health / start, 0), 1);
}

/** "×1.5", "×2": a multiplier as its badge says it. */
export function fmtMultiplier(m: number): string {
	return `×${Number(m.toFixed(1))}`;
}

/** A multiplier earns a badge only once it is above ×1. */
export const showMultiplier = (m: number | undefined) => (m ?? 1) > 1;

/** The two sides as this phone shows them: its own player on the left, the other on the
 *  right; anyone else (a watcher) sees the host's side first, as the server sends them. */
export function duelPair<T extends { player: string }>(sides: T[], you: string): [T, T] | null {
	if (sides.length < 2) return null;
	const mine = sides.findIndex((s) => s.player === you);
	if (mine === 1) return [sides[1], sides[0]];
	return [sides[0], sides[1]];
}

/** A player's health before a round, from what the round did: the loser had the hit more. */
export function healthBefore(hit: DuelHit, player: string): number {
	const after = hit.sides.find((s) => s.player === player)?.health ?? 0;
	return hit.loser === player ? after + hit.hit : after;
}

/** How the duel ended for this phone: its player won, someone else won, or a draw. */
export function duelOutcome(duel: RoomDuel, you: string): 'win' | 'other' | 'draw' {
	if (!duel.winner) return 'draw';
	return duel.winner === you ? 'win' : 'other';
}

/** One round of the duel as the end lists it (score · hit · score), in the phone's order. */
export interface DuelRow {
	n: number;
	scores: [number, number];
	hit: number;
	loser: 0 | 1 | null; // which side took the hit; null: a tie, nobody
	multiplier: number;
}

/** The duel's rounds, oldest first; `order` is the two players as the phone shows them. */
export function duelRows(results: RoomResult[], order: [string, string]): DuelRow[] {
	return results.flatMap((r) => {
		const d = r.duel;
		if (!d) return [];
		const score = (id: string) => r.scores.find((s) => s.player === id)?.score ?? 0;
		const loser = !d.loser || d.hit <= 0 ? null : d.loser === order[0] ? 0 : 1;
		return [
			{
				n: r.n,
				scores: [score(order[0]), score(order[1])],
				hit: d.hit,
				loser,
				multiplier: d.multiplier
			}
		];
	});
}

/** The duel's last round, if nobody's health runs out before it (the contract's round 30). */
export const LAST_ROUND = 30;

/** The duel is decided after round n: someone's health is gone, it was the last round, or the
 *  server says so. */
export function duelDecided(duel: RoomDuel | undefined, n: number, last?: DuelHit): boolean {
	if (!duel) return false;
	if (duel.over || n >= LAST_ROUND) return true;
	return (last?.sides ?? duel.sides).some((s) => s.health <= 0);
}
