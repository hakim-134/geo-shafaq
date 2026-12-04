import { describe, it, expect } from 'vitest';
import { alongLine, busColumns, crosses, placeStops, type StopLabel } from './buses';
import { neighbours } from '#lib/learn/engine.js';

const view = { x: 0, y: 0, w: 400, h: 400 };
type Box = { x: number; y: number; w: number; h: number };
const overlap = (a: Box, b: Box, gap = 0) =>
	a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
// no two names touch: at least 3 px between any two
const apart = (placed: (Box | null)[]) => {
	const boxes = placed.filter((r) => r !== null);
	for (const [i, a] of boxes.entries())
		for (const b of boxes.slice(i + 1)) expect(overlap(a, b, 3)).toBe(false);
};

describe('a segment through a rectangle', () => {
	const r = { x: 10, y: 10, w: 10, h: 10 };
	it('sees a crossing, a segment inside and a miss', () => {
		expect(crosses(r, { x: 0, y: 15 }, { x: 30, y: 15 })).toBe(true);
		expect(crosses(r, { x: 12, y: 12 }, { x: 14, y: 14 })).toBe(true);
		expect(crosses(r, { x: 0, y: 0 }, { x: 30, y: 5 })).toBe(false);
		expect(crosses(r, { x: 0, y: 0 }, { x: 9, y: 30 })).toBe(false);
	});
});

describe('stop names', () => {
	const stop = (x: number, y: number, end = false, w = 60): StopLabel => ({ x, y, w, h: 14, end });

	it('puts a name beside its dot, off a line that runs up and down', () => {
		const line = [
			{ x: 100, y: 50 },
			{ x: 100, y: 350 }
		];
		const [a, b, c] = placeStops(
			[stop(100, 50, true), stop(100, 200), stop(100, 350, true)],
			line,
			view
		);
		for (const r of [a, b, c]) {
			expect(r).not.toBeNull();
			expect(line.slice(1).some((p, i) => crosses(r!, line[i], p))).toBe(false);
		}
		expect(b!.x).toBeGreaterThan(100); // the right side first
	});

	it('tries the other sides before dropping a middle name, and never overlaps', () => {
		// a line along x: the right and left sides lie on it, so the names go above or below
		const line = [
			{ x: 20, y: 200 },
			{ x: 380, y: 200 }
		];
		const stops = [
			stop(20, 200, true, 40),
			stop(120, 200),
			stop(160, 200),
			stop(380, 200, true, 40)
		];
		const placed = placeStops(stops, line, view);
		expect(placed.every((r) => r !== null)).toBe(true);
		apart(placed);
		for (const r of placed)
			expect(line.slice(1).some((p, i) => crosses(r!, line[i], p))).toBe(false);
	});

	it('goes a step further out before dropping a crowded stop, and never lets names touch', () => {
		// five stops 30 px apart on one street, each name 60 px long
		const line = [
			{ x: 40, y: 200 },
			{ x: 280, y: 200 }
		];
		const stops = [
			stop(40, 200, true, 40),
			...[100, 130, 160, 190, 220].map((x) => stop(x, 200)),
			stop(280, 200, true, 40)
		];
		const placed = placeStops(stops, line, view);
		expect(placed.filter((r) => r !== null)).toHaveLength(7);
		apart(placed);
	});

	it('drops a middle name with no room, but always names the ends', () => {
		const line = [
			{ x: 100, y: 100 },
			{ x: 104, y: 100 },
			{ x: 108, y: 100 }
		];
		// a band one name high: no room above or below, and the ends take both sides
		const band = { x: 0, y: 90, w: 400, h: 20 };
		const placed = placeStops(
			[stop(100, 100, true), stop(104, 100), stop(108, 100, true)],
			line,
			band
		);
		expect(placed[0]).not.toBeNull();
		expect(placed[2]).not.toBeNull();
		expect(placed[1]).toBeNull();
	});

	it('keeps names inside the free space, pulling an end in when no side fits', () => {
		const free = { x: 0, y: 60, w: 400, h: 200 };
		const line = [
			{ x: 395, y: 62 },
			{ x: 200, y: 160 }
		];
		const [end] = placeStops([stop(395, 62, true, 120), stop(200, 160, true)], line, free);
		expect(end!.x + end!.w).toBeLessThanOrEqual(400);
		expect(end!.y).toBeGreaterThanOrEqual(60);
		expect(overlap(end!, { x: 388, y: 55, w: 14, h: 14 })).toBe(false); // never on its own dot
	});

	it('keeps clear of what is already on screen', () => {
		const blocked = [{ x: 105, y: 180, w: 200, h: 40 }];
		const [r] = placeStops([stop(100, 200, true)], [], view, blocked);
		expect(overlap(r!, blocked[0])).toBe(false);
	});
});

it('marks the line every few pixels for the names to keep clear of', () => {
	const marks = alongLine(
		[
			{ x: 0, y: 0 },
			{ x: 40, y: 0 }
		],
		8,
		10
	);
	expect(marks).toHaveLength(6);
	expect(marks.at(-1)).toEqual({ x: 35, y: -5, w: 10, h: 10 });
	// a dense line (a point every pixel) gets no more squares, and its end gets one
	const dense = alongLine(
		Array.from({ length: 44 }, (_, x) => ({ x, y: 0 })),
		8,
		10
	);
	expect(dense.map((r) => r.x + 5)).toEqual([0, 8, 16, 24, 32, 40, 43]);
});

it('offers the buses nearest the asked one as its wrong numbers, in columns that fit', () => {
	const routes = [
		{ slug: 'bus-131', label: { x: 500, y: 500 } },
		{ slug: 'bus-67', label: { x: 900, y: 100 } },
		{ slug: 'bus-14', label: { x: 520, y: 480 } },
		{ slug: 'bus-9t', label: { x: 400, y: 560 } },
		{ slug: 'bus-115', label: { x: 50, y: 950 } }
	];
	expect(neighbours(routes, 'bus-131', 4).map((r) => r.slug)).toEqual([
		'bus-131',
		'bus-14',
		'bus-9t',
		'bus-67'
	]);
	expect([2, 4, 6].map(busColumns)).toEqual([2, 2, 3]);
});
