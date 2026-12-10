import { describe, expect, it } from 'vitest';
import { bandOf, foldPart, GAP, PAD } from './fold.js';

describe('the kept row', () => {
	const floor = 782;
	it('clips a learn card to its bottom actions without moving either button', () => {
		const card = { x: 16, y: 415, w: 358, h: 353 };
		const actions = { x: 32, y: 700, w: 326, h: 52 };
		expect(foldPart(card, bandOf(actions), floor, true)).toEqual({
			dy: 0,
			cut: { top: 700 - PAD - 415, bottom: 0 },
			shown: { x: 16, y: 700 - PAD, w: 358, h: 768 - (700 - PAD) }
		});
	});
	it('keeps the profile link alone and moves it above the tabs', () => {
		const list = { x: 8, y: 470, w: 374, h: 300 };
		const link = { x: 16, y: 544, w: 358, h: 64 };
		const band = bandOf(link, { above: 0, below: 0 });
		const { dy, shown } = foldPart(list, band, floor, false);
		expect(band).toEqual({ top: 544, bottom: 608 });
		expect(dy).toBe(floor - GAP - 608);
		expect(shown).toEqual({ x: 8, y: floor - GAP - 64, w: 374, h: 64 });
	});
	it('hides the place picker above the play key completely', () => {
		const place = { x: 16, y: 430, w: 358, h: 86 };
		const play = { x: 16, y: 600, w: 358, h: 64 };
		expect(foldPart(place, bandOf(play), floor, false).shown).toBeUndefined();
	});
});
