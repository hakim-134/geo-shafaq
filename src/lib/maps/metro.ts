import { api, call, type Schemas } from '#lib/api/client.js';
import { neighbours } from '#lib/learn/engine.js';
import type { MapName } from './names.js';

export type MetroMap = Schemas['MetroMap'];
export type MetroLine = MetroMap['lines'][number];
export type MetroStation = MetroLine['stations'][number];
type Text = Schemas['Text'];
type Card = Schemas['QuizCard'];
// The order of the metro card's steps, each with its own levels and progress (decision 0044).
export const metroTopics = [
	'metro-lines',
	'metro-stations',
	'metro-meetings',
	'metro-neighbours',
	'metro-order',
	'metro-names'
] as const;
export type MetroTopic = (typeof metroTopics)[number];
export const isMetroTopic = (topic?: string): topic is MetroTopic =>
	metroTopics.some((step) => step === topic);
/** How each step is asked, as the server sets it for a room: a tap on the map, or keys under it. */
export const metroKind = (topic: MetroTopic) =>
	topic === 'metro-stations' || topic === 'metro-meetings' || topic === 'metro-neighbours'
		? 'find'
		: 'name';
/** Sinov's clock for a question, as the server's race clock (RoomRace): milliseconds. */
export function metroClock(topic: MetroTopic) {
	switch (topic) {
		case 'metro-stations':
		case 'metro-meetings':
			return 15000;
		case 'metro-neighbours':
			return 20000;
		case 'metro-order':
			return 60000;
		default:
			return 10000;
	}
}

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

/** A line's name without "yo‘li", "line", "линия": "Chilonzor", "Circle", "Чиланзарская". */
export function lineShort(line: Pick<MetroLine, 'name'>): Text {
	const { uz, ru, en } = line.name;
	return {
		uz: uz.replace(/ yo‘li$/, ''),
		ru: ru.replace(/ линия$/, ''),
		en: en.replace(/ line$/, '')
	};
}

// ---------- the questions (QuizItem.id), as the server asks and judges them ----------

/** What a metro item asks: steps 1, 2 and 6 about one station; 3 a meeting of two lines or a
 *  meeting station's pair; 4 a station's neighbours; 5 a stretch of a line in order. */
export type MetroQuestion =
	| { kind: 'station'; station: MetroStation; line: MetroLine; askLine: boolean }
	| { kind: 'meet'; lines: [MetroLine, MetroLine]; pair: [MetroStation, MetroStation] }
	| { kind: 'pair'; station: MetroStation; line: MetroLine; pair: MetroStation }
	| { kind: 'side'; station: MetroStation; line: MetroLine; neighbours: MetroStation[] }
	| { kind: 'order'; line: MetroLine; stations: MetroStation[] };

function lineOf(map: MetroMap, slug: string) {
	for (const line of map.lines) {
		const i = line.stations.findIndex((s) => s.slug === slug);
		if (i >= 0) return { line, i };
	}
}

/** The other station of a meeting, when the station is at one. */
export function meetingPair(map: MetroMap, slug: string) {
	return map.meetings.find((pair) => pair.includes(slug))?.find((s) => s !== slug);
}

export function metroQuestion(map: MetroMap | undefined, id: string): MetroQuestion | undefined {
	if (!map) return;
	const station = (slug: string) => {
		const at = lineOf(map, slug);
		return at && { station: at.line.stations[at.i], line: at.line, i: at.i };
	};
	let m = /^metro(line|name|side|pair)?-(.+)$/.exec(id);
	if (m) {
		const at = station(`metro-${m[2]}`);
		if (!at) return;
		if (m[1] === 'pair') {
			const pair = meetingPair(map, at.station.slug);
			const other = pair ? station(pair) : undefined;
			if (!other) return;
			return { kind: 'pair', station: at.station, line: at.line, pair: other.station };
		}
		if (m[1] === 'side')
			return {
				kind: 'side',
				station: at.station,
				line: at.line,
				neighbours: at.line.stations.filter((_, j) => Math.abs(j - at.i) === 1)
			};
		return { kind: 'station', station: at.station, line: at.line, askLine: m[1] === 'line' };
	}
	m = /^metromeet-([a-z]+)-([a-z]+)$/.exec(id);
	if (m) {
		const a = map.lines.find((l) => l.slug === m![1]),
			b = map.lines.find((l) => l.slug === m![2]);
		if (!a || !b) return;
		for (const [x, y] of map.meetings) {
			const sx = station(x),
				sy = station(y);
			if (!sx || !sy) continue;
			if (sx.line === a && sy.line === b)
				return { kind: 'meet', lines: [a, b], pair: [sx.station, sy.station] };
			if (sx.line === b && sy.line === a)
				return { kind: 'meet', lines: [a, b], pair: [sy.station, sx.station] };
		}
		return;
	}
	m = /^metroorder-([a-z]+)(?:-(\d+)-(\d+))?$/.exec(id);
	if (m) {
		const line = map.lines.find((l) => l.slug === m![1]);
		if (!line) return;
		const from = m[2] ? Number(m[2]) : 1,
			to = m[3] ? Number(m[3]) : line.stations.length;
		if (from < 1 || to > line.stations.length || to - from < 1) return;
		return { kind: 'order', line, stations: line.stations.slice(from - 1, to) };
	}
}

