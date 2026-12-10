type Point = { x: number; y: number };
export type Rect = Point & { w: number; h: number };
export type Camera = Point & { k: number };
type Ring = [number, number][];
type Span = [number, number];
export type MapName = Point & {
	slug: string;
	name: string;
	w: number;
	h: number;
	minZoom: number;
	outside?: boolean; // this name can extend beyond its shape
	main: Rect;
	rings: Ring[];
};

const ladder = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 24];
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high));

// At this row, the even-odd crossings give the filled spans. Remove the horizontal
// projection of every border passing through the text's height, including entire holes.
// Any remaining span can contain the whole rectangle, even on a concave coastline.
function nearestX(
	rings: Ring[],
	y: number,
	w: number,
	h: number,
	preferred: number,
	main: Rect,
	occupied: Rect[]
) {
	const crossings: number[] = [],
		borders: Span[] = [];
	const top = y - h / 2,
		bottom = y + h / 2;
	for (const ring of rings) {
		for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
			const [x1, y1] = ring[j],
				[x2, y2] = ring[i];
			if (Math.max(y1, y2) <= top || Math.min(y1, y2) >= bottom) continue;
			if (y1 === y2) {
				borders.push([Math.min(x1, x2), Math.max(x1, x2)]);
				continue;
			}
			const xAt = (row: number) => x1 + (x2 - x1) * clamp((row - y1) / (y2 - y1), 0, 1);
			if (y1 > y !== y2 > y) crossings.push(xAt(y));
			const a = xAt(top),
				b = xAt(bottom);
			borders.push([Math.min(a, b), Math.max(a, b)]);
		}
	}
	for (const r of occupied) {
		if (r.y < bottom && top < r.y + r.h) borders.push([r.x, r.x + r.w]);
	}
	crossings.sort((a, b) => a - b);
	borders.sort((a, b) => a[0] - b[0]);
	let best: number | undefined;
	function consider(left: number, right: number) {
		if (right - left < w) return;
		const x = clamp(preferred, left + w / 2, right - w / 2);
		if (best === undefined || Math.abs(x - preferred) < Math.abs(best - preferred)) best = x;
	}
	for (let i = 0; i + 1 < crossings.length; i += 2) {
		let left = Math.max(main.x, crossings[i]);
		const right = Math.min(main.x + main.w, crossings[i + 1]);
		for (const [a, b] of borders) {
			if (a >= right || left >= right) break;
			if (b <= left) continue;
			consider(left, a);
			left = Math.max(left, b);
		}
		consider(left, right);
	}
	return best;
}

// Scan rows outward from the preferred point. Each row gives its closest free x directly.
// Once the remaining rows are farther away than the best fit, the search is complete.
function nearestFit(
	rings: Ring[],
	main: Rect,
	label: Point,
	w: number,
	h: number,
	step: number,
	occupied: Rect[],
	dust = 0
) {
	if (w > main.w || h > main.h) return;
	// Holes and islands under a few screen pixels (a continent's lakes) would split every row
	// into gaps too narrow for a name; on screen they are dust, so the name may lie over them.
	if (dust > 0)
		rings = rings.filter((ring) => {
			let x0 = Infinity,
				y0 = Infinity,
				x1 = -Infinity,
				y1 = -Infinity;
			for (const [x, y] of ring) {
				x0 = Math.min(x0, x);
				y0 = Math.min(y0, y);
				x1 = Math.max(x1, x);
				y1 = Math.max(y1, y);
			}
			return x1 - x0 >= dust || y1 - y0 >= dust;
		});
	const top = main.y + h / 2,
		bottom = main.y + main.h - h / 2;
	const center = clamp(label.y, top, bottom);
	let best: Point | undefined,
		distance = Infinity;
	function tryRow(y: number) {
		if (Math.abs(y - label.y) >= distance) return;
		const x = nearestX(rings, y, w, h, label.x, main, occupied);
		if (x === undefined) return;
		const d = Math.hypot(x - label.x, y - label.y);
		if (d < distance) {
			best = { x, y };
			distance = d;
		}
	}
	tryRow(center);
	// Include each limiting row once, even when the space is narrower than a step.
	for (let offset = 0; offset < distance; offset += step) {
		if (center - offset <= top && center + offset >= bottom) break;
		if (center - offset > top) tryRow(Math.max(top, center - (offset + step)));
		if (center + offset < bottom) tryRow(Math.min(bottom, center + (offset + step)));
	}
	return best;
}

