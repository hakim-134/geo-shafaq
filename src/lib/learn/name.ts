// A quiz's name as O‘rganish names it ("Dunyo bayroqlari", "Buxoro viloyati tumanlari"): its card's
// title there, and a room's quiz in its lobby, its invite and its podium (P1111 3.6).
import type { Schemas } from '#lib/api/client.js';
import { t, tx } from '#lib/i18n/index.svelte.js';
import { shortName } from '#lib/maps/progress.js'; // KADASTR: compact quiz titles.
import { WORLD, type Area } from '#lib/maps/area.js';
import { isMetroTopic } from '#lib/maps/metro.js';

export function quizName(
	card: Pick<Schemas['QuizCard'], 'topic'>,
	area: Pick<Area, 'slug' | 'name'>
) {
	if (isMetroTopic(card.topic)) return t(card.topic);
	const place = tx(area.name);
	switch (card.topic) {
		case 'regions':
			return t('quizRegions');
		case 'all-districts':
			return t('quizAll');
		case 'countries':
		case 'flags':
		case 'capitals':
			return area.slug === WORLD ? t(`${card.topic}World`) : t(`${card.topic}Area`, { place });
		// KADASTR: Russian names a district in full where its short name is an adjective.
		case 'mahallas':
		case 'mavzes':
			return t(card.topic === 'mavzes' ? 'quizMavzes' : 'quizMahallas', {
				place: shortName(place),
				full: place
			});
		case 'buses':
			return t('busesTitle');
		default:
			return t('quizDistricts', { place });
	}
}