/** Kesishmalar's groups (`Groups`): a meeting's two questions, "where do these lines meet?"
 *  and "X joins which station?", are one group, never asked one after the other. */
export function metroGroups(map: MetroMap | undefined, ids: readonly string[]) {
	const groups: Record<string, string> = {};
	for (const id of ids) {
		const q = metroQuestion(map, id);
		const pair = q?.kind === 'meet' ? q.pair : q?.kind === 'pair' ? [q.station, q.pair] : undefined;
		if (pair)
			groups[id] = pair
				.map((s) => s.slug)
				.sort()
				.join('|');
	}
	return groups;
}

/** The right answer as the server keeps it (`learn.Item.Answer`): a station or a line's slug;
 *  "a|b" either station of a meeting; "a+b" the neighbours as a set; "a>b>c" a stretch in order. */
export function metroTarget(q: MetroQuestion) {
	switch (q.kind) {
		case 'station':
			return q.askLine ? q.line.slug : q.station.slug;
		case 'meet':
			return q.pair.map((s) => s.slug).join('|');
		case 'pair':
			return q.pair.slug;
		case 'side':
			return q.neighbours
				.map((s) => s.slug)
				.sort()
				.join('+');
		case 'order':
			return q.stations.map((s) => s.slug).join('>');
	}
}

/** The server's judge (`learn.Right`): a pick (`RoomRaceAnswer.pick`) against a target. */
export function metroJudge(target: string, pick: string) {
	if (!pick || !target) return false;
	if (target.includes('>')) {
		const want = target.split('>'),
			got = pick.split('>');
		return (
			got.length === want.length &&
			(got.every((s, i) => s === want[i]) || got.every((s, i) => s === want[want.length - 1 - i]))
		);
	}
	if (target.includes('+')) {
		const want = new Set(target.split('+')),
			got = pick.split('+');
		return (
			got.length === want.size && new Set(got).size === got.length && got.every((s) => want.has(s))
		);
	}
	if (target.includes('|')) return target.split('|').includes(pick);
	return pick === target;
}

/** Right or wrong, as the server judges a race's answer: from the item's id and the map. */
export function metroRight(itemId: string, pick: string, map: MetroMap | undefined) {
	const q = metroQuestion(map, itemId);
	return !!q && metroJudge(metroTarget(q), pick);
}

const each = (f: (lang: keyof Text) => string): Text => ({ uz: f('uz'), ru: f('ru'), en: f('en') });

/** An item as the server names it (`QuizItem`), for a shared race's page. */
export function metroItem(map: MetroMap, id: string) {
	const q = metroQuestion(map, id);
	if (!q) return;
	switch (q.kind) {
		case 'station':
			return {
				id,
				name: q.station.name,
				place: id.startsWith('metro-') ? undefined : q.station.slug
			};
		case 'side':
		case 'pair':
			return { id, name: q.station.name, place: q.station.slug };
		case 'meet':
			return { id, name: each((l) => `${q.lines[0].name[l]} ↔ ${q.lines[1].name[l]}`) };
		case 'order':
			return {
				id,
				name:
					q.stations.length === q.line.stations.length
						? q.line.name
						: each(
								(l) => `${q.line.name[l]}: ${q.stations[0].name[l]} – ${q.stations.at(-1)!.name[l]}`
							)
			};
	}
}

