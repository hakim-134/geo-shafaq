import { describe, expect, it } from 'vitest';
import { bandOf, foldPart, GAP, PAD } from './fold.js';

describe('the fold', () => {
	// O‘rganish on a 390 × 844 phone: the card from 415 to 768, its title row 485–520, the tab
	// bar from 782
	const card = { x: 16, y: 415, w: 358, h: 353 };
	const title = { x: 32, y: 485, w: 326, h: 35 };
	const floor = 782;
	it('takes the peek row with room round it', () => {
		expect(bandOf(title)).toEqual({ top: 485 - PAD, bottom: 520 + PAD });
	});
	it('slides the card down until its title row ends just above the tab bar, cut to that row', () => {
		const { dy, cut, shown } = foldPart(card, bandOf(title), floor);
		expect(dy).toBe(floor - GAP - (520 + PAD));
		expect(cut).toEqual({ top: 485 - PAD - 415, bottom: 768 - (520 + PAD) });
		expect(shown).toEqual({ x: 16, y: 485 - PAD + dy, w: 358, h: 35 + 2 * PAD });
		expect(shown!.y + shown!.h).toBe(floor - GAP);
	});
	it('hides a part wholly under the peek row (O‘yin’s key under its place row)', () => {
		const place = { x: 16, y: 430, w: 358, h: 86 };
		const key = { x: 16, y: 600, w: 358, h: 64 };
		const band = bandOf(place);
		const { dy, cut, shown } = foldPart(key, band, floor);
		expect(dy).toBe(floor - GAP - band.bottom);
		expect(cut.top + cut.bottom).toBe(key.h);
		expect(shown).toBeUndefined();
	});
	it('does not move a panel whose first row is already at the bottom', () => {
		const low = { x: 16, y: 700, w: 358, h: 60 };
		expect(foldPart(low, bandOf(low), floor).dy).toBe(0);
	});
});

describe('the room round the peek row', () => {
	it('keeps a menu row’s band to the row where the next row touches it', () => {
		const row = { x: 16, y: 520, w: 358, h: 64 };
		expect(bandOf(row, { above: 30, below: 0 })).toEqual({ top: 520 - PAD, bottom: 584 });
	});
});
