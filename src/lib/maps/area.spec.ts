// KADASTR: the server's frame can extend beyond the district's administrative outline.
import { expect, it, vi } from 'vitest';
import { neighbours } from '#lib/learn/engine.js';
import type { Schemas } from '#lib/api/client.js';
import { CITY, REGION, quizParts, cadastreTopic, frameBox, loadArea } from './area.js';

const get = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/client.js', () => ({
	api: () => ({ GET: get }),
	call: (data: Promise<unknown>) => data
}));

it('places a mahalla frame in an offset parent with independent axis scales', () => {
	expect(
		frameBox(
			{ x: 40, y: 70, w: 200, h: 90 },
			{ width: 1000, height: 300 },
			{ x: -10, y: 25, w: 130, h: 80 }
		)
	).toEqual({ x: 38, y: 77.5, w: 26, h: 24 });
});

const shape = (slug: string) => ({
	slug,
	d: 'M40 70L240 70L240 160Z',
	label: { slug, x: 80, y: 90 }
});
const ground = [shape('qibray-tumani'), shape(CITY)];

function districtQuiz(area: string, topic: 'mahallas' | 'mavzes', ids: string[]): Schemas['Quiz'] {
	const name = (uz: string) => ({ uz, ru: uz, en: uz });
	return {
		card: {
			id: topic + '-' + area,
			area,
			topic,
			steps: 1,
			count: ids.length,
			known: 0,
			levels: [ids.length],
			level: 0,
			bests: []
		},
		items: ids.map((id) => ({ id, name: name(id), known: false }))
	};
}

function mockPlaces(places: Record<string, unknown>) {
	const responses: Record<string, unknown> = {
		['/v1/places/' + REGION]: { place: { name: {} }, children: [] },
		['/v1/places/' + CITY + '/face']: {
			frame: { slug: REGION },
			width: 1000,
			height: 300,
			shapes: ground,
			name: {}
		},
		'/v1/places/uzbekistan/map': { width: 1000, height: 500, shapes: [shape(REGION)] },
		...places
	};
	get.mockClear().mockImplementation(async (route, { params }) => {
		const key = route.replace('{slug}', params.path.slug);
		if (!(key in responses)) throw new Error(key);
		return responses[key];
	});
}

// KADASTR: Qibray's frame is in the region drawing with Tashkent city inside its hole.
it('uses the browse parent, keeps its entire ground, and shares the drawing across visits', async () => {
	const district = 'qibray-tumani';
	const name = { uz: 'Abay mahallasi', ru: 'махалля Абай', en: 'Abay mahalla' };
	const drawing = {
		slug: district,
		width: 1000,
		height: 500,
		at: { x: -10, y: 25, w: 130, h: 80 },
		shapes: [{ ...shape('mahalla-1'), name }]
	};
	mockPlaces({
		['/v1/places/' + district]: {
			path: [{ slug: REGION }],
			place: { name: { uz: 'Qibray tumani' } }
		},
		['/v1/places/' + district + '/mahallas']: drawing
	});
	const [browse, quiz] = await Promise.all([
		loadArea(district, true, 'mahallas'),
		loadArea(district, false, 'mahallas')
	]);
	expect(browse).toMatchObject({
		up: REGION,
		credit: true,
		name: { uz: 'Qibray tumani' },
		names: { 'mahalla-1': name },
		box: { x: 38, y: 77.5, w: 26, h: 24 },
		surroundAt: 'translate(40 70) scale(0.2 0.3)',
		surround: ground
	});
	expect(quiz).toEqual(browse);
	expect(get.mock.calls.filter(([path]) => path.endsWith('/mahallas'))).toHaveLength(1);
});