/** What a race's pick names, tap by tap: a line, or the stations in the order tapped. */
export function metroPickNames(map: MetroMap, pick: string) {
	const line = map.lines.find((l) => l.slug === pick);
	if (line) return { taps: [line.name], joiner: '' };
	const joiner = pick.includes('>') ? ' › ' : pick.includes('+') ? ' + ' : '';
	const taps = pick
		.split(/[>+]/)
		.map((slug) => lineOf(map, slug))
		.map((at) => (at ? at.line.stations[at.i].name : undefined));
	return { taps, joiner };
}

// ---------- what the metro's map shows ----------

/** How the metro is drawn for a question or a face: which lines keep their colour, which dots
 *  are lit, found (green), missed (red) or blinking (the right answer after a miss), which bars
 *  of a meeting are lit, which stations are named, and what the camera frames. */
export type MetroScene = {
	lines?: string[]; // in colour; the rest grey. Absent: every line in colour
	stretch?: { line: string; stations: string[] }; // only this part of its line bold
	lit?: string[]; // the asked station: gold
	pulse?: boolean; // its halo breathes (while asking)
	picked?: string; // the tapped dot, before "Tasdiqlash"
	found?: string[];
	wrong?: string[];
	blink?: string[];
	bars?: string[]; // a meeting's bar is lit when one of its stations is here
	named?: string[];
	frame?: string[];
};

/** A station and the ones next to it on its line: what frames it. */
const around = (map: MetroMap, slug: string) => {
	const at = stationInfo(map, slug);
	return at ? [slug, ...at.neighbours.map((s) => s.slug)] : [slug];
};
const slugs = (stations: MetroStation[]) => stations.map((s) => s.slug);

/** The metro's map for steps 3, 4 and 5: while asking (taps so far, the dot picked) and after
 *  the answer (`miss` the wrong tap, if any). */
export function questionScene(
	map: MetroMap,
	q: Exclude<MetroQuestion, { kind: 'station' }>,
	at: { phase: 'ask' | 'right' | 'wrong'; picked?: string; taps: string[]; miss?: string }
): MetroScene {
	const asking = at.phase === 'ask',
		right = at.phase === 'right';
	const miss = !asking && at.miss ? [at.miss] : [];
	switch (q.kind) {
		case 'meet':
		case 'pair': {
			const pair = q.kind === 'meet' ? slugs(q.pair) : [q.station.slug, q.pair.slug];
			const lines = q.kind === 'meet' ? q.lines.map((l) => l.slug) : undefined;
			// the named station is not lit while asked: its pair is the dot beside it
			const lit = q.kind === 'pair' && !asking ? [q.station.slug] : [];
			if (asking) return { lines, lit, pulse: true, picked: at.picked };
			const answer = q.kind === 'meet' ? pair : [q.pair.slug];
			return {
				lines,
				lit,
				found: right ? answer : [],
				blink: right ? [] : answer,
				wrong: miss,
				bars: pair,
				named: pair, // the miss is named by the map's "Bu — …", as in step 2
				frame: [...pair.flatMap((s) => around(map, s)), ...miss]
			};
		}
		case 'side': {
			const station = q.station.slug,
				all = slugs(q.neighbours);
			if (asking)
				return { lit: [station], pulse: true, found: at.taps, named: [station, ...at.taps] };
			return {
				lit: [station],
				found: right ? all : at.taps,
				blink: right ? [] : all.filter((s) => !at.taps.includes(s)),
				wrong: miss,
				named: [station, ...all],
				// two each side on its line, as steps 1, 2 and 6 frame a station
				frame: [
					station,
					...(stationInfo(map, station, true)?.neighbours.map((s) => s.slug) ?? []),
					...miss
				]
			};
		}
		case 'order': {
			const all = slugs(q.stations);
			const drawn = {
				lines: [q.line.slug],
				stretch: { line: q.line.slug, stations: all },
				frame: all
			};
			if (asking) return { ...drawn, found: at.taps, named: at.taps };
			return {
				...drawn,
				found: right ? all : at.taps,
				wrong: miss,
				blink: right ? [] : all.filter((s) => !at.taps.includes(s) && !miss.includes(s)),
				named: all
			};
		}
	}
}

