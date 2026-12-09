import { api, call, type Schemas } from '#lib/api/client.js';
import { neighbours } from '#lib/learn/engine.js';
import type { MapName } from './names.js';

export type MetroMap = Schemas['MetroMap'];
type Card = Schemas['QuizCard'];
// The order of the metro card's steps, each with its own levels and progress.
export const metroTopics = ['metro-lines', 'metro-stations', 'metro-names'] as const;
export type MetroTopic = (typeof metroTopics)[number];
export const isMetroTopic = (topic?: string): topic is MetroTopic =>
	metroTopics.some((step) => step === topic);
export const metroKind = (topic: MetroTopic) => (topic === 'metro-stations' ? 'find' : 'name');

export function openingStep<T extends Pick<Card, 'known' | 'count'>>(steps: T[]) {
	return steps.find((step) => step.known < step.count) ?? steps.at(-1);
}

const maps = new Map<string, Promise<MetroMap>>();
export function metroMap(slug: string) {
	let got = maps.get(slug);
	if (!got) {
		got = call(api().GET('/v1/places/{slug}/metro', { params: { path: { slug } } }));
		got.catch(() => maps.delete(slug));
		maps.set(slug, got);
	}
	return got;
}

export function stationInfo(map: MetroMap | undefined, slug: string, quizReveal = false) {
	for (const line of map?.lines ?? []) {
		const i = line.stations.findIndex((station) => station.slug === slug);
		if (i >= 0) {
			const start = Math.max(0, Math.min(i - 2, line.stations.length - 5));
			const nearby = quizReveal
				? line.stations.slice(start, start + 5)
				: line.stations.slice(Math.max(0, i - 1), i + 2);
			return {
				line,
				station: line.stations[i],
				neighbours: nearby.filter((s) => s.slug !== slug)
			};
		}
	}
}

export function nearestStations(map: MetroMap, slug: string, count: number) {
	const tiles = map.lines.flatMap((line) => line.stations.map((s) => ({ slug: s.slug, label: s })));
	return neighbours(tiles, slug, count).map((s) => s.slug);
}

/** Required names can move to either side of their visible dot. Other names stay local. */
export function stationLabel(
	dot: Pick<MapName, 'slug' | 'name' | 'x' | 'y' | 'w' | 'h'>,
	scale: number,
	required: boolean
): MapName {
	const { x, y, w, h } = dot;
	if (required) return { ...dot, minZoom: 1, outside: true, main: { x, y, w: 0, h: 0 }, rings: [] };

	const dx = (w + 10) / scale,
		dy = (h + 10) / scale;
	return {
		...dot,
		x: x + (w / 2 + 7) / scale,
		minZoom: 1,
		main: { x: x - dx, y: y - dy, w: dx * 2, h: dy * 2 },
		rings: [
			[
				[x - dx, y - dy],
				[x + dx, y - dy],
				[x + dx, y + dy],
				[x - dx, y + dy]
			]
		]
	};
}
