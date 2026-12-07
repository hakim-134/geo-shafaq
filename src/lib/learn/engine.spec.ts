import { describe, it, expect } from 'vitest';
import { shades } from './progress';
import { startSession, raceSession, chosen, answer, choiceCount, neighbours } from './engine';
const items = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ({ id, known: i === 0 }));
describe('quiz sessions', () => {
	it('keeps the first N, asks unknowns first and repeats a miss after three intervening places', () => {
		let s = startSession(items, 5, 'learn', () => 0.99);
		expect(s.queue).toEqual(['b', 'c', 'd', 'e', 'a']);
		s = answer(s, false, 10);
		expect(s.queue).toEqual(['c', 'd', 'e', 'b', 'a']);
		while (s.queue.length > 1) s = answer(s, true, 10);
		s = answer(s, false, 10);
		expect(s.queue).toEqual(['a']);
		s = answer(s, true, 10);
		expect(s).toMatchObject({ queue: [], rights: 5, ms: 70, missed: ['b', 'a'] });
	});
	it('asks every test question once and sums only question time', () => {
		let s = startSession(items, 2, 'test', () => 0);
		expect(s.queue).toEqual(['b', 'a']);
		s = answer(answer(s, false, 15000), true, 215);
		expect(s).toMatchObject({ queue: [], rights: 1, ms: 15215 });
	});
	it('asks a race in its order, once each, from where the racer is', () => {
		let s = raceSession(['c', 'a', 'b', 'd'], 1, 1);
		expect(s).toMatchObject({ queue: ['a', 'b', 'd'], size: 4, attempts: 1, rights: 1 });
		s = answer(s, false, 10000);
		expect(s).toMatchObject({ queue: ['b', 'd'], attempts: 2, rights: 1 });
	});
	it('learns just the chosen places, their count the level, what is missed coming back', () => {
		const picked = chosen(items, ['e', 'x', 'b'])!;
		expect(picked.map((i) => i.id)).toEqual(['b', 'e']);
		let s = startSession(picked, picked.length, 'learn', () => 0.99);
		expect(s).toMatchObject({ queue: ['b', 'e'], size: 2 });
		s = answer(s, false, 0);
		expect(s.queue).toEqual(['e', 'b']);
		expect(chosen(items, ['x'])).toBeUndefined();
	});
	it('grows the choices by thirds and uses the nearest available tiles', () => {
		expect(Array.from({ length: 7 }, (_, i) => choiceCount(i, 6))).toEqual([2, 2, 4, 4, 6, 6, 6]);
		const tiles = [0, 4, 1, 7].map((x) => ({ slug: String(x), label: { x, y: 1 } }));
		expect(neighbours(tiles, '4', 3).map((s) => s.slug)).toEqual(['4', '1', '7']);
		expect(neighbours(tiles, '4', 6)).toHaveLength(4);
	});
});

it('shades the shape for each item and averages the same items for their continent', () => {
	const name = { uz: 'A', ru: 'A', en: 'A' };
	const items = [
		{ id: 'flag-fr', place: 'country-fr', part: 'yevropa', known: true, name },
		{ id: 'country-it', part: 'yevropa', known: false, name },
		{ id: 'flag-uz', place: 'country-uz', part: 'osiyo', known: true, name }
	];
	expect(shades(items, false)).toEqual({ 'country-fr': 1, 'country-it': 0, 'country-uz': 1 });
	expect(shades(items, true)).toEqual({ yevropa: 0.5, osiyo: 1 });
});