/** A race's question, opened in its review: the right answer and the racers' wrong taps. */
export function reviewScene(map: MetroMap, id: string, picks: string[]): MetroScene | undefined {
	const q = metroQuestion(map, id);
	if (!q) return;
	const stations = new Set(map.lines.flatMap((l) => slugs(l.stations)));
	// each wrong pick's last tap: the one that ended it
	const missed = [
		...new Set(picks.map((p) => p.split(/[>+]/).at(-1) ?? '').filter((s) => stations.has(s)))
	];
	switch (q.kind) {
		case 'station': {
			const s = q.station.slug;
			const wrong = q.askLine ? [] : missed.filter((p) => p !== s);
			return {
				lines: q.askLine ? [q.line.slug] : undefined,
				lit: q.askLine ? [s] : [],
				found: q.askLine ? [] : [s],
				wrong,
				named: [s, ...wrong],
				frame: [...around(map, s), ...wrong]
			};
		}
		case 'order':
			return questionScene(map, q, { phase: 'right', taps: [] });
		default: {
			const scene = questionScene(map, q, { phase: 'right', taps: [] });
			const answer = new Set([...(scene.found ?? []), ...(scene.lit ?? [])]);
			const wrong = missed.filter((p) => !answer.has(p));
			return {
				...scene,
				wrong,
				named: [...(scene.named ?? []), ...wrong],
				frame: [...(scene.frame ?? []), ...wrong]
			};
		}
	}
}

/** An item's face: the city, its lines thin; a station's own line in colour and its dot lit, a
 *  meeting's two lines in colour, a stretch bold on its line. */
export function metroFace(map: MetroMap | undefined, id: string): MetroScene | undefined {
	const q = metroQuestion(map, id);
	if (!q) return;
	switch (q.kind) {
		case 'meet':
			return { lines: q.lines.map((l) => l.slug) };
		case 'order':
			return {
				lines: [q.line.slug],
				stretch:
					q.stations.length < q.line.stations.length
						? { line: q.line.slug, stations: slugs(q.stations) }
						: undefined
			};
		default:
			return { lines: [q.line.slug], lit: [q.station.slug] };
	}
}

/** The track between two stations of a line (by their places along it), as an SVG path. */
export function stretchTrack(line: Pick<MetroLine, 'd' | 'stations'>, from: string, to: string) {
	const pts = (line.d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
	const track: [number, number][] = [];
	for (let i = 0; i + 1 < pts.length; i += 2) track.push([pts[i], pts[i + 1]]);
	if (track.length < 2) return '';
	// each station's place along the track, never behind the one before it
	let seg = 0;
	const along = line.stations.map((s) => {
		let best = { seg, t: 0, d: Infinity };
		for (let i = seg; i + 1 < track.length; i++) {
			const [ax, ay] = track[i],
				[bx, by] = track[i + 1];
			const dx = bx - ax,
				dy = by - ay,
				len = dx * dx + dy * dy;
			const t = len ? Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.y - ay) * dy) / len)) : 0;
			const d = Math.hypot(ax + dx * t - s.x, ay + dy * t - s.y);
			if (d < best.d) best = { seg: i, t, d };
		}
		seg = best.seg;
		return best;
	});
	const i = line.stations.findIndex((s) => s.slug === from),
		j = line.stations.findIndex((s) => s.slug === to);
	if (i < 0 || j < 0) return '';
	const [a, b] = i <= j ? [along[i], along[j]] : [along[j], along[i]];
	const at = ({ seg, t }: { seg: number; t: number }) => {
		const [ax, ay] = track[seg],
			[bx, by] = track[seg + 1];
		return [ax + (bx - ax) * t, ay + (by - ay) * t];
	};
	const path = [at(a), ...track.slice(a.seg + 1, b.seg + 1), at(b)];
	const r = (n: number) => Math.round(n * 100) / 100;
	return path.map(([x, y], k) => `${k ? 'L' : 'M'}${r(x)} ${r(y)}`).join(' ');
}

/** A station's name where it only shows if it fits (the card's browsing): to the right of its
 *  dot, its room the dot's own. */
