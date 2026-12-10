// The wide map's fold (P1209 2.1, Keng on a phone): while the map is zoomed in, the panel under
// it (O‘rganish's card, O‘yin's and Do‘stlar's rows, Profil's list) slides down until only its
// first row peeks above the tab bar, so the land and its names get the screen. A page marks the
// panel with `data-fold` (on the box round the map too: then its parts under the map fold) and,
// if its first row is not the obvious one, that row with `data-fold-peek`. Nothing moves in the
// layout: the parts slide (transform) and are cut to the peek row (clip-path), so the map's frame
// and its rest view stay where they are.
import type { Rect } from './names.js';

/** Room kept round the peek row inside the panel, and above the tab bar. */
export const PAD = 12,
	GAP = 10;
const FOLDING = 'data-folding';

type Span = { top: number; bottom: number };

/**
 * Where a part goes: down by `dy` so the peek row (`band`, with its room) ends `GAP` above the
 * bottom of the page (`floor`), and cut to that band. `cut` is the clip's top and bottom insets in
 * the part's own pixels; `shown` the part's visible box once folded (none: wholly cut away).
 */
export function foldPart(part: Rect, band: Span, floor: number) {
	const dy = Math.max(0, floor - GAP - band.bottom);
	const top = Math.min(part.h, Math.max(0, band.top - part.y)),
		bottom = Math.min(part.h, Math.max(0, part.y + part.h - band.bottom));
	const h = part.h - top - bottom;
	return {
		dy,
		cut: { top, bottom },
		shown: h > 0 ? { x: part.x, y: part.y + top + dy, w: part.w, h } : undefined
	};
}

/**
 * The peek row's band: the row and the room round it, never into the next row (`room`: the free
 * space up to the row's neighbours above and below; a menu's rows touch, a card's title has air).
 */
export const bandOf = (row: Rect, room = { above: PAD, below: PAD }): Span => ({
	top: row.y - Math.min(PAD, room.above),
	bottom: row.y + row.h + Math.min(PAD, room.below)
});

// a part's box as at rest: without the slide it may be in the middle of
function restBox(el: Element): Rect {
	const r = el.getBoundingClientRect();
	let dy = 0;
	const moving = el.closest(`[${FOLDING}]`);
	if (moving) dy = new DOMMatrixReadOnly(getComputedStyle(moving).transform).m42;
	return { x: r.left, y: r.top - dy, w: r.width, h: r.height };
}
// the free space round a row, up to its nearest shown neighbours in the same box
function roomOf(row: Element) {
	const r = restBox(row);
	let above = PAD,
		below = PAD;
	for (const other of row.parentElement?.children ?? []) {
		if (other === row || !seen(other)) continue;
		const o = restBox(other);
		if (o.y + o.h <= r.y + 0.5) above = Math.min(above, r.y - (o.y + o.h));
		else if (o.y >= r.y + r.h - 0.5) below = Math.min(below, o.y - (r.y + r.h));
	}
	return { above, below };
}
// the corners of the panel the row lies in (its own, or its nearest painted box's)
function cornersOf(row: Element, part: Element) {
	for (let at: Element | null = row; at; at = at.parentElement) {
		const round = parseFloat(getComputedStyle(at).borderTopLeftRadius) || 0;
		if (round || at === part) return round;
	}
	return 0;
}
const seen = (el: Element) => {
	const s = getComputedStyle(el);
	return s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0';
};
// the first row: the marked one, a title, else the first part, down to a row's height
function peekOf(root: Element, parts: Element[]) {
	const marked = [...root.querySelectorAll('[data-fold-peek], h1')].find(
		(el) => seen(el) && parts.some((part) => part.contains(el))
	);
	if (marked) return marked;
	let row = parts[0];
	while (restBox(row).h > 96 && row.firstElementChild) row = row.firstElementChild;
	return row;
}

/**
 * Folds the marked panels round the map in `frame`; returns how to unfold, or nothing when there
 * is nothing to fold. `lift` is called on a tap on a folded panel (the tap is the fold's alone).
 */
export function foldPage(frame: Element, lift: () => void) {
	const f = restBox(frame);
	const moved: HTMLElement[] = [];
	for (const root of document.querySelectorAll<HTMLElement>('[data-fold]')) {
		const parts = root.contains(frame)
			? [...root.children].filter(
					(c): c is HTMLElement =>
						c instanceof HTMLElement &&
						!c.contains(frame) &&
						seen(c) &&
						restBox(c).y >= f.y + f.h - 1
				)
			: [root];
		if (!parts.length) continue;
		const peek = peekOf(root, parts);
		const band = bandOf(restBox(peek), roomOf(peek));
		const floor = (root.closest('.content') ?? document.documentElement).getBoundingClientRect()
			.bottom;
		for (const part of parts) {
			const box = restBox(part);
			const fold = foldPart(box, band, floor);
			if (fold.dy <= 1) continue;
			// the part with the peek row is cut to its band; the others go wholly
			const own = part.contains(peek);
			const { dy } = fold,
				cut = own ? fold.cut : { top: 0, bottom: box.h },
				shown = own ? fold.shown : undefined;
			const round = own ? cornersOf(peek, part) : 0;
			part.style.setProperty('--fold-y', `${dy}px`);
			part.style.setProperty(
				'--fold-cut',
				`inset(${cut.top}px 0 ${cut.bottom}px 0 round ${round}px)`
			);
			part.style.setProperty('--fold-open', `inset(-80px -80px -80px -80px round ${round}px)`);
			part.dataset.foldFrom = JSON.stringify({ ...box, r: round });
			part.dataset.foldTo = shown ? JSON.stringify({ ...shown, r: round }) : '';
			part.setAttribute(FOLDING, '');
			moved.push(part);
		}
	}
	if (!moved.length) return;
	const html = document.documentElement;
	void html.offsetHeight; // the open cut first, so the slide runs from it
	html.classList.add('map-folded');
	const tap = (e: Event) => {
		if (!(e.target as Element | null)?.closest?.(`[${FOLDING}]`)) return;
		e.preventDefault();
		e.stopPropagation();
		lift();
	};
	document.addEventListener('click', tap, true);
	return () => {
		document.removeEventListener('click', tap, true);
		html.classList.remove('map-folded');
		// after the slide back, the page exactly as it was (unless it folded again meanwhile)
		const slide = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260;
		setTimeout(() => {
			if (html.classList.contains('map-folded')) return;
			for (const part of moved) {
				part.removeAttribute(FOLDING);
				for (const p of ['--fold-y', '--fold-cut', '--fold-open']) part.style.removeProperty(p);
				delete part.dataset.foldFrom;
				delete part.dataset.foldTo;
				if (!part.getAttribute('style')) part.removeAttribute('style');
			}
		}, slide);
	};
}
