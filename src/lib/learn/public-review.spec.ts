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
