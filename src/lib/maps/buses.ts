// Tashkent's buses (P1111 3.5): their lines in the frame of the city's own map, and where a
// route's stop names go after an answer.
import { api, call, type Schemas } from '#lib/api/client.js';
import type { Rect } from './names.js';

export type BusMap = Schemas['BusMap'];
export type BusRoute = Schemas['BusRoute'];
type Point = { x: number; y: number };

// The same for everyone and never changing while the page lives: fetched once, kept.
const maps = new Map<string, Promise<BusMap>>();
export function busMap(slug: string): Promise<BusMap> {
	let got = maps.get(slug);
	if (!got) {
		got = call(api().GET('/v1/places/{slug}/buses', { params: { path: { slug } } }));
		got.catch(() => maps.delete(slug)); // a failed answer is asked again next time
		maps.set(slug, got);
	}
	return got;
}

const overlaps = (a: Rect, b: Rect) =>
	a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const within = (r: Rect, view: Rect) =>
	r.x >= view.x && r.y >= view.y && r.x + r.w <= view.x + view.w && r.y + r.h <= view.y + view.h;

/** Does the segment from a to b pass through the rectangle? (Liang–Barsky) */
export function crosses(r: Rect, a: Point, b: Point) {
	const dx = b.x - a.x,
		dy = b.y - a.y;
	let t0 = 0,
		t1 = 1;
	for (const [p, q] of [
		[-dx, a.x - r.x],
		[dx, r.x + r.w - a.x],
		[-dy, a.y - r.y],
		[dy, r.y + r.h - a.y]
	]) {
		if (p === 0) {
			if (q < 0) return false;
			continue;
		}
		const t = q / p;
		if (p < 0) {
			if (t > t1) return false;
			t0 = Math.max(t0, t);
		} else {
			if (t < t0) return false;
			t1 = Math.min(t1, t);
		}
	}
	return true;
}

/** Small squares along a line on screen, every `step` pixels however dense its points, and one
 * at its end: room the map's names keep clear. */
export function alongLine(line: Point[], step = 8, size = 12): Rect[] {
	const out: Rect[] = [];
	let last: Point | undefined;
	const at = (p: Point) => {
		out.push({ x: p.x - size / 2, y: p.y - size / 2, w: size, h: size });
		last = p;
	};
	if (line[0]) at(line[0]);
	let next = step; // how far along the current segment the next square goes
	for (let i = 1; i < line.length; i++) {
		const a = line[i - 1],
			b = line[i],
			d = Math.hypot(b.x - a.x, b.y - a.y);
		for (; next <= d; next += step)
			at({ x: a.x + ((b.x - a.x) * next) / d, y: a.y + ((b.y - a.y) * next) / d });
		next -= d;
	}
	const end = line.at(-1);
	if (end && last && Math.hypot(end.x - last.x, end.y - last.y) > 1) at(end);
	return out;
}

/** A stop's dot on screen and its name's size; the two ends are `end`. */
export type StopLabel = Point & { w: number; h: number; end: boolean };

/**
 * Where each stop's name goes on screen (null: left out, and its dot with it). A name takes the
 * first place round its dot, nearest first (the four sides, the corners, above or below running
 * off either side of the dot, then the same a step and two steps further out), that stays inside
 * `view`, keeps a gap from every other name, covers no other stop's dot nor `blocked`, and keeps
 * off the line. The ends go first and are always named (with no clean place, the one that covers
 * least); then the middle stops, the one with the fewest places left first. A middle stop with no
 * place left is dropped, and the room its dot took is free for the others.
 */
export function placeStops(
	stops: StopLabel[],
	line: Point[],
	view: Rect,
	blocked: Rect[] = [],
	dot = 7
): (Rect | null)[] {
	const GAP = 3; // names never touch
	const near = (a: Rect, b: Rect, gap: number) =>
		a.x < b.x + b.w + gap &&
		b.x < a.x + a.w + gap &&
		a.y < b.y + b.h + gap &&
		b.y < a.y + a.h + gap;
	const dots = stops.map((s) => ({ x: s.x - dot, y: s.y - dot, w: 2 * dot, h: 2 * dot }));
	const dropped = new Set<number>();
	const names: Rect[] = [];
	// the name's halo is part of it: a line just past its letters still runs under the halo
	const onLine = (r: Rect) => {
		const halo = { x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 };
		for (let i = 1; i < line.length; i++) if (crosses(halo, line[i - 1], line[i])) return true;
		return false;
	};
	const covers = (r: Rect, own: number) =>
		names.filter((n) => near(n, r, GAP)).length +
		dots.filter((d, j) => j !== own && !dropped.has(j) && overlaps(d, r)).length +
		blocked.filter((b) => overlaps(b, r)).length;
	const places = (s: StopLabel): Rect[] => {
		const { w, h } = s,
			out: Point[] = [];
		for (const d of [dot + 3, dot + 11, dot + 21]) {
			const c = d * 0.75;
			out.push(
				{ x: s.x + d, y: s.y - h / 2 },
				{ x: s.x - d - w, y: s.y - h / 2 },
				{ x: s.x - w / 2, y: s.y - d - h },
				{ x: s.x - w / 2, y: s.y + d },
				{ x: s.x + c, y: s.y - c - h },
				{ x: s.x - c - w, y: s.y - c - h },
				{ x: s.x + c, y: s.y + c },
				{ x: s.x - c - w, y: s.y + c },
				{ x: s.x - dot, y: s.y - d - h },
				{ x: s.x + dot - w, y: s.y - d - h },
				{ x: s.x - dot, y: s.y + d },
				{ x: s.x + dot - w, y: s.y + d }
			);
		}
		return out.map((p) => ({ ...p, w, h }));
	};
	const free = (i: number) =>
		places(stops[i]).filter((r) => within(r, view) && !covers(r, i) && !onLine(r));
	const into = (r: Rect): Rect => ({
		...r,
		x: Math.min(Math.max(r.x, view.x), view.x + view.w - r.w),
		y: Math.min(Math.max(r.y, view.y), view.y + view.h - r.h)
	});
	const out: (Rect | null)[] = stops.map(() => null);
	const put = (i: number, r: Rect) => {
		names.push(r);
		out[i] = r;
	};
	const last = stops.length - 1;
	for (const i of [...new Set([0, last])].filter((i) => i >= 0)) {
		const pick =
			free(i)[0] ??
			places(stops[i])
				.map(into)
				.reduce((a, b) => {
					const cost = (r: Rect) => 10 * covers(r, -1) + Number(onLine(r)); // its own dot too
					return cost(b) < cost(a) ? b : a;
				});
		put(i, pick);
	}
	let left = [...stops.keys()].filter((i) => i > 0 && i < last);
	while (left.length) {
		const options = left.map((i) => ({ i, at: free(i) }));
		const stuck = options.find((o) => !o.at.length);
		if (stuck) dropped.add(stuck.i);
		else {
			const next = options.reduce((a, b) => (b.at.length < a.at.length ? b : a));
			put(next.i, next.at[0]);
		}
		left = left.filter((i) => !dropped.has(i) && !out[i]);
	}
	return out;
}

/** The keys of a bus question: as many columns as fit a number well (3, or 2 for 2 and 4). */
export const busColumns = (keys: number) => (keys === 2 || keys === 4 ? 2 : 3);
