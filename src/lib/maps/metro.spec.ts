import { describe, expect, it } from 'vitest';
import { nearestStations, openingStep, stationInfo, stationLabel, type MetroMap } from './metro';
import { visibleNames, type Rect } from './names';

const name = { uz: 'A', ru: 'А', en: 'A' };
const station = (slug: string, x: number, y: number) => ({ slug, name, x, y });
const track = { name, colour: '#e5262b', d: 'M0 0 L30 0', box: { x: 0, y: 0, w: 30, h: 0 } };
const map: MetroMap = {
	slug: 'toshkent',
	width: 100,
	height: 100,
	meetings: [['b', 'd']],
	lines: [
		{
			...track,
			slug: 'chilonzor',
			stations: [station('a', 0, 0), station('b', 10, 0), station('c', 30, 0)]
		},
		{ ...track, slug: 'ozbekiston', stations: [station('d', 10, 2), station('e', 0, 40)] }
	]
};

describe('metro stations', () => {
	it('keeps neighbours in track order and on the same line at a transfer', () => {
		const stop = stationInfo(map, 'b')!;
		expect(stop.line.slug).toBe('chilonzor');
		expect(stop.neighbours.map((s) => s.slug)).toEqual(['a', 'c']);
		expect(stationInfo(map, 'a')?.neighbours.map((s) => s.slug)).toEqual(['b']);
		expect(stationInfo(map, 'c')?.neighbours.map((s) => s.slug)).toEqual(['b']);
		expect(stationInfo(map, 'absent')).toBeUndefined();
	});
	it('frames five stations in order, shifting the window at a terminus and keeping short lines whole', () => {
		const stops = Array.from({ length: 7 }, (_, i) => station(String(i), i, 0));
		const long = { ...map, lines: [{ ...map.lines[0], stations: stops }] };
		const nearby = (slug: string) => stationInfo(long, slug, true)?.neighbours.map((s) => s.slug);
		expect(nearby('0')).toEqual(['1', '2', '3', '4']);
		expect(nearby('3')).toEqual(['1', '2', '4', '5']);
		expect(nearby('6')).toEqual(['2', '3', '4', '5']);
		expect(stationInfo(map, 'a', true)?.neighbours.map((s) => s.slug)).toEqual(['b', 'c']);
	});
	it('includes the answer and the nearest dots across all lines', () => {
		expect(nearestStations(map, 'b', 2)).toEqual(['b', 'd']);
		expect(nearestStations(map, 'b', 4)).toEqual(['b', 'd', 'a', 'c']);
	});
	it.each(['reveal', 'card'])('keeps the active group legible on a crowded phone %s', (mode) => {
		// A nearly horizontal stretch of Chilonzor with two interchanges close to its dots.
		const stops = [
			['Hamid Olimjon', 265, 204, 86],
			['Amir Temur Xiyoboni', 230, 220, 127],
			['Mustaqillik Maydoni', 198, 211, 125],
			['Paxtakor', 155, 204, 59],
			['Xalqlar Do‘stligi', 124, 222, 96],
			['Yunus Rajabiy', 230, 223, 90],
			['Alisher Navoiy', 155, 200, 91]
		] as const;
		const required = mode === 'reveal' ? [2, 0, 1, 3, 4] : [2, 1, 3];
		const label = (i: number) => {
			const [name, x, y, w] = stops[i];
			return stationLabel({ slug: name, name, x, y, w, h: 16 }, 1, required.includes(i));
		};
		const obstacles = [
			...stops.map(([, x, y]) => ({ x: x - 5, y: y - 5, w: 10, h: 10 })),
			{ x: 0, y: 0, w: 390, h: 145 },
			{ x: 0, y: 335, w: 390, h: 509 }
		];
		const group = required.map(label);
		const optional =
			mode === 'card' ? stops.flatMap((_, i) => (required.includes(i) ? [] : [label(i)])) : [];
		const fit = (names: typeof group) =>
			visibleNames(names, { x: 0, y: 0, k: 1 }, 1, 390, 844, obstacles);
		const shown = fit([...group, ...optional]);
		expect(shown.slice(0, group.length).map((s) => s.slug)).toEqual(group.map((s) => s.slug));
		expect(shown.slice(0, group.length)).toEqual(fit(group));

		const occupied: Rect[] = [...obstacles];
		for (const { x, y, w, h } of shown) {
			const left = x - w / 2,
				top = y - h / 2;
			expect(left).toBeGreaterThanOrEqual(4);
			expect(left + w).toBeLessThanOrEqual(386);
			expect(
				occupied.some((r) => left < r.x + r.w && r.x < left + w && top < r.y + r.h && r.y < top + h)
			).toBe(false);
			occupied.push({ x: left, y: top, w, h });
		}
	});
	it('opens the first incomplete step, or the final step when all are passed', () => {
		const passed = { known: 50, count: 50 },
			learning = { known: 49, count: 50 };
		expect(openingStep([passed, learning, passed])).toBe(learning);
		expect(openingStep([learning, passed, passed])).toBe(learning);
		const last = { ...passed };
		expect(openingStep([passed, passed, last])).toBe(last);
		expect(openingStep([])).toBeUndefined();
	});
});
