import { describe, expect, it } from 'vitest';
import { visibleNames, type MapName } from './names.js';
import {
	clampAxis,
	clip,
	inflate,
	inside,
	screenInFrame,
	shift,
	fogMask,
	uiUnion
} from './wide.js';

describe('uiUnion', () => {
	it('drops empty rects and those inside another', () => {
		const card = { x: 0, y: 0, w: 100, h: 50 };
		expect(
			uiUnion([card, { x: 10, y: 10, w: 20, h: 10 }, { x: 5, y: 5, w: 0, h: 9 }, { ...card }])
		).toEqual([card]);
	});
	it('joins a paragraph’s lines into one box', () => {
		const lines = [
			{ x: 10, y: 0, w: 200, h: 18 },
			{ x: 10, y: 18, w: 190, h: 18 },
			{ x: 10, y: 36, w: 120, h: 18 }
		];
		const [one, ...rest] = uiUnion(lines, 1.4);
		expect(rest).toEqual([]);
		expect(one).toEqual({ x: 10, y: 0, w: 200, h: 54 });
	});
	it('keeps two keys in opposite corners apart: their box would be mostly empty', () => {
		const a = { x: 0, y: 0, w: 44, h: 44 },
			b = { x: 300, y: 600, w: 44, h: 44 };
		expect(uiUnion([a, b])).toEqual([a, b]);
	});
	it('keeps an L of two touching bars apart: their box would cover the corner', () => {
		const top = { x: 0, y: 0, w: 390, h: 56 },
			side = { x: 0, y: 56, w: 40, h: 400 };
		expect(uiUnion([top, side])).toEqual([top, side]);
	});
	it('keeps a card’s round corners round the key inside it', () => {
		const card = { x: 0, y: 0, w: 100, h: 50, r: 24 };
		expect(uiUnion([{ x: 10, y: 10, w: 20, h: 10, r: 8 }, card])).toEqual([card]);
	});
	it('joins a box with one it overlaps almost whole', () => {
		expect(
			uiUnion([
				{ x: 0, y: 0, w: 100, h: 40 },
				{ x: 2, y: 1, w: 100, h: 40 }
			])
		).toEqual([{ x: 0, y: 0, w: 102, h: 41 }]);
	});
});

describe('rects', () => {
	it('inflates, shifts, clips and tests points', () => {
		const r = { x: 10, y: 20, w: 30, h: 40 };
		expect(inflate(r, 5)).toEqual({ x: 5, y: 15, w: 40, h: 50 });
		expect(shift(r, { x: 3, y: 4 })).toEqual({ x: 13, y: 24, w: 30, h: 40 });
		expect(shift(r, { x: 3, y: 4 }, -1)).toEqual({ x: 7, y: 16, w: 30, h: 40 });
		expect(clip(r, { x: 0, y: 0, w: 20, h: 30 })).toEqual({ x: 10, y: 20, w: 10, h: 10 });
		expect(clip(r, { x: 50, y: 0, w: 20, h: 30 })).toBeUndefined();
		expect(inside({ x: 10, y: 60 }, r)).toBe(true);
		expect(inside({ x: 41, y: 30 }, r)).toBe(false);
	});
});

describe('the frame in the screen', () => {
	it('gives the screen in the frame’s coordinates', () => {
		// a laptop: the map's box on the right, 480 px in, 72 px down
		expect(screenInFrame({ x: 480, y: 72 }, { w: 1440, h: 900 })).toEqual({
			x: -480,
			y: -72,
			w: 1440,
			h: 900
		});
	});
	it('clamps the place past the frame’s middle or the screen’s, whichever lets it further', () => {
		// a place 0..100 drawn at k 2: its right edge may come to the smaller middle, its left
		// edge to the bigger one
		const frameMiddle = 700,
			screenMiddle = 240;
		const clamp = (x: number) => clampAxis(x, [frameMiddle, screenMiddle], 0, 100, 2);
		expect(clamp(0)).toBe(40); // right edge at 240: as far left as the screen's middle
		expect(clamp(1000)).toBe(700); // left edge at 700: as far right as the frame's middle
		expect(clamp(300)).toBe(300);
		// one middle: today's clamp
		expect(clampAxis(-500, [200], 0, 100, 2)).toBe(0);
	});
});

describe('fogMask', () => {
	it('is an SVG image, a blurred blot round each box, the size of the screen', () => {
		const url = fogMask([{ x: 10, y: 20, w: 30, h: 40 }], 390, 844);
		expect(url.startsWith('url("data:image/svg+xml,')).toBe(true);
		const svg = decodeURIComponent(url.slice('url("data:image/svg+xml,'.length, -2));
		expect(svg).toContain('width="390" height="844"');
		expect(svg).toContain('<feGaussianBlur stdDeviation="4"/>');
		// the box grows by 7 px (the core of the 12 px margin) before the blur feathers it
		expect(svg).toContain('<rect x="3.0" y="13.0" width="44.0" height="54.0" rx="7"/>');
	});
	it('makes a round key’s blot round', () => {
		const url = fogMask([{ x: 0, y: 0, w: 44, h: 44, r: 22 }], 100, 100);
		expect(decodeURIComponent(url)).toContain('width="58.0" height="58.0" rx="29"');
	});
});

describe('names on the whole screen', () => {
	const square = (x: number, y: number, s: number): [number, number][] => [
		[x, y],
		[x + s, y],
		[x + s, y + s],
		[x, y + s]
	];
	const name: MapName = {
		slug: 'left',
		name: 'Left',
		x: -150,
		y: 50,
		w: 40,
		h: 12,
		minZoom: 1,
		main: { x: -200, y: 0, w: 100, h: 100 },
		rings: [square(-200, 0, 100)]
	};
	it('names a place left of the frame only when the screen reaches it', () => {
		const at = { k: 1, x: 0, y: 0 };
		expect(visibleNames([name], at, 1, { x: 0, y: 0, w: 300, h: 300 }, [])).toEqual([]);
		expect(visibleNames([name], at, 1, { x: -300, y: 0, w: 600, h: 300 }, [])).toEqual([name]);
	});
	it('keeps the name off a key out there', () => {
		const at = { k: 1, x: 0, y: 0 };
		const key = { x: -190, y: 10, w: 80, h: 80 };
		expect(visibleNames([name], at, 1, { x: -300, y: 0, w: 600, h: 300 }, [key])).toEqual([]);
	});
});
