import type { Schemas } from '#lib/api/client.js';
import { fmtClock } from '#lib/format.js';

// On the country, each part collects the knowledge of its own districts.
export function shades(items: Schemas['QuizItem'][], byPart: boolean) {
	const groups: Record<string, { known: number; total: number }> = {};
	for (const item of items) {
		const group = (groups[(byPart && item.part) || item.id] ??= { known: 0, total: 0 });
		group.known += Number(item.known);
		group.total++;
	}
	return Object.fromEntries(Object.entries(groups).map(([slug, g]) => [slug, g.known / g.total]));
}
export const bestScore = (b: Schemas['QuizBest']) =>
	`${b.rights} / ${b.size} · ${fmtClock(b.ms / 1000)}`;
