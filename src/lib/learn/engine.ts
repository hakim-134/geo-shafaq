export type Mode = 'learn' | 'test';
export type Kind = 'find' | 'name';

export function shuffled<T>(items: readonly T[], random = Math.random): T[] {
	const copy = [...items];
	for (let i = copy.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}

export function startSession<T extends { id: string; known: boolean }>(
	items: readonly T[],
	size: number,
	mode: Mode,
	random = Math.random
) {
	const set = shuffled(items.slice(0, size), random);
	const queue =
		mode === 'test' ? set : [...set.filter((i) => !i.known), ...set.filter((i) => i.known)];
	return {
		mode,
		queue: queue.map((i) => i.id),
		size: set.length,
		rights: 0,
		ms: 0,
		attempts: 0,
		missed: [] as string[]
	};
}

export function answer(session: ReturnType<typeof startSession>, right: boolean, elapsed: number) {
	const [id, ...queue] = session.queue;
	if (!id) throw new Error('Session is finished');
	if (!right && session.mode === 'learn') queue.splice(3, 0, id);
	const missed = !right && !session.missed.includes(id) ? [...session.missed, id] : session.missed;
	return {
		...session,
		queue,
		missed,
		rights: session.rights + Number(right),
		attempts: session.attempts + 1,
		ms: session.ms + Math.max(0, Math.round(elapsed))
	};
}

export const choiceCount = (index: number, size: number) =>
	2 + 2 * Math.min(2, Math.floor((3 * index) / size));

type Tile = { slug: string; label: { x: number; y: number } };
export function neighbours<T extends Tile>(tiles: readonly T[], id: string, count: number) {
	const target = tiles.find((s) => s.slug === id);
	if (!target) return [];
	const distance = (s: T) => Math.hypot(s.label.x - target.label.x, s.label.y - target.label.y);
	return [
		target,
		...tiles
			.filter((s) => s !== target)
			.sort((a, b) => distance(a) - distance(b))
			.slice(0, count - 1)
	];
}
