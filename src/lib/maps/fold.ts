// A phone page marks the panel below its atlas and the action to keep. Clip and translate
// the panel in place so the map's layout and its home camera never move.
import type { Rect } from './names.js';

export const PAD = 12,
	GAP = 10;
type Span = { top: number; bottom: number };

export const bandOf = (row: Rect, room = { above: PAD, below: PAD }): Span => ({
	top: row.y - Math.min(PAD, room.above),
	bottom: row.y + row.h + Math.min(PAD, room.below)
});

export function foldPart(part: Rect, band: Span, floor: number, last: boolean) {
	const dy = last ? 0 : floor - GAP - band.bottom;
	const top = Math.min(part.h, Math.max(0, band.top - part.y)),
		bottom = last ? 0 : Math.min(part.h, Math.max(0, part.y + part.h - band.bottom));
	const h = part.h - top - bottom;
	return {
		dy,
		cut: { top, bottom },
		shown: h > 0 ? { x: part.x, y: part.y + top + dy, w: part.w, h } : undefined
	};
}

function restBox(el: Element): Rect {
	const r = el.getBoundingClientRect();
	const moving = el.closest('[data-folding]');
	const transform = moving && getComputedStyle(moving).transform;
	const dy = transform && transform !== 'none' ? new DOMMatrixReadOnly(transform).m42 : 0;
	return { x: r.left, y: r.top - dy, w: r.width, h: r.height };
}
const seen = (el: Element) => {
	const s = getComputedStyle(el);
	return el.getClientRects().length > 0 && s.visibility !== 'hidden' && s.opacity !== '0';
};

export function foldPage(frame: Element) {
	const page = frame.closest('.map-page');
	const root = page?.querySelector<HTMLElement>('[data-fold]');
	const keep = root?.querySelector<HTMLElement>('[data-fold-keep]');
	if (!root || !keep || !seen(keep)) return;
	const frameBottom = restBox(frame).y + frame.clientHeight;
	const parts = root.contains(frame)
		? [...root.children].filter(
				(el): el is HTMLElement =>
					el instanceof HTMLElement &&
					!el.contains(frame) &&
					seen(el) &&
					restBox(el).y >= frameBottom - 1
			)
		: [root];
	const holder = parts.find((part) => part.contains(keep));
	if (!holder) return;

	// Profil's menu can already be scrolled past the link. Show it and preserve the reader's
	// position for the return to rest. Lock scrolling while only this link is on screen.
	const scrollTop = root.scrollTop;
	if (root.scrollHeight > root.clientHeight && getComputedStyle(root).overflowY === 'auto') {
		root.scrollTop += restBox(keep).y - restBox(root).y;
	}

	const row = restBox(keep);
	const room = { above: PAD, below: PAD };
	const hidden = new Set<HTMLElement>();
	let last = true;
	for (let at: Element = keep; at !== root && at.parentElement; at = at.parentElement) {
		for (const other of at.parentElement.children) {
			if (other === at || !(other instanceof HTMLElement) || !seen(other)) continue;
			const r = restBox(other);
			if (r.y + r.h <= row.y + 0.5)
				room.above = Math.min(room.above, Math.max(0, row.y - r.y - r.h));
			if (r.y >= row.y + row.h - 0.5) {
				room.below = Math.min(room.below, Math.max(0, r.y - row.y - row.h));
				last = false;
			}
			if (!other.inert && parts.some((part) => part.contains(other))) hidden.add(other);
		}
	}
	const panel = keep.closest('.panel, .panel-list');
	const panelStyle = panel ? getComputedStyle(panel) : undefined;
	const round = parseFloat(panelStyle?.borderTopLeftRadius ?? '') || 0;
	const band = bandOf(row, room);
	const floor = (root.closest('.content') ?? document.documentElement).getBoundingClientRect()
		.bottom;
	const box = restBox(holder);
	const { dy, cut, shown } = foldPart(box, band, floor, last);
	if (!shown) {
		root.scrollTop = scrollTop;
		return;
	}
	const panelBox = panel ? restBox(panel) : box;
	const kept = { ...shown, x: panelBox.x, w: panelBox.w };
	const left = Math.max(0, kept.x - box.x);
	const right = Math.max(0, box.x + box.w - kept.x - kept.w);
	const clip =
		panel || cut.top || cut.bottom
			? `inset(${cut.top}px ${right}px ${cut.bottom}px ${left}px round ${round}px)`
			: 'inset(-80px round 0px)'; // standalone keys keep their own lip and shadow
	for (const part of parts) {
		part.style.setProperty('--fold-y', `${dy}px`);
		part.style.setProperty('--fold-cut', part === holder ? clip : 'inset(100% 0 0 0)');
		part.dataset.foldFrom = JSON.stringify(restBox(part));
		part.dataset.foldTo = part === holder ? JSON.stringify(kept) : '';
		part.dataset.folding = '';
	}
	for (const el of hidden) el.inert = true;
	const html = document.documentElement;
	void html.offsetHeight;
	html.classList.add('map-folded');
	return {
		kept,
		round,
		panel: !!panel,
		restore() {
			for (const part of parts) part.dataset.folding = 'opening';
			html.classList.remove('map-folded');
			for (const el of hidden) el.inert = false;
			if (root.scrollTop !== scrollTop) root.scrollTop = scrollTop;
			const slide = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260;
			setTimeout(() => {
				for (const part of parts) {
					if (part.dataset.folding !== 'opening') continue;
					part.removeAttribute('data-folding');
					for (const p of ['--fold-y', '--fold-cut']) part.style.removeProperty(p);
					delete part.dataset.foldFrom;
					delete part.dataset.foldTo;
					if (!part.getAttribute('style')) part.removeAttribute('style');
				}
			}, slide);
		}
	};
}
