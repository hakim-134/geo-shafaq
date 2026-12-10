// The wide map (P1209 2.1, a try): zoomed in, the map runs past its box to the screen's own
// edges, under the page; text and buttons float on it, the land fading out round each. These
// are its pure helpers (rects, the frame's maths, the fog's mask) and the walk that finds the page's
// text and buttons.
import type { Rect } from './names.js';

type Point = { x: number; y: number };
/** A box on the screen and its corners' radius (a round key's blot is round too). */
export type Box = Rect & { r?: number };

/** The soft margin round text and buttons where the land fades out. */
export const MARGIN = 12;
/** Wrappers a tap passes through, so the map under them gets it (pointer-events: none). */
export const THROUGH = 'data-map-through';

export const inflate = (r: Rect, m: number): Rect => ({
	x: r.x - m,
	y: r.y - m,
	w: r.w + 2 * m,
	h: r.h + 2 * m
});
export const shift = <T extends Rect>(r: T, by: Point, sign = 1): T => ({
	...r,
	x: r.x + sign * by.x,
	y: r.y + sign * by.y
});
export const inside = (p: Point, r: Rect) =>
	p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
const area = (r: Rect) => r.w * r.h;
const meet = (a: Rect, b: Rect) =>
	a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
function bound(a: Rect, b: Rect): Rect {
	const x = Math.min(a.x, b.x),
		y = Math.min(a.y, b.y);
	return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
export function clip<T extends Rect>(r: T, to: Rect): T | undefined {
	const x = Math.max(r.x, to.x),
		y = Math.max(r.y, to.y);
	const w = Math.min(r.x + r.w, to.x + to.w) - x,
		h = Math.min(r.y + r.h, to.y + to.h) - y;
	return w > 0 && h > 0 ? { ...r, x, y, w, h } : undefined;
}

/**
 * The UI's boxes as few rects: empty ones and those inside another go; two that touch become
 * one when the box round both covers little more than they do (a paragraph's lines, a row of
 * keys), so the fog's mask and the names' obstacles stay short and never grow into a big block.
 */
export function uiUnion(rects: Box[], slack = 1.15): Box[] {
	const out = rects.filter((r) => r.w > 0 && r.h > 0);
	const joins = (a: Rect, b: Rect) => {
		if (!meet(a, b)) return false;
		const overlap = clip(a, b);
		return area(bound(a, b)) <= (area(a) + area(b) - (overlap ? area(overlap) : 0)) * slack;
	};
	for (let joined = true; joined;) {
		joined = false;
		for (let i = 0; i < out.length; i++)
			for (let j = i + 1; j < out.length;)
				if (joins(out[i], out[j])) {
					const a = out[i],
						b = out[j],
						both: Box = bound(a, b);
					// a card keeps its round corners round the key inside it; two lines have none
					const holder = [a, b].find((o) => area(o) === area(both));
					if (holder?.r || (a.r && b.r)) both.r = holder?.r ?? Math.min(a.r!, b.r!);
					out[i] = both;
					out.splice(j, 1);
					joined = true;
				} else j++;
	}
	return out;
}

/** The screen in the frame's own coordinates (the frame's top left is 0, 0). */
export const screenInFrame = (frame: Point, screen: { w: number; h: number }): Rect => ({
	x: -frame.x,
	y: -frame.y,
	w: screen.w,
	h: screen.h
});

/**
 * The camera's clamp along one axis: the place (start to end, in the drawing's units) keeps a
 * part on the near side of the frame's middle, or of the screen's, whichever lets it go further.
 */
export function clampAxis(value: number, middles: number[], start: number, end: number, k: number) {
	return Math.min(
		Math.max(...middles) - start * k,
		Math.max(Math.min(...middles) - end * k, value)
	);
}

/**
 * The fog's mask over the whole screen: a soft blot round each of the page's text and keys, fading
 * out over the margin (no hard cut, no rectangle edges), as an image for CSS `mask-image`. The fog
 * is the ground itself, so where it lies the land seems to fade out.
 */
export function fogMask(rects: Box[], w: number, h: number, margin = MARGIN): string {
	const core = Math.round(margin * 0.6),
		blur = margin / 3;
	const blots = rects
		.map((r) => {
			const b = inflate(r, core),
				rx = Math.min((r.r ?? 0) + core, Math.min(b.w, b.h) / 2);
			return `<rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" rx="${+rx.toFixed(1)}"/>`;
		})
		.join('');
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
		`<filter id="f" filterUnits="userSpaceOnUse" x="-40" y="-40" width="${w + 80}" height="${h + 80}"><feGaussianBlur stdDeviation="${blur}"/></filter>` +
		`<g filter="url(#f)">${blots}</g></svg>`;
	return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// ---------- the page's text and buttons (the DOM) ----------

const INTERACTIVE =
	'button, a[href], input, select, textarea, label, summary, iframe, video, audio, [role=button], [role=link], [role=tab], [role=radio], [role=checkbox], [role=switch], [role=option], [role=slider], [role=menuitem], [role=menuitemradio], [tabindex]:not([tabindex="-1"]), [contenteditable=""], [contenteditable="true"]';
const GRAPHIC = new Set([
	'IMG',
	'svg',
	'CANVAS',
	'VIDEO',
	'PICTURE',
	'OBJECT',
	'EMBED',
	'PROGRESS',
	'METER',
	'HR'
]);
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'LINK', 'META']);

