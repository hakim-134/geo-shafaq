// KADASTR: the server's frame can extend beyond the district's administrative outline.
import { expect, it, vi } from 'vitest';
import { CITY, REGION, frameBox, loadArea } from './area.js';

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

// KADASTR: Qibray's frame is in the region drawing with Tashkent city inside its hole.
it('uses the browse parent, keeps its entire ground, and shares the drawing across visits', async () => {
	const district = 'qibray-tumani';
	const shape = (slug: string) => ({
		slug,
		d: 'M40 70L240 70L240 160Z',
		label: { slug, x: 80, y: 90 }
	});
	const ground = [shape(district), shape(CITY)];
	const name = { uz: 'Abay mahallasi', ru: 'махалля Абай', en: 'Abay mahalla' };
	const drawing = {
		slug: district,
		width: 1000,
		height: 500,
		at: { x: -10, y: 25, w: 130, h: 80 },
		shapes: [{ ...shape('mahalla-1'), name }]
	};
	const responses: Record<string, unknown> = {
		['/v1/places/' + district]: {
			path: [{ slug: REGION }],
			place: { name: { uz: 'Qibray tumani' } }
		},
		['/v1/places/' + district + '/mahallas']: drawing,
		['/v1/places/' + REGION]: { place: { name: {} }, children: [] },
		['/v1/places/' + CITY + '/face']: {
			frame: { slug: REGION },
			width: 1000,
			height: 300,
			shapes: ground,
			name: {}
		},
		'/v1/places/uzbekistan/map': { width: 1000, height: 500, shapes: [shape(REGION)] }
	};
	get.mockImplementation(async (route, { params }) => {
		const key = route.replace('{slug}', params.path.slug);
		if (!(key in responses)) throw new Error(key);
		return responses[key];
	});
	const [browse, quiz] = await Promise.all([
		loadArea(district, true, { mahallas: true }),
		loadArea(district, false, { mahallas: true })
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
