// A shared race supplies its question IDs. Public place drawings supply their names and
// parent maps even on a phone that cannot create a session.
import type { Schemas } from '#lib/api/client.js';
import { placeFace } from '#lib/maps/PlaceInParent.svelte';
import { cadastreTopic, loadArea, WORLD } from '#lib/maps/area.js';
import { busMap } from '#lib/maps/buses.js';
import { isMetroTopic, metroItem, metroMap } from '#lib/maps/metro.js';

export const publicRaceKey = Symbol('public race');
export type PublicRace = Schemas['Race'];
type ReviewItem = Omit<Schemas['QuizItem'], 'known'>;

export async function publicReview({ quiz, questions }: Pick<PublicRace, 'quiz' | 'questions'>) {
	const { topic, area } = quiz;
	const [base, buses, metro] = await Promise.all([
		loadArea(area.slug, false, cadastreTopic(topic)), // KADASTR: use the topic's district drawing.
		topic === 'buses' ? busMap(area.slug) : undefined,
		isMetroTopic(topic) ? metroMap(area.slug) : undefined
	]);
	const two = area.slug === WORLD || topic === 'all-districts';
	const items = await Promise.all(
		questions.map(async (id): Promise<ReviewItem> => {
			// the metro's items are named from its drawing, as the server names them
			if (metro) return metroItem(metro, id) ?? { id, name: { uz: '—', ru: '—', en: '—' } };
			const place = id.replace(/^(flag|capital)-/, 'country-');
			const flag = topic === 'flags' ? place.slice('country-'.length) : undefined;
			const route = buses?.routes.find((r) => r.slug === id);
			if (route) return { id, name: { uz: route.number, ru: route.number, en: route.number } };
			const name = base.names[place];
			if (!two && name) return { id, place, flag, name };
			const face = await placeFace(place);
			return { id, place, flag, name: face.name, part: two ? face.frame.slug : undefined };
		})
	);
	return { publicMap: true, base, buses, metro, quiz: { card: quiz, items } };
}
