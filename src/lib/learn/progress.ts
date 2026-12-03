import type { Schemas } from '#lib/api/client.js';
import { fmtClock } from '#lib/format.js';

// On a two-step map, each region or continent collects the knowledge of its own places.
export function shades(items: Schemas['QuizItem'][], byPart: boolean) {
	const groups: Record<string, { known: number; total: number }> = {};
	for (const item of items) {
		const slug = (byPart ? item.part : undefined) ?? item.place ?? item.id;
		const group = (groups[slug] ??= { known: 0, total: 0 });
		group.known += Number(item.known);
		group.total++;
	}
	return Object.fromEntries(Object.entries(groups).map(([slug, g]) => [slug, g.known / g.total]));
}
export const bestScore = (b: Schemas['QuizBest']) =>
	`${b.rights} / ${b.size} · ${fmtClock(b.ms / 1000)}`;
