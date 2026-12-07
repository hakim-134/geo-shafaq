import type { Schemas } from '#lib/api/client.js';
import { COUNTRY } from '#lib/maps/picks.js';

export function searchUrl({ kind, place }: Schemas['RoomStranger']) {
	const query = new URLSearchParams({ kind });
	if (kind === 'fun') query.set('place', place || COUNTRY);
	return '/duel?' + query;
}
