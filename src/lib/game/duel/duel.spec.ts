import { describe, expect, it } from 'vitest';
import type { RoomResult } from '#lib/api/client.js';
import {
	barShare,
	barTone,
	duelDecided,
	duelOutcome,
	duelPair,
	duelRows,
	fmtMultiplier,
	healthBefore,
	showMultiplier,
	type DuelHit
} from './duel.js';

const side = (player: string, health: number, multiplier = 1) => ({ player, health, multiplier });

describe('a health bar', () => {
	it('is healthy, then careful under 3 000, then in danger under 1 000', () => {
		expect(barTone(6000)).toBe('ok');
		expect(barTone(3000)).toBe('ok');
		expect(barTone(2999)).toBe('warn');
		expect(barTone(1000)).toBe('warn');
		expect(barTone(999)).toBe('danger');
		expect(barTone(0)).toBe('danger');
	});

	it('fills by its share of the start, never past either end', () => {
		expect(barShare(6000, 6000)).toBe(1);
		expect(barShare(1500, 6000)).toBe(0.25);
		expect(barShare(-20, 6000)).toBe(0);
		expect(barShare(7000, 6000)).toBe(1);
		expect(barShare(100, 0)).toBe(0);
	});

	it('wears a multiplier badge only above ×1', () => {
		expect(showMultiplier(1)).toBe(false);
		expect(showMultiplier(undefined)).toBe(false);
		expect(showMultiplier(1.5)).toBe(true);
		expect(fmtMultiplier(1.5)).toBe('×1.5');
		expect(fmtMultiplier(2)).toBe('×2');
		expect(fmtMultiplier(2.5000001)).toBe('×2.5');
	});
});

describe('the two sides', () => {
	const sides = [side('host', 6000), side('friend', 5000)];

	it('puts this phone’s own player on the left', () => {
		expect(duelPair(sides, 'friend')?.map((s) => s.player)).toEqual(['friend', 'host']);
		expect(duelPair(sides, 'host')?.map((s) => s.player)).toEqual(['host', 'friend']);
	});

	it('shows a watcher the host first, and nothing before there are two', () => {
		expect(duelPair(sides, 'someone')?.map((s) => s.player)).toEqual(['host', 'friend']);
		expect(duelPair([side('host', 6000)], 'host')).toBeNull();
	});
});

describe('a round’s hit', () => {
	const hit: DuelHit = {
		loser: 'friend',
		hit: 1200,
		multiplier: 1.5,
		sides: [side('host', 6000, 2), side('friend', 4800)]
	};

	it('gives back the health before the round', () => {
		expect(healthBefore(hit, 'friend')).toBe(6000);
		expect(healthBefore(hit, 'host')).toBe(6000);
	});

	it('hurts nobody on a tie', () => {
		const tie: DuelHit = { hit: 0, multiplier: 1, sides: [side('a', 3000), side('b', 2000)] };
		expect(healthBefore(tie, 'a')).toBe(3000);
		expect(healthBefore(tie, 'b')).toBe(2000);
	});
});

describe('the end', () => {
	it('tells the winner, the other player and a draw apart', () => {
		const sides = [side('a', 0), side('b', 100)];
		expect(duelOutcome({ start: 6000, sides, winner: 'b', over: true }, 'b')).toBe('win');
		expect(duelOutcome({ start: 6000, sides, winner: 'b', over: true }, 'a')).toBe('other');
		expect(duelOutcome({ start: 6000, sides, over: true }, 'a')).toBe('draw');
	});

	it('is decided when a health is gone, at the last round, or when the server says so', () => {
		const on = { start: 6000, sides: [side('a', 10), side('b', 100)] };
		expect(duelDecided(undefined, 3)).toBe(false);
		expect(duelDecided(on, 3)).toBe(false);
		expect(duelDecided(on, 30)).toBe(true);
		expect(duelDecided({ ...on, over: true }, 3)).toBe(true);
		const ko: DuelHit = {
			loser: 'a',
			hit: 10,
			multiplier: 1,
			sides: [side('a', 0), side('b', 100)]
		};
		expect(duelDecided(on, 3, ko)).toBe(true);
	});

	it('lists each round in the phone’s order: the scores, the hit and who took it', () => {
		const results = [
			{
				n: 1,
				scores: [
					{ player: 'a', score: 4000 },
					{ player: 'b', score: 3000 }
				],
				duel: {
					loser: 'b',
					hit: 1000,
					multiplier: 1,
					sides: [side('a', 6000, 1.5), side('b', 5000)]
				}
			},
			{
				n: 2,
				scores: [
					{ player: 'a', score: 2500 },
					{ player: 'b', score: 2500 }
				],
				duel: { hit: 0, multiplier: 1, sides: [side('a', 6000, 2), side('b', 5000, 1.5)] }
			},
			{ n: 3, scores: [] }
		] as unknown as RoomResult[];
		expect(duelRows(results, ['b', 'a'])).toEqual([
			{ n: 1, scores: [3000, 4000], hit: 1000, loser: 0, multiplier: 1 },
			{ n: 2, scores: [2500, 2500], hit: 0, loser: null, multiplier: 1 }
		]);
	});
});