export function stationLabel(
	dot: Pick<MapName, 'slug' | 'name' | 'x' | 'y' | 'w' | 'h'>,
	scale: number
): MapName {
	const { x, y, w, h } = dot;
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

type Spot = { x: number; y: number };
type Box = Spot & { w: number; h: number };
/** A dot on the screen: its centre and radius, in pixels. */
export type ScreenDot = Spot & { slug: string; r: number };
const overlap = (a: Box, b: Box) =>
	a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const gap = (p: Spot, b: Box) => ({
	x: Math.max(b.x - p.x, 0, p.x - b.x - b.w),
	y: Math.max(b.y - p.y, 0, p.y - b.y - b.h)
});
const away = (p: Spot, b: Box) => Math.hypot(gap(p, b).x, gap(p, b).y);
// round a dot: right, left, the corners, above, below; a second ring a little further out
const SIDES = [
	[1, 0, 0],
	[-1, 0, 0.3],
	[1, -1, 0.8],
	[1, 1, 0.8],
	[-1, -1, 1],
	[-1, 1, 1],
	[0, -1, 1.2],
	[0, 1, 1.2]
] as const;

/** Where the asked and answered stations' names go at a reveal (screen pixels, each the centre of
 *  its name, in the order given; one with no room is left out): beside its own dot, never nearer
 *  another named dot than its own, nor plainly nearer any other dot (a meeting's pair aside); off
 *  every dot, name and `blocked` (the pill, the keys, the caption), inside `view`; the side off
 *  the tracks first. A long name that finds no room in one line tries two (`sizes[1]`). */
export function placeStationNames(
	names: (ScreenDot & { sizes: { w: number; h: number }[] })[],
	dots: ScreenDot[],
	tracks: Spot[],
	view: Box,
	blocked: Box[]
) {
	const named = new Set(names.map((n) => n.slug));
	const taken: Box[] = [];
	const out: (Spot & { slug: string; lines: number })[] = [];
	for (const n of names) {
		const tries = [false, true].flatMap((loose) =>
			n.sizes.map((size, i) => ({ size, loose, lines: i + 1 }))
		);
		for (const { size, loose, lines } of tries) {
			const box = besideDot(n, size, loose);
			if (!box) continue;
			taken.push(box);
			out.push({ slug: n.slug, x: box.x + box.w / 2, y: box.y + box.h / 2, lines });
			break;
		}
	}
	return out;

	// the best free box round the dot; `loose`: other unnamed dots may be as near as its own
	function besideDot(n: ScreenDot, { w, h }: { w: number; h: number }, loose: boolean) {
		let best: { box: Box; score: number } | undefined;
		for (const [ring, extra] of [
			[0, 0],
			[1, 6],
			[2, h + 2]
		])
			for (const [dx, dy, preference] of SIDES) {
				const d = n.r + 3 + extra,
					corner = dx && dy ? 0.7 : 1;
				const box = {
					x: n.x + dx * (d * corner + w / 2) - w / 2,
					y: n.y + dy * (d * corner + h / 2) - h / 2,
					w,
					h
				};
				if (
					box.x < view.x ||
					box.y < view.y ||
					box.x + box.w > view.x + view.w ||
					box.y + box.h > view.y + view.h ||
					blocked.some((b) => overlap(box, b)) ||
					taken.some((b) => overlap(box, b))
				)
					continue;
				const own = away(n, box),
					ownGap = gap(n, box).y,
					middle = { x: box.x + w / 2, y: box.y + h / 2 },
					ownMiddle = Math.hypot(n.x - middle.x, n.y - middle.y);
				let score = preference + ring * 1.5,
					fair = true;
				for (const o of dots) {
					if (o.slug === n.slug) continue;
					const far = away(o, box),
						{ x: gx, y: gy } = gap(o, box);
					// another dot the name could be read as: about as near as its own, on the name's
					// row by one of its ends, under or over it, or (at a corner) nearer its middle
					const doubt =
						far < own + 6 ||
						(gy <= 3 && gx < 24) ||
						(gx === 0 && gy < ownGap + 10) ||
						(!!dx && !!dy && Math.hypot(o.x - middle.x, o.y - middle.y) < ownMiddle);
					if (!doubt) continue;
					// a meeting's two dots side by side: the name only nearer its own; any other named
					// dot never; an unnamed one only when loose, as a doubt
					const pair = Math.hypot(o.x - n.x, o.y - n.y) < n.r + o.r + 4;
					if (far < o.r + 1 || (pair ? far <= own : named.has(o.slug) || !loose)) fair = false;
					else score += 3;
				}
				if (!fair) continue;
				const inside = tracks.filter(
					(t) => t.x > box.x && t.x < box.x + box.w && t.y > box.y && t.y < box.y + box.h
				).length;
				score += Math.min(4, inside * 0.4);
				if (!best || score < best.score) best = { box, score };
			}
		return best?.box;
	}
}
