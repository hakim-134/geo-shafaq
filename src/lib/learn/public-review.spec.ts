import { expect, it, vi } from 'vitest';
import { publicReview } from './public-review.js';

// A fresh browser has only public GETs. Any attempt to read a player's quiz or create
// a guest fails this test.
const get = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/client.js', () => ({
	api: () => ({ GET: get }),
	call: (result: Promise<unknown>) => result
}));

it('resolves a shared world flag to its country and first-step continent without a session', async () => {
	const name = { uz: 'O‘zbekiston', ru: 'Узбекистан', en: 'Uzbekistan' };
	const requests: string[] = [];
	get.mockImplementation(async (route, { params }) => {
		const path = route.replace('{slug}', params.path.slug);
		requests.push(path);
		if (path === '/v1/places/dunyo/map') return { width: 100, height: 80, shapes: [] };
		if (path === '/v1/places/country-uz/face') return { name, frame: { slug: 'osiyo' } };
		throw new Error(path);
	});
	const result = await publicReview({
		quiz: {
			id: 'flags-dunyo',
			area: { slug: 'dunyo', name: { uz: 'Dunyo', ru: 'Мир', en: 'World' } },
			topic: 'flags',
			size: 5,
			kind: 'find'
		},
		questions: ['flag-uz']
	});
	expect(result.quiz.items).toEqual([
		{ id: 'flag-uz', place: 'country-uz', part: 'osiyo', flag: 'uz', name }
	]);
	expect(requests).toEqual(['/v1/places/dunyo/map', '/v1/places/country-uz/face']);
});

it('names a shared metro race’s items from the metro’s drawing alone', async () => {
	const name = (uz: string) => ({ uz, ru: uz, en: uz });
	const requests: string[] = [];
	const metro = {
		slug: 'toshkent',
		width: 100,
		height: 100,
		meetings: [['metro-paxtakor', 'metro-alisher-navoiy']],
		lines: [
			{
				slug: 'chilonzor',
				name: name('Chilonzor yo‘li'),
				colour: '#e5262b',
				d: 'M0 0 L20 0',
				box: { x: 0, y: 0, w: 20, h: 0 },
				stations: [
					{ slug: 'metro-paxtakor', name: name('Paxtakor'), x: 0, y: 0 },
					{ slug: 'metro-novza', name: name('Novza'), x: 20, y: 0 }
				]
			},
			{
				slug: 'ozbekiston',
				name: name('O‘zbekiston yo‘li'),
				colour: '#1f6fd1',
				d: 'M0 1 L0 9',
				box: { x: 0, y: 1, w: 0, h: 8 },
				stations: [{ slug: 'metro-alisher-navoiy', name: name('Alisher Navoiy'), x: 0, y: 1 }]
			}
		]
	};
	// Tashkent's public drawings, plain: the city in its region
	const plain = { width: 100, height: 100, shapes: [], marks: [] };
	get.mockImplementation(async (route, { params }) => {
		const path = route.replace('{slug}', params.path.slug);
		requests.push(path);
		if (path === '/v1/places/toshkent/metro') return metro;
		if (path.endsWith('/map')) return plain;
		if (path === '/v1/places/toshkent/face')
			return { ...plain, name: name('Toshkent'), frame: { slug: 'toshkent-viloyati' } };
		if (path === '/v1/places/toshkent')
			return { place: { slug: 'toshkent', name: name('Toshkent') }, children: [], path: [] };
		throw new Error(path);
	});
	const result = await publicReview({
		quiz: {
			id: 'metro-meetings-toshkent',
			area: { slug: 'toshkent', name: name('Toshkent') },
			topic: 'metro-meetings',
			size: 5,
			kind: 'find'
		},
		questions: ['metromeet-chilonzor-ozbekiston', 'metropair-paxtakor']
	});
	expect(result.quiz.items).toEqual([
		{ id: 'metromeet-chilonzor-ozbekiston', name: name('Chilonzor yo‘li ↔ O‘zbekiston yo‘li') },
		{ id: 'metropair-paxtakor', name: name('Paxtakor'), place: 'metro-paxtakor' }
	]);
	expect(result.metro).toBe(metro);
	expect(requests).toContain('/v1/places/toshkent/metro');
	expect(requests.every((r) => r.startsWith('/v1/places/'))).toBe(true);
});