// KADASTR: switching cards in one district keeps each drawing and its hints separate.
it('loads mahallas and mavzes in the same frame and caches each drawing for the quiz', async () => {
	const district = 'chilonzor-tumani';
	const translated = (uz: string, ru: string, en: string) => ({ uz, ru, en });
	const mahalla = translated('Qatortol mahallasi', 'махалля Катартал', 'Qatortol mahalla');
	const mavze = translated('Chilonzor-9', 'Чиланзар-9', 'Chilonzor-9');
	const members = translated(
		'Qatortol va Cho‘ponota mahallalari',
		'Махалли Катартал и Чупонота',
		'Qatortol and Cho‘ponota mahallas'
	);
	const frame = { width: 100, height: 100, at: { x: 10, y: 20, w: 50, h: 60 } };
	mockPlaces({
		['/v1/places/' + district]: { path: [{ slug: CITY }], place: { name: {} } },
		['/v1/places/' + district + '/mahallas']: {
			...frame,
			shapes: [
				{ ...shape('mahalla-1'), name: mahalla, hint: mavze },
				{ ...shape('mahalla-2'), name: { uz: 'Boshqa mahalla' } }
			]
		},
		['/v1/places/' + district + '/mavzes']: {
			...frame,
			shapes: [
				{ ...shape('mavze-chilonzor-9'), name: mavze, hint: members },
				{ ...shape('mahalla-2'), name: { uz: 'Boshqa mahalla' } }
			]
		},
		['/v1/places/' + CITY]: { place: { name: {} }, children: [] },
		['/v1/places/' + CITY + '/map']: { ...frame, shapes: [shape(district)] }
	});
	const [mahallas, mavzes, quiz] = await Promise.all([
		loadArea(district, true, cadastreTopic('mahallas')),
		loadArea(district, true, cadastreTopic('mavzes')),
		loadArea(district, false, cadastreTopic('mavzes'))
	]);
	expect(mahallas.hints?.['mahalla-1']).toEqual(mavze);
	expect(mahallas.hints?.['mahalla-2']).toBeUndefined();
	expect(mavzes).toMatchObject({
		up: CITY,
		credit: true,
		box: mahallas.box,
		surround: mahallas.surround,
		names: { 'mavze-chilonzor-9': mavze },
		hints: { 'mavze-chilonzor-9': members }
	});
	expect(quiz.drawing).toBe(mavzes.drawing);
	const card = districtQuiz(district, 'mavzes', ['mavze-chilonzor-9']);
	for (const area of [mavzes, quiz]) {
		expect(quizParts(area, card)).toMatchObject({
			tiles: [{ slug: 'mavze-chilonzor-9' }],
			ground: [{ slug: 'mahalla-2' }]
		});
	}
	expect(
		quizParts(mahallas, districtQuiz(district, 'mahallas', ['mahalla-1', 'mahalla-2']))
	).toMatchObject({
		ground: []
	});
	expect(get.mock.calls.filter(([path]) => path.endsWith('/mavzes'))).toHaveLength(1);
});

it('centres each continent projection in its world footprint and offers only quiz countries', async () => {
	const countries = ['country-il', 'country-ps', 'country-lb', 'country-jo'].map(shape);
	const frame = { width: 1000, height: 500 };
	mockPlaces({
		'/v1/places/dunyo/map': { ...frame, shapes: [shape('osiyo'), shape('afrika')] },
		'/v1/places/osiyo/map': { width: 400, height: 300, shapes: countries },
		'/v1/places/afrika/map': { width: 800, height: 200, shapes: [] }
	});
	const asia = await loadArea('osiyo');
	// A 200 × 90 footprint fits this 4:3 drawing at 120 × 90.
	expect(asia.box).toEqual({ x: 80, y: 70, w: 120, h: 90 });
	expect((await loadArea('afrika')).box).toEqual({ x: 40, y: 90, w: 200, h: 50 });
	const card: Schemas['Quiz'] = {
		card: {
			id: 'capitals-dunyo',
			area: 'dunyo',
			steps: 2,
			topic: 'capitals',
			count: 2,
			known: 0,
			levels: [2],
			level: 0,
			bests: []
		},
		items: ['lb', 'jo'].map((code) => ({
			id: 'capital-' + code,
			place: 'country-' + code,
			part: 'osiyo',
			name: { uz: code, ru: code, en: code },
			known: false
		}))
	};
	const parts = quizParts(asia, card)!;
	expect(neighbours(parts.tiles, 'country-jo', 6).map((s) => s.slug)).toEqual([
		'country-jo',
		'country-lb'
	]);
	expect(parts.ground.map((s) => s.slug)).toEqual(['country-il', 'country-ps']);
	expect(quizParts(await loadArea('dunyo'), card)?.tiles.map((s) => s.slug)).toEqual(['osiyo']);
});