function alpha(color: string) {
	if (!color || color === 'transparent') return 0;
	const slash = color.match(/\/\s*([\d.]+%?)\s*\)$/);
	if (slash) return slash[1].endsWith('%') ? parseFloat(slash[1]) / 100 : parseFloat(slash[1]);
	const rgba = color.match(/^rgba\([^)]*,\s*([\d.]+)\s*\)$/);
	return rgba ? parseFloat(rgba[1]) : 1;
}
const sides = ['Top', 'Right', 'Bottom', 'Left'] as const;
function painted(s: CSSStyleDeclaration) {
	return (
		alpha(s.backgroundColor) > 0 ||
		s.backgroundImage !== 'none' ||
		s.boxShadow !== 'none' ||
		(s.backdropFilter && s.backdropFilter !== 'none') ||
		sides.some(
			(side) =>
				s[`border${side}Style`] !== 'none' &&
				parseFloat(s[`border${side}Width`]) > 0 &&
				alpha(s[`border${side}Color`]) > 0
		)
	);
}
const box = (r: DOMRect): Box => ({ x: r.left, y: r.top, w: r.width, h: r.height });
function radius(s: CSSStyleDeclaration, r: Box) {
	const v = s.borderTopLeftRadius;
	const px = v.endsWith('%') ? (parseFloat(v) / 100) * Math.min(r.w, r.h) : parseFloat(v);
	return Math.min(px || 0, Math.min(r.w, r.h) / 2);
}
const scrolls = (el: Element, s: CSSStyleDeclaration) =>
	(/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1) ||
	(/(auto|scroll)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1);

/** Whether the page round this element scrolls (a phone in landscape): then the map stays usual. */
export function inScrollingPage(el: Element) {
	for (let at = el.parentElement; at && at !== document.body; at = at.parentElement)
		if (scrolls(at, getComputedStyle(at))) return true;
	return false;
}

/**
 * Walks the page and returns the boxes a player reads or taps, on screen: keys and links,
 * inputs, anything with a background, border or shadow (a card, a tile, a bar), pictures and
 * icons, a list that scrolls, and the lines of plain text. The wrappers round them get
 * THROUGH, so a tap there reaches the map under the page. `own` (the map's own box) is walked
 * for THROUGH only: the map places its own keys and caption itself.
 */
export function pageUI(roots: Element[], screen: Rect, own?: Element): Box[] {
	const rects: Box[] = [];
	const range = document.createRange();
	function mark(el: Element, through: boolean) {
		if (el.hasAttribute(THROUGH) !== through) el.toggleAttribute(THROUGH, through);
	}
	function walk(el: Element, to: Rect, mine: boolean, unseen: boolean) {
		if (SKIP.has(el.tagName)) return;
		const s = getComputedStyle(el);
		if (s.display === 'none') return;
		const hidden = unseen || s.opacity === '0';
		const seen = !hidden && s.visibility !== 'hidden';
		const add = (r: Box) => {
			const c = seen && !mine && clip(r, to);
			if (c) rects.push(c);
		};
		// a folding part of a panel (fold.ts): the box it is sliding to, or back from
		const folding = el instanceof HTMLElement && el.hasAttribute('data-folding');
		if (
			folding ||
			el.matches(INTERACTIVE) ||
			GRAPHIC.has(el.tagName) ||
			(s.display !== 'contents' && painted(s)) ||
			scrolls(el, s)
		) {
			mark(el, false);
			for (const inner of el.querySelectorAll(`[${THROUGH}]`)) inner.removeAttribute(THROUGH);
			if (folding) {
				const at = document.documentElement.classList.contains('map-folded')
					? el.dataset.foldTo
					: el.dataset.foldFrom;
				if (at) add(JSON.parse(at) as Box);
				return;
			}
			const b = box(el.getBoundingClientRect());
			add({ ...b, r: radius(s, b) });
			return;
		}
		// a wrapper: taps pass through it to the map (unless the page lets them through already);
		// its own text is read, as far as its box shows it (a screen reader's hidden line)
		mark(el, el.hasAttribute(THROUGH) || s.pointerEvents !== 'none');
		const inner =
			s.overflowX !== 'visible' ||
			s.overflowY !== 'visible' ||
			s.clipPath !== 'none' ||
			(s.clip && s.clip !== 'auto')
				? (clip(box(el.getBoundingClientRect()), to) ?? { x: 0, y: 0, w: 0, h: 0 })
				: to;
		for (const node of el.childNodes) {
			if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
			range.selectNodeContents(node);
			for (const line of range.getClientRects()) {
				const c = seen && !mine && clip(box(line), inner);
				if (c) rects.push(c);
			}
		}
		for (const child of el.children) walk(child, inner, mine || child === own, hidden);
	}
	for (const root of roots) walk(root, screen, root === own, false);
	return uiUnion(rects);
}

/** Every wrapper back to taking its own taps (the wide map is off or gone). */
export function releasePage() {
	for (const el of document.querySelectorAll(`[${THROUGH}]`)) el.removeAttribute(THROUGH);
}
