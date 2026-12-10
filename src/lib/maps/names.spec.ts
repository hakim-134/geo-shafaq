import { describe, expect, it } from 'vitest';
import { fitName, visibleNames, type MapName } from './names.js';

const box = (w: number, h: number) => ({ x: 0, y: 0, w, h });

function rectangle(x: number, y: number, w: number, h: number): [number, number][] {
	return [
		[x, y],
		[x + w, y],
		[x + w, y + h],
		[x, y + h]
	];
}
const main = { x: 10, y: 20, w: 100, h: 40 };
const center = { x: 60, y: 40 };
const outer = rectangle(10, 20, 100, 40);

describe('map name anchors', () => {
	it('uses the first fitting scale, including the exact zoom limit between rungs', () => {
		expect(fitName([outer], main, center, 250, 20, 2, 4)).toEqual({ ...center, minZoom: 1.25 });
		expect(fitName([outer], main, center, 410, 20, 1, 4.2)).toEqual({ ...center, minZoom: 4.2 });
		expect(fitName([outer], main, center, 410, 20, 1, 4)).toBeUndefined();
	});
	it('finds the closest clear span around a tiny hole entirely within the text box', () => {
		const hole = rectangle(53, 38, 3, 3);
		expect(fitName([outer, hole], main, center, 20, 14, 1, 4)).toEqual({
			x: 66,
			y: 40,
			minZoom: 1
		});
	});
	it('lies over a hole too small to see (a continent full of lakes)', () => {
		const dust = rectangle(53, 38, 1, 1);
		expect(fitName([outer, dust], main, center, 20, 14, 1, 4)).toEqual({ ...center, minZoom: 1 });
	});
	it('keeps a name clear of a narrow indentation through the top of its box', () => {
		const coast: [number, number][] = [
			[10, 20],
			[53, 20],
			[53, 38],
			[54, 38],
			[54, 20],
			[110, 20],
			[110, 60],
			[10, 60]
		];
		expect(fitName([coast], main, center, 20, 14, 1, 4)).toEqual({ x: 64, y: 40, minZoom: 1 });
	});
	it('can find a row away from the preferred point when an island is split by a hole', () => {
		const hole = rectangle(30, 36, 60, 8);
		const fit = fitName([outer, hole], main, center, 70, 10, 1, 4);
		expect(fit?.minZoom).toBe(1);
		expect(Math.abs(fit!.y - center.y)).toBeGreaterThanOrEqual(9);
	});
});

it('places names in priority order after checking scale, viewport, controls and earlier names', () => {
	const label = (slug: string, x: number, minZoom = 1): MapName => ({
		slug,
		name: slug,
		x,
		y: 30,
		w: 20,
		h: 10,
		minZoom,
		main: { x: x - 10, y: 25, w: 20, h: 10 },
		rings: [rectangle(x - 10, 25, 20, 10)]
	});
	const labels = [
		label('first', 30),
		label('second', 32),
		label('edge', 4),
		label('blocked', 70),
		label('small', 50, 2)
	];
	expect(
		visibleNames(labels, { k: 1, x: 0, y: 0 }, 1, box(100, 100), [{ x: 65, y: 25, w: 20, h: 20 }])
	).toEqual([labels[0]]);
	expect(visibleNames(labels, { k: 2, x: -30, y: 0 }, 1, box(100, 100), [])).toEqual([
		labels[0],
		labels[4]
	]);
});

it('anchors a cropped place at the middle of its visible land in map coordinates', () => {
	const name: MapName = {
		slug: 'region',
		name: 'Region',
		x: 30,
		y: 40,
		w: 40,
		h: 14,
		minZoom: 1,
		main,
		rings: [outer]
	};
	const place = (x: number) => visibleNames([name], { k: 2, x, y: 0 }, 1, box(100, 160), []);
	expect(place(0)).toEqual([name]);
	// The fixed anchor projects to −50 px. The visible land runs from 4 to 96 px.
	expect(place(-110)).toEqual([{ ...name, x: 80, y: 40 }]);
});

it('gives fixed anchors first choice, then fits around occupied boxes and holes', () => {
	const strip = { x: 0, y: 20, w: 200, h: 14 };
	const rings = [rectangle(0, 20, 200, 14), rectangle(124, 26, 3, 3)];
	const big: MapName = {
		slug: 'big',
		name: 'Big',
		x: 60,
		y: 27,
		w: 20,
		h: 14,
		minZoom: 1,
		main: strip,
		rings
	};
	const fixed = { ...big, slug: 'fixed', x: 150 };
	const obstacle = { x: 60, y: 20, w: 36, h: 14 };
	// The fixed label and obstacle cover the right side. The nearest space on the left
	// would cross the hole, so the fallback sits between the hole and the view margin.
	expect(visibleNames([big, fixed], { k: 1, x: -100, y: 0 }, 1, box(100, 60), [obstacle])).toEqual([
		fixed,
		{ ...big, x: 114 }
	]);
});

it('keeps the home name over a small outline and reserves room around it at every scale', () => {
	const home: MapName = {
		slug: 'country-uz',
		name: 'O‘zbekiston',
		outside: true,
		x: 50,
		y: 40,
		w: 64,
		h: 14,
		minZoom: 1,
		main: { x: 45, y: 35, w: 10, h: 10 },
		rings: [rectangle(45, 35, 10, 10)]
	};
	const neighbor = {
		...home,
		slug: 'neighbor',
		outside: false,
		x: 74,
		w: 16,
		main: { x: 66, y: 33, w: 16, h: 14 },
		rings: [rectangle(66, 33, 16, 14)]
	};
	const labels = [home, neighbor];
	const at = { x: 0, y: 0, k: 1 };
	expect(visibleNames(labels, at, 1, box(120, 100), [])).toEqual([home]);
	expect(visibleNames(labels, { ...at, k: 4 }, 1, box(400, 300), [])).toEqual(labels);
	// A control over the outline pushes the label just beside it.
	expect(visibleNames([home], at, 1, box(120, 100), [{ x: 45, y: 30, w: 10, h: 20 }])).toEqual([
		{ ...home, y: 23 }
	]);
	expect(visibleNames([home], { ...at, x: -100 }, 1, box(120, 100), [])).toEqual([]);
});