export function fitName(
	rings: Ring[],
	main: Rect,
	label: Point,
	width: number,
	height: number,
	homeScale: number,
	maxZoom: number,
	rowStep = 5
) {
	for (const rung of ladder) {
		const minZoom = Math.min(rung, maxZoom),
			scale = homeScale * minZoom;
		const fit = nearestFit(
			rings,
			main,
			label,
			width / scale,
			height / scale,
			rowStep / scale,
			[],
			3 / scale
		);
		if (fit) return { ...fit, minZoom };
		if (minZoom === maxZoom) break;
	}
}

// `screen` is where names may go, in the map's pixels: its box, or the whole screen round it
// (the wide map, zoomed in).
export function visibleNames(
	names: MapName[],
	at: Camera,
	homeScale: number,
	screen: Rect,
	obstacles: Rect[],
	relocate = true
) {
	// All fit and collision tests use map coordinates at the resting camera.
	const toMap = (r: Rect): Rect => ({
		x: (r.x - at.x) / at.k,
		y: (r.y - at.y) / at.k,
		w: r.w / at.k,
		h: r.h / at.k
	});
	const view = toMap({ x: screen.x + 4, y: screen.y + 4, w: screen.w - 8, h: screen.h - 8 });
	const occupied = obstacles.map(toMap);
	const placed: MapName[] = [];
	const fallback: MapName[] = [];

	function nameBox(name: MapName, anchor: Point): Rect {
		const w = name.w / at.k,
			h = name.h / at.k;
		return { x: anchor.x - w / 2, y: anchor.y - h / 2, w, h };
	}

	function available(box: Rect) {
		return (
			box.x >= view.x &&
			box.y >= view.y &&
			box.x + box.w <= view.x + view.w &&
			box.y + box.h <= view.y + view.h &&
			!occupied.some(
				(r) => box.x < r.x + r.w && r.x < box.x + box.w && box.y < r.y + r.h && r.y < box.y + box.h
			)
		);
	}

	function placeFallback(name: MapName) {
		const { main } = name;
		const x = Math.max(view.x, main.x),
			y = Math.max(view.y, main.y);
		const w = Math.min(view.x + view.w, main.x + main.w) - x,
			h = Math.min(view.y + view.h, main.y + main.h) - y;
		const spot = nearestFit(
			name.rings,
			{ x, y, w, h },
			{ x: x + w / 2, y: y + h / 2 },
			name.w / at.k,
			name.h / at.k,
			8 / at.k,
			occupied,
			3 / at.k
		);
		if (!spot) return;
		occupied.push(nameBox(name, spot));
		placed.push({ ...name, ...spot });
	}

	for (const name of names) {
		if (name.outside) {
			// Home keeps its name even when only its outline fits. Reserve it before fitting
			// neighbours, anchored to visible land and clear of the map controls.
			const { main } = name;
			if (
				main.x + main.w < view.x ||
				main.x > view.x + view.w ||
				main.y + main.h < view.y ||
				main.y > view.y + view.h
			)
				continue;
			const { w, h } = nameBox(name, name);
			const x = clamp(name.x, view.x + w / 2, view.x + view.w - w / 2);
			const y = clamp(name.y, view.y + h / 2, view.y + view.h - h / 2);
			const anchor = { x, y };
			const right = view.x + view.w,
				bottom = view.y + view.h;
			const screen: Ring = [
				[view.x, view.y],
				[right, view.y],
				[right, bottom],
				[view.x, bottom]
			];
			const spot = available(nameBox(name, anchor))
				? anchor
				: (nearestFit([screen], view, anchor, w, h, 1 / at.k, occupied) ?? anchor);
			occupied.push(nameBox(name, spot));
			placed.push({ ...name, ...spot });
			continue;
		}
		if (name.minZoom * homeScale > at.k) continue;
		const box = nameBox(name, name);
		if (!available(box)) {
			if (relocate) fallback.push(name);
			continue;
		}
		occupied.push(box);
		placed.push(name);
	}
	for (const name of fallback) placeFallback(name);
	return placed;
}
