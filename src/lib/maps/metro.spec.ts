import { describe, expect, it } from 'vitest';
import {
	lineShort,
	metroClock,
	metroFace,
	metroGroups,
	metroItem,
	metroJudge,
	metroKind,
	metroPickNames,
	metroQuestion,
	metroRight,
	metroTarget,
	metroTopics,
	nearestStations,
	openingStep,
	placeStationNames,
	questionScene,
	reviewScene,
	stationInfo,
	stationLabel,
	stretchTrack,
	type MetroMap
} from './metro';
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
	// Each named station's name beside its own dot: inside the view, off every dot, name and
	// cover, and nearer its own dot than any other named one.
	function beside(
		stops: readonly (readonly [string, number, number, number])[],
		required: number[],
		lit: number,
		blocked: Rect[]
	) {
		const dots = stops.map(([slug, x, y], i) => ({ slug, x, y, r: i === lit ? 9 : 5 }));
		const obstacles = [
			...dots.map(({ x, y, r }) => ({ x: x - r, y: y - r, w: 2 * r, h: 2 * r })),
			...blocked
		];
		// one line, or two (about 60% as wide) where the name has two words
		const names = required.map((i) => {
			const [name, , , w] = stops[i];
			const sizes = [
				{ w, h: 16 },
				...(name.includes(' ') ? [{ w: Math.ceil(w * 0.6), h: 30 }] : [])
			];
			return { ...dots[i], sizes };
		});
		const tracks = dots.map(({ x, y }) => ({ x, y }));
		const spots = placeStationNames(names, dots, tracks, { x: 4, y: 4, w: 382, h: 836 }, obstacles);
		const away = (p: { x: number; y: number }, b: Rect) =>
			Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h));
		const occupied: Rect[] = [...obstacles];
		const boxes = spots.map((spot) => {
			const { w, h } = names.find((n) => n.slug === spot.slug)!.sizes[spot.lines - 1];
			const box = { x: spot.x - w / 2, y: spot.y - h / 2, w, h };
			expect(box.x).toBeGreaterThanOrEqual(4);
			expect(box.x + w).toBeLessThanOrEqual(386);
			expect(
				occupied.some(
					(r) => box.x < r.x + r.w && r.x < box.x + w && box.y < r.y + r.h && r.y < box.y + h
				)
			).toBe(false);
			occupied.push(box);
			const own = away(
				dots.find((d) => d.slug === spot.slug)!,
				box
			);
			expect(own).toBeLessThanOrEqual(9 + 3 + h + 2 + 1);
			for (const other of names)
				if (other.slug !== spot.slug) expect(away(other, box)).toBeGreaterThan(own);
			return box;
		});
		return { spots, boxes, obstacles };
	}
	it.each(['reveal', 'card'])(
		'names the active group beside its own dots on a crowded phone %s',
		(mode) => {
			// Mustaqillik Maydoni's reveal on a phone: a nearly horizontal stretch of Chilonzor, two
			// interchanges close to its dots and the Yunosobod line's grey dots above
			const stops = [
				['Hamid Olimjon', 302, 310, 86],
				['Amir Temur Xiyoboni', 250, 340, 127],
				['Mustaqillik Maydoni', 202, 325, 125],
				['Paxtakor', 135, 310, 59],
				['Xalqlar Do‘stligi', 88, 344, 96],
				['Yunus Rajabiy', 253, 331, 90],
				['Alisher Navoiy', 135, 301, 91],
				['Abdulla Qodiriy', 248, 295, 98]
			] as const;
			const required = mode === 'reveal' ? [2, 0, 1, 3, 4] : [2, 1, 3];
			const bands = [
				{ x: 0, y: 0, w: 390, h: 82 },
				{ x: 0, y: 586, w: 390, h: 258 }
			];
			const { spots, boxes, obstacles } = beside(stops, required, 2, bands);
			expect(spots.map((s) => s.slug)).toEqual(required.map((i) => stops[i][0]));
			if (mode === 'card') {
				// browsing, the others' names only where they fit, never over the group's
				const optional = stops.flatMap(([name, x, y, w], i) =>
					required.includes(i) ? [] : [stationLabel({ slug: name, name, x, y, w, h: 16 }, 1)]
				);
				const shown = visibleNames(
					optional,
					{ x: 0, y: 0, k: 1 },
					1,
					{ x: 0, y: 0, w: 390, h: 844 },
					[...obstacles, ...boxes]
				);
				for (const { x, y, w, h } of shown)
					expect(
						[...obstacles, ...boxes].some(
							(r) =>
								x - w / 2 < r.x + r.w && r.x < x + w / 2 && y - h / 2 < r.y + r.h && r.y < y + h / 2
						)
					).toBe(false);
			}
		}
	);
	it('never sets a name beside another named dot (Chorsu’s neighbours)', () => {
		// Qo‘shnilar's answer on a phone: Chorsu lit, Tinchlik and G‘afur G‘ulom named
		const stops = [
			['Chorsu', 220, 458, 50],
			['Tinchlik', 142, 418, 56],
			['G‘afur G‘ulom', 262, 444, 82],
			['Beruniy', 87, 342, 52],
			['Alisher Navoiy', 302, 495, 91],
			['Paxtakor', 301, 505, 59]
		] as const;
		const { spots } = beside(stops, [0, 1, 2], 0, [
			{ x: 0, y: 0, w: 390, h: 80 },
			{ x: 0, y: 760, w: 390, h: 84 }
		]);
		expect(spots.map((s) => s.slug)).toEqual(['Chorsu', 'Tinchlik', 'G‘afur G‘ulom']);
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

// Three lines: a-b-c-d-e-f (red), g-h-i (blue), j-k (green); b meets h, f meets j.
const at = (slug: string, x: number, y: number) => ({ slug: `metro-${slug}`, name, x, y });
const net: MetroMap = {
	slug: 'toshkent',
	width: 100,
	height: 100,
	meetings: [
		['metro-b', 'metro-h'],
		['metro-f', 'metro-j']
	],
	lines: [
		{
			...track,
			slug: 'chilonzor',
			d: 'M0 0 L50 0',
			stations: [
				at('a', 0, 0),
				at('b', 10, 0),
				at('c', 20, 0),
				at('d', 30, 0),
				at('e', 40, 0),
				at('f', 50, 0)
			]
		},
		{
			...track,
			slug: 'ozbekiston',
			d: 'M10 -10 L10 10',
			stations: [at('g', 10, -10), at('h', 10, 1), at('i', 10, 10)]
		},
		{ ...track, slug: 'halqa', d: 'M50 1 L60 1', stations: [at('j', 50, 1), at('k', 60, 1)] }
	]
};

describe('the metro steps', () => {
	it('come six, in the contract’s order, each asked one way with its own clock', () => {
		expect([...metroTopics]).toEqual([
			'metro-lines',
			'metro-stations',
			'metro-meetings',
			'metro-neighbours',
			'metro-order',
			'metro-names'
		]);
		expect(metroTopics.map(metroKind)).toEqual(['name', 'find', 'find', 'find', 'name', 'name']);
		expect(metroTopics.map(metroClock)).toEqual([10000, 15000, 15000, 20000, 60000, 10000]);
	});
	it('reads every item id as the server writes it', () => {
		expect(metroTarget(metroQuestion(net, 'metroline-c')!)).toBe('chilonzor');
		expect(metroTarget(metroQuestion(net, 'metro-c')!)).toBe('metro-c');
		expect(metroTarget(metroQuestion(net, 'metroname-c')!)).toBe('metro-c');
		expect(metroTarget(metroQuestion(net, 'metromeet-chilonzor-ozbekiston')!)).toBe(
			'metro-b|metro-h'
		);
		expect(metroTarget(metroQuestion(net, 'metromeet-ozbekiston-chilonzor')!)).toBe(
			'metro-h|metro-b'
		);
		expect(metroTarget(metroQuestion(net, 'metropair-b')!)).toBe('metro-h');
		expect(metroTarget(metroQuestion(net, 'metropair-j')!)).toBe('metro-f');
		expect(metroTarget(metroQuestion(net, 'metroside-c')!)).toBe('metro-b+metro-d');
		expect(metroTarget(metroQuestion(net, 'metroside-a')!)).toBe('metro-b');
		expect(metroTarget(metroQuestion(net, 'metroorder-chilonzor-2-5')!)).toBe(
			'metro-b>metro-c>metro-d>metro-e'
		);
		expect(metroTarget(metroQuestion(net, 'metroorder-ozbekiston')!)).toBe(
			'metro-g>metro-h>metro-i'
		);
		for (const bad of [
			'metro-zz',
			'metropair-c',
			'metromeet-chilonzor-yunusobod',
			'metroorder-chilonzor-5-9',
			'bus-131'
		])
			expect(metroQuestion(net, bad)).toBeUndefined();
	});
	it('groups a meeting’s two questions, so they are never asked one after the other', () => {
		const groups = metroGroups(net, [
			'metromeet-chilonzor-ozbekiston',
			'metropair-b',
			'metropair-j',
			'metromeet-ozbekiston-chilonzor',
			'metroside-b',
			'metro-b'
		]);
		expect(groups).toEqual({
			'metromeet-chilonzor-ozbekiston': 'metro-b|metro-h',
			'metropair-b': 'metro-b|metro-h',
			'metromeet-ozbekiston-chilonzor': 'metro-b|metro-h',
			'metropair-j': 'metro-f|metro-j'
		});
		expect(metroGroups(undefined, ['metropair-b'])).toEqual({});
	});
	it('judges a pick as the server does', () => {
		const right = (id: string, pick: string) => metroRight(id, pick, net);
		// one tap
		expect(right('metroline-c', 'chilonzor')).toBe(true);
		expect(right('metroline-c', 'metro-c')).toBe(false);
		expect(right('metro-c', 'metro-c')).toBe(true);
		expect(right('metroname-c', 'metro-d')).toBe(false);
		expect(right('metro-c', '')).toBe(false);
		// a meeting: either station; its pair: only the other one
		expect(right('metromeet-chilonzor-ozbekiston', 'metro-b')).toBe(true);
		expect(right('metromeet-chilonzor-ozbekiston', 'metro-h')).toBe(true);
		expect(right('metromeet-chilonzor-ozbekiston', 'metro-c')).toBe(false);
		expect(right('metromeet-chilonzor-ozbekiston', 'metro-b|metro-h')).toBe(false);
		expect(right('metropair-b', 'metro-h')).toBe(true);
		expect(right('metropair-b', 'metro-b')).toBe(false);
		// neighbours: the same set, any order, no repeats; a wrong last tap ends it
		expect(right('metroside-c', 'metro-b+metro-d')).toBe(true);
		expect(right('metroside-c', 'metro-d+metro-b')).toBe(true);
		expect(right('metroside-c', 'metro-b+metro-x')).toBe(false);
		expect(right('metroside-c', 'metro-b')).toBe(false);
		expect(right('metroside-c', 'metro-b+metro-b')).toBe(false);
		expect(right('metroside-c', 'metro-b+metro-d+metro-e')).toBe(false);
		expect(right('metroside-a', 'metro-b')).toBe(true);
		expect(right('metroside-a', 'metro-b+metro-b')).toBe(false);
		// a stretch: in order from either end, whole
		const order = 'metroorder-chilonzor-2-5';
		expect(right(order, 'metro-b>metro-c>metro-d>metro-e')).toBe(true);
		expect(right(order, 'metro-e>metro-d>metro-c>metro-b')).toBe(true);
		expect(right(order, 'metro-b>metro-c')).toBe(false);
		expect(right(order, 'metro-b>metro-d>metro-c>metro-e')).toBe(false);
		expect(right(order, 'metro-b>metro-c>metro-d>metro-d')).toBe(false);
		expect(right(order, 'metro-c>metro-d>metro-e>metro-b')).toBe(false);
		expect(right(order, 'metro-b+metro-c+metro-d+metro-e')).toBe(false);
		expect(metroJudge('', '')).toBe(false);
	});
	it('names a shared race’s items as the server does', () => {
		const full = { uz: 'U', ru: 'R', en: 'E' };
		const named: MetroMap = {
			...net,
			lines: net.lines.map((l, i) => ({
				...l,
				name: { uz: `L${i} yo‘li`, ru: `Л${i} линия`, en: `L${i} line` },
				stations: l.stations.map((s) => ({ ...s, name: { ...full, uz: s.slug.slice(6) } }))
			}))
		};
		expect(metroItem(named, 'metro-c')).toEqual({ id: 'metro-c', name: { ...full, uz: 'c' } });
		expect(metroItem(named, 'metroside-c')?.place).toBe('metro-c');
		expect(metroItem(named, 'metropair-b')?.place).toBe('metro-b');
		expect(metroItem(named, 'metromeet-chilonzor-ozbekiston')?.name).toEqual({
			uz: 'L0 yo‘li ↔ L1 yo‘li',
			ru: 'Л0 линия ↔ Л1 линия',
			en: 'L0 line ↔ L1 line'
		});
		expect(metroItem(named, 'metroorder-chilonzor-2-5')?.name.uz).toBe('L0 yo‘li: b – e');
		expect(metroItem(named, 'metroorder-halqa')?.name.uz).toBe('L2 yo‘li');
		expect(lineShort(named.lines[0])).toEqual({ uz: 'L0', ru: 'Л0', en: 'L0' });
		expect(metroPickNames(named, 'metro-b>metro-x').taps.map((n) => n?.uz)).toEqual([
			'b',
			undefined
		]);
		expect(metroPickNames(named, 'halqa').taps[0]).toEqual(named.lines[2].name);
	});
	it('draws the steps: a neighbour found green, a miss red, the rest blinking', () => {
		const side = metroQuestion(net, 'metroside-c');
		if (side?.kind !== 'side') throw new Error('side');
		expect(questionScene(net, side, { phase: 'ask', taps: ['metro-b'] })).toMatchObject({
			lit: ['metro-c'],
			found: ['metro-b'],
			named: ['metro-c', 'metro-b']
		});
		expect(
			questionScene(net, side, { phase: 'wrong', taps: ['metro-b'], miss: 'metro-g' })
		).toMatchObject({
			found: ['metro-b'],
			blink: ['metro-d'],
			wrong: ['metro-g'],
			named: ['metro-c', 'metro-b', 'metro-d'],
			frame: ['metro-c', 'metro-a', 'metro-b', 'metro-d', 'metro-e', 'metro-g']
		});
		const order = metroQuestion(net, 'metroorder-chilonzor-2-5');
		if (order?.kind !== 'order') throw new Error('order');
		expect(
			questionScene(net, order, { phase: 'wrong', taps: ['metro-e'], miss: 'metro-b' })
		).toMatchObject({
			stretch: { line: 'chilonzor', stations: ['metro-b', 'metro-c', 'metro-d', 'metro-e'] },
			found: ['metro-e'],
			blink: ['metro-c', 'metro-d'],
			wrong: ['metro-b']
		});
		const meet = metroQuestion(net, 'metromeet-chilonzor-ozbekiston');
		if (meet?.kind !== 'meet') throw new Error('meet');
		expect(questionScene(net, meet, { phase: 'right', taps: [] })).toMatchObject({
			lines: ['chilonzor', 'ozbekiston'],
			found: ['metro-b', 'metro-h'],
			bars: ['metro-b', 'metro-h']
		});
		// the review: the right answer and each racer's last wrong tap
		expect(reviewScene(net, 'metroside-c', ['metro-b+metro-g', ''])).toMatchObject({
			found: ['metro-b', 'metro-d'],
			wrong: ['metro-g']
		});
		expect(reviewScene(net, 'metroline-c', ['ozbekiston'])).toMatchObject({
			lines: ['chilonzor'],
			lit: ['metro-c'],
			wrong: []
		});
		expect(metroFace(net, 'metromeet-chilonzor-ozbekiston')).toEqual({
			lines: ['chilonzor', 'ozbekiston']
		});
		expect(metroFace(net, 'metroorder-chilonzor-2-5')?.stretch?.stations).toHaveLength(4);
	});
	it('cuts a stretch of the track between two stations', () => {
		const line = {
			d: 'M0 0 L10 0 L10 10 L20 10',
			stations: [at('a', 0, 0), at('b', 5, 0.5), at('c', 10, 5), at('d', 15, 10)]
		};
		expect(stretchTrack(line, 'metro-b', 'metro-d')).toBe('M5 0 L10 0 L10 10 L15 10');
		expect(stretchTrack(line, 'metro-d', 'metro-b')).toBe('M5 0 L10 0 L10 10 L15 10');
		expect(stretchTrack(line, 'metro-a', 'metro-c')).toBe('M0 0 L10 0 L10 5');
	});
});
