<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import PlaceInParent, { pieces, points } from '#lib/maps/PlaceInParent.svelte';
	import MahallaCredit from './MahallaCredit.svelte'; // KADASTR: map attribution.
	import { COUNTRY } from '#lib/maps/picks.js';
	import { shortName } from '#lib/maps/progress.js';
	import { t, tx } from '#lib/i18n/index.svelte.js';
	import { bounds, CITY, REGION, WORLD, isWorldArea, type Area, type quizParts } from './area.js';

	// The shared atlas for Play, Friends and Learn. Browsing opens parts in place and selects
	// leaves. The city is reached through its region. Quizzes keep the administrative areas
	// and their own camera, answer colours and timed double tap.
	let {
		area,
		browse = false,
		learn = false,
		enter = [], // KADASTR: districts with a mahalla quiz on Learn.
		parts, // KADASTR: a district card's tiles and ground.
		onpick,
		onnavigate,
		onanswer,
		fills,
		outlines = {},
		colors = {},
		asked = '',
		selected = '',
		wrong = '',
		correct = '',
		right = '',
		focusCorrection = true,
		caption = '',
		captionFlag = '',
		captionHint = '', // KADASTR: the linked place names in a Learn tap bubble.
		shine = false,
		reset = 0,
		headroom = 0, // KADASTR: measured question and credit.
		foot = 54
	}: {
		area: Area;
		browse?: boolean;
		learn?: boolean;
		enter?: string[]; // KADASTR: browse destinations.
		parts?: ReturnType<typeof quizParts>; // KADASTR: Learn and quiz maps.
		onpick?: (slug: string) => void;
		onnavigate?: (slug: string) => void;
		onanswer?: (slug: string) => void;
		fills?: Record<string, string>;
		outlines?: Record<string, string>;
		colors?: Record<string, number>;
		asked?: string;
		selected?: string;
		wrong?: string;
		correct?: string;
		right?: string;
		focusCorrection?: boolean;
		caption?: string;
		captionFlag?: string;
		captionHint?: string; // KADASTR: optional second part of the caption.
		shine?: boolean;
		reset?: number;
		headroom?: number; // KADASTR: keep the drawing clear of the whole quiz header.
		foot?: number;
	} = $props();

	type Point = { x: number; y: number };
	type Camera = Point & { k: number };
	type Rect = Point & { w: number; h: number };
	const uid = $props.id();
	const TOP = 68; // the pill over a quiz map
	const head = $derived(Math.max(headroom, TOP + (area.credit ? 18 : 0))); // KADASTR: the source under the pill.
	let width = $state(0),
		height = $state(0);
	let svg: SVGSVGElement;
	let captionWidth = $state(0),
		captionHeight = $state(0),
		fontsReady = $state(false);
	let camera = $state<Camera>({ x: 0, y: 0, k: 1 });
	let positioned = false,
		frame = 0;
	const world = $derived(isWorldArea(area.slug));
	const inside = $derived(area.slug !== COUNTRY && area.slug !== WORLD);
	const continent = $derived(world && inside);
	const upFromRoot = $derived(learn && area.slug === COUNTRY);
	// the world's neighbours (faded out inside the continent's frame) and a quiz's own ground
	const worldGround = $derived('ground' in area.drawing ? (area.drawing.ground ?? []) : []);
	const ground = $derived(parts?.ground ?? []); // KADASTR: the district's mahallas outside the set.
	// On Asia's map, Uzbekistan is home: outlined and always named, the way back in.
	const HOME = 'country-uz';
	const homeMark = $derived(learn && browse && area.slug === 'osiyo');
	const lines = $derived(homeMark ? { ...outlines, [HOME]: 'var(--ring-deep)' } : outlines);
	const box = $derived(area.box);
	const cameraAt = $derived(`translate(${camera.x} ${camera.y}) scale(${camera.k})`);
	const sx = $derived(box.w / area.drawing.width),
		sy = $derived(box.h / area.drawing.height);
	// KADASTR: only the selected quiz's places are tiles.
	const own = $derived(parts?.tiles ?? area.drawing.shapes);
	const tiles = $derived(
		own.map((shape) => {
			// Measure the main piece for crowding and camera focus.
			const b = pieces(shape.d)
				.map(bounds)
				.reduce((a, b) => (a.w * a.h >= b.w * b.h ? a : b), { ...shape.label, w: 0, h: 0 });
			return {
				...shape,
				x: box.x + shape.label.x * sx,
				y: box.y + shape.label.y * sy,
				main: { x: box.x + b.x * sx, y: box.y + b.y * sy, w: b.w * sx, h: b.h * sy },
				span: Math.max(b.w * sx, b.h * sy)
			};
		})
	);
	const dots = $derived(continent ? tiles.filter((s) => s.span * camera.k < 10) : []);
	function union(rects: Rect[]): Rect {
		const x = Math.min(...rects.map((r) => r.x)),
			y = Math.min(...rects.map((r) => r.y));
		return {
			x,
			y,
			w: Math.max(...rects.map((r) => r.x + r.w)) - x,
			h: Math.max(...rects.map((r) => r.y + r.h)) - y
		};
	}
	const home = $derived.by(() => {
		const top = browse ? 12 : head,
			bottom = browse ? 12 + (area.credit ? 18 : 0) : foot; // KADASTR: the source on Learn.
		const fit = (left: number, upper: number, w: number, h: number) => {
			const k = Math.min(Math.max(32, w) / box.w, Math.max(32, h) / box.h);
			return {
				k,
				x: left + w / 2 - (box.x + box.w / 2) * k,
				y: upper + h / 2 - (box.y + box.h / 2) * k
			};
		};
		const whole = fit(14, top, width - 28, height - top - bottom);
		// The world's squares never cover land (Turkey on Asia's map): the map sits beside the
		// square or under it, whichever leaves it bigger.
		if (!(browse && onnavigate && (continent || upFromRoot))) return whole;
		const SQUARE = 76;
		const beside = fit(SQUARE, top, width - SQUARE - 14, height - top - bottom);
		const under = fit(14, SQUARE, width - 28, height - SQUARE - bottom);
		return beside.k >= under.k ? beside : under;
	});
	function move(to: Camera, animate: boolean) {
		cancelAnimationFrame(frame);
		if (!animate || !positioned || matchMedia('(prefers-reduced-motion: reduce)').matches)
			camera = to;
		else {
			const start = camera,
				time = performance.now();
			const step = (now: number) => {
				const u = Math.min(1, (now - time) / 360),
					v = 1 - (1 - u) ** 3;
				camera = {
					k: start.k + (to.k - start.k) * v,
					x: start.x + (to.x - start.x) * v,
					y: start.y + (to.y - start.y) * v
				};
				if (u < 1) frame = requestAnimationFrame(step);
			};
			frame = requestAnimationFrame(step);
		}
		positioned = true;
	}
	let previousWorld: boolean | undefined;
	$effect(() => {
		const jump = previousWorld !== undefined && previousWorld !== world;
		previousWorld = world;
		const target = home;
		void reset;
		if (width && height)
			untrack(() => {
				move(target, !jump);
				if (jump && !matchMedia('(prefers-reduced-motion: reduce)').matches)
					svg.animate([{ opacity: 0 }, { opacity: 1 }], 200);
			});
	});
	$effect(() => {
		const tile = correct && tiles.find((s) => s.slug === correct);
		const missed = wrong && tiles.find((s) => s.slug === wrong);
		if (tile)
			untrack(() => {
				if (!focusCorrection) {
					move(home, true);
					return;
				}
				// the real place, big enough to see, and the missed one beside it, both in view
				const shown = (t: typeof tile) => {
					const r = onScreen(t.main);
					return r.x >= 12 && r.x + r.w <= width - 12 && r.y >= head && r.y + r.h <= height - foot;
				};
				if (shown(tile) && (!missed || shown(missed)) && tile.span * camera.k >= 48) return;
				const both = union([tile.main, ...(missed ? [missed.main] : [])]);
				const fit = Math.min(
					(width - 56) / Math.max(both.w, 0.01),
					(height - foot - head - 56) / Math.max(both.h, 0.01)
				);
				const k = Math.max(home.k, Math.min(home.k * 12, fit, 64 / Math.max(tile.span, 0.01)));
				move(
					{
						k,
						x: width / 2 - (both.x + both.w / 2) * k,
						y: (height - foot + head) / 2 - (both.y + both.h / 2) * k
					},
					true
				);
			});
	});
	onMount(() => {
		void document.fonts?.ready.then(() => (fontsReady = true));
	});
	onDestroy(() => cancelAnimationFrame(frame));
	const zoomed = $derived(camera.k > home.k * 1.02);
	const screen = (p: Point) => ({ x: p.x * camera.k + camera.x, y: p.y * camera.k + camera.y });
	const onScreen = (r: Rect): Rect => ({
		x: r.x * camera.k + camera.x,
		y: r.y * camera.k + camera.y,
		w: r.w * camera.k,
		h: r.h * camera.k
	});
	function fill(slug: string) {
		if (fills?.[slug]) return fills[slug];
		if (slug === asked) return `url(#${uid}-gold)`;
		const known = colors[slug] ?? 0;
		return known
			? `color-mix(in srgb, var(--gold) ${Math.round(25 + 75 * known)}%, var(--tile-a))`
			: `url(#${uid}-milk)`;
	}
	const interactive = $derived(Boolean(onpick || onnavigate));
	const marks = $derived(
		[asked, selected, wrong, correct, right, ...Object.keys(lines)].filter(Boolean)
	);

	// Names (the tab, inside a part), measured in the page's own font.
	let measurer: CanvasRenderingContext2D | null | undefined;
	function textWidth(text: string) {
		measurer ??= document.createElement('canvas').getContext('2d');
		if (!measurer) return text.length * 7;
		const family = getComputedStyle(document.documentElement).getPropertyValue('--f-text');
		measurer.font = `700 12px ${family || 'sans-serif'}`;
		return measurer.measureText(text).width;
	}
	// even-odd, as the shapes are filled: a hole (Tashkent city in its region) is outside
	function inFill(rings: [number, number][][], x: number, y: number) {
		let hit = false;
		for (const ring of rings)
			for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
				const [xi, yi] = ring[i],
					[xj, yj] = ring[j];
				if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
			}
		return hit;
	}
	const rings = $derived(
		browse && (inside || area.slug === WORLD)
			? Object.fromEntries(own.map((s) => [s.slug, pieces(s.d).map(points)]))
			: {}
	);
	// Measured once for the map at rest (the browse map only ever rests at home), kept in the
	// map's own units, so a glide moves them with the shapes. A name lies whole inside its own
	// shape: on its label point, or where its shape has room nearest to it; otherwise it is not
	// drawn and shows only in the tap bubble.
	const labels = $derived.by(() => {
		if (!browse || !(inside || area.slug === WORLD) || !width || !height) return [];
		void fontsReady;
		const at = home;
		const placed: (Rect & { slug: string; name: string })[] = [];
		const fits = (slug: string, r: Rect) => {
			const steps = Math.max(2, Math.ceil(r.w / 7));
			for (const fy of [0.5, 0, 1])
				for (let i = 0; i <= steps; i++) {
					const mx = (r.x + (r.w * i) / steps - at.x) / at.k,
						my = (r.y + r.h * fy - at.y) / at.k;
					if (!inFill(rings[slug] ?? [], (mx - box.x) / sx, (my - box.y) / sy)) return false;
				}
			return true;
		};
		const free = (r: Rect) =>
			r.x >= 4 &&
			r.y >= 4 &&
			r.x + r.w <= width - 4 &&
			r.y + r.h <= height - 4 &&
			!(onnavigate && r.x < 64 && r.y < 64) && // under the way back
			!placed.some((p) => r.x < p.x + p.w && p.x < r.x + r.w && r.y < p.y + p.h && p.y < r.y + r.h);
		for (const tile of tiles) {
			const fullName = tx(area.names[tile.slug]);
			const name = world ? fullName : shortName(fullName);
			if (!name) continue;
			const w = textWidth(name) + 4,
				h = 14,
				b = {
					x: tile.main.x * at.k + at.x,
					y: tile.main.y * at.k + at.y,
					w: tile.main.w * at.k,
					h: tile.main.h * at.k
				};
			const cx = tile.x * at.k + at.x,
				cy = tile.y * at.k + at.y;
			if (homeMark && tile.slug === HOME) {
				// home is named even where its name is wider than its shape: just above it
				const r = { x: cx - w / 2, y: b.y - h - 2, w, h };
				if (free(r))
					placed.push({
						slug: HOME,
						name,
						x: (cx - at.x) / at.k,
						y: (r.y + h / 2 - at.y) / at.k,
						w,
						h
					});
				continue;
			}
			if (w > b.w || h > b.h) continue;
			const spots: (Rect & { d: number })[] = [{ x: cx - w / 2, y: cy - h / 2, w, h, d: 0 }];
			for (let y = b.y; y + h <= b.y + b.h; y += 5)
				for (let x = b.x; x + w <= b.x + b.w; x += 5)
					spots.push({ x, y, w, h, d: Math.hypot(x + w / 2 - cx, y + h / 2 - cy) });
			spots.sort((a, b) => a.d - b.d);
			const spot = spots.find((r) => free(r) && fits(tile.slug, r));
			if (spot)
				placed.push({
					slug: tile.slug,
					name,
					x: (spot.x + w / 2 - at.x) / at.k,
					y: (spot.y + h / 2 - at.y) / at.k,
					w,
					h
				});
		}
		return placed;
	});

	// The bubble sits above or below the shape it is about, whole, never on it;
	// where both have room, on the side that hides fewer names.
	const anchor = $derived(tiles.find((s) => s.slug === (wrong || selected || correct || asked)));
	const bubble = $derived.by(() => {
		if (!anchor || !caption) return null;
		const main = onScreen(anchor.main);
		const left = main.x,
			right = main.x + main.w;
		const top = main.y,
			bottom = main.y + main.h;
		const w = captionWidth,
			h = captionHeight,
			gap = 8;
		const upper = browse ? 12 : head + 4,
			lower = height - (browse ? 12 : Math.max(12, foot));
		const x = Math.min(width - 12 - w / 2, Math.max(12 + w / 2, (left + right) / 2));
		const above = top - gap - h / 2,
			below = bottom + gap + h / 2;
		const hides = (y: number) =>
			labels.filter((l) => {
				const p = screen(l);
				return Math.abs(p.x - x) < (l.w + w) / 2 && Math.abs(p.y - y) < (l.h + h) / 2;
			}).length;
		const fitsAbove = above - h / 2 >= upper,
			fitsBelow = below + h / 2 <= lower;
		if (fitsAbove && fitsBelow) return { x, y: hides(below) < hides(above) ? below : above };
		if (fitsAbove) return { x, y: above };
		if (fitsBelow) return { x, y: below };
		return { x, y: top - upper > lower - bottom ? upper + h / 2 : lower - h / 2 };
	});

	// a name the bubble would cover steps aside while the bubble shows
	const names = $derived(
		labels.filter((l) => {
			if (!bubble) return true;
			const p = screen(l);
			return (
				Math.abs(p.x - bubble.x) >= (l.w + captionWidth) / 2 ||
				Math.abs(p.y - bubble.y) >= (l.h + captionHeight) / 2
			);
		})
	);

	// a tap where several small shapes lie under the finger picks nothing: the map glides in
	// round that spot first, and the next tap picks
	function crowded(p: Point) {
		if (browse || (continent && zoomed)) return false;
		let small = 0;
		for (const tile of tiles) {
			const r = onScreen(tile.main);
			if (Math.max(r.w, r.h) >= 40) continue;
			if (continent && tile.span * camera.k < 10) {
				const dot = screen(tile);
				if (Math.hypot(dot.x - p.x, dot.y - p.y) <= 29) small++;
				continue;
			}
			const dx = Math.max(r.x - p.x, 0, p.x - r.x - r.w),
				dy = Math.max(r.y - p.y, 0, p.y - r.y - r.h);
			if (Math.hypot(dx, dy) <= 24) small++;
		}
		return small >= 2;
	}
	// On a continent a finger right on a big country (Kazakhstan, Indonesia) picks it at once,
	// unless a tiny country's dot is under the finger too. Uzbekistan keeps the crowd zoom: there
	// a town often lies inside the district round it.
	function onBigCountry(hit: Element | null, p: Point) {
		if (!continent) return false;
		const tile = tiles.find((s) => s.slug === hit?.getAttribute('data-slug'));
		if (!tile || hit?.tagName !== 'path' || tile.span * camera.k < 40) return false;
		return !dots.some((d) => {
			const c = screen(d);
			return Math.hypot(c.x - p.x, c.y - p.y) <= 12;
		});
	}
	function zoomAt(p: Point) {
		const k = Math.min(home.k * 24, camera.k * 3);
		if (k <= camera.k * 1.01) return false;
		const at = { x: (p.x - camera.x) / camera.k, y: (p.y - camera.y) / camera.k };
		move({ k, x: width / 2 - at.x * k, y: (head + height - foot) / 2 - at.y * k }, true);
		return true;
	}

	const pointers = new Map<number, Point>();
	let down: Point | undefined,
		dragged = false;
	const local = (e: MouseEvent) => {
		const r = svg.getBoundingClientRect();
		return { x: e.clientX - r.left, y: e.clientY - r.top };
	};
	function gesture(before: Point, after: Point, factor: number) {
		lastTap = undefined;
		if (browse && !continent) return;
		cancelAnimationFrame(frame);
		const k = Math.min(home.k * 24, Math.max(home.k, camera.k * factor));
		if (k === home.k) {
			camera = home;
			return;
		}
		camera = {
			k,
			x: after.x - ((before.x - camera.x) * k) / camera.k,
			y: after.y - ((before.y - camera.y) * k) / camera.k
		};
	}
	function pointerDown(e: PointerEvent) {
		if (e.button !== 0) return;
		const p = local(e);
		if (!pointers.size) {
			down = p;
			dragged = false;
		} else dragged = true;
		pointers.set(e.pointerId, p);
		svg.setPointerCapture(e.pointerId);
	}
	function pointerMove(e: PointerEvent) {
		const old = pointers.get(e.pointerId);
		if (!old) return;
		const p = local(e);
		const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
		if (other) {
			const mid = (a: Point) => ({ x: (a.x + other.x) / 2, y: (a.y + other.y) / 2 });
			const dist = (a: Point) => Math.max(1, Math.hypot(a.x - other.x, a.y - other.y));
			gesture(mid(old), mid(p), dist(p) / dist(old));
		} else if (down && (dragged || Math.hypot(p.x - down.x, p.y - down.y) > 5)) {
			dragged = true;
			gesture(old, p, 1);
		}
		pointers.set(e.pointerId, p);
	}
	function activate(slug: string) {
		if (learn && onnavigate && area.slug === WORLD) onnavigate(slug);
		else if (learn && onnavigate && slug === 'country-uz') onnavigate(COUNTRY);
		else if (onnavigate && area.slug === COUNTRY) onnavigate(slug === CITY ? REGION : slug);
		else if (onnavigate && area.slug === REGION && slug === CITY) onnavigate(CITY);
		else if (browse && onnavigate && enter.includes(slug))
			onnavigate(slug); // KADASTR: Learn only.
		else onpick?.(slug);
	}
	let lastTap: { slug: string; time: number } | undefined;
	function tap(slug: string) {
		const now = performance.now();
		if (onanswer && selected === slug && lastTap?.slug === slug && now - lastTap.time <= 350) {
			lastTap = undefined;
			onanswer(slug);
		} else {
			lastTap = onanswer ? { slug, time: now } : undefined;
			activate(slug);
		}
	}
	// A second tap during the crowd zoom still belongs to the spot that just moved.
	let zoomStarted = -Infinity;
	function pointerUp(e: PointerEvent) {
		if (!pointers.delete(e.pointerId) || dragged || !interactive) return;
		const p = local(e);
		if (performance.now() - zoomStarted <= 350) return;
		const hit = document.elementFromPoint(e.clientX, e.clientY);
		// KADASTR: tapping plain district ground must not select a nearby mavze.
		if (hit?.closest('.plain-ground')) {
			lastTap = undefined;
			return;
		}
		if (!onBigCountry(hit, p) && crowded(p) && zoomAt(p)) {
			zoomStarted = performance.now();
			lastTap = undefined;
			return;
		}
		const slug = hit?.closest('[data-slug]')?.getAttribute('data-slug');
		if (slug) {
			tap(slug);
			return;
		}
		let nearest = '',
			distance = 24;
		for (const tile of tiles) {
			const a = screen(tile),
				d = Math.hypot(a.x - p.x, a.y - p.y);
			if (d <= distance) {
				nearest = tile.slug;
				distance = d;
			}
		}
		// A near miss can select the nearest place. Confirmation takes two hits on the shape.
		lastTap = undefined;
		if (nearest) activate(nearest);
	}
	function wheel(e: WheelEvent) {
		if (browse && !continent) return;
		e.preventDefault();
		const p = local(e);
		gesture(p, p, Math.exp(-Math.sign(e.deltaY) * 0.18));
	}
	function keys(e: KeyboardEvent, slug: string) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			activate(slug);
		}
	}
</script>

<div class="map" bind:clientWidth={width} bind:clientHeight={height}>
	<svg
		bind:this={svg}
		class:browse
		class:continent
		class:picker={!!fills}
		role="group"
		aria-label={area.slug === WORLD ? t('world') : tx(area.name)}
		onpointerdown={pointerDown}
		onpointermove={pointerMove}
		onpointerup={pointerUp}
		onpointercancel={(e) => pointers.delete(e.pointerId)}
		onwheel={wheel}
	>
		<defs
			><linearGradient id="{uid}-milk" x2="0" y2="1"
				><stop stop-color="var(--tile-a)" /><stop
					offset="1"
					stop-color="var(--tile-b)"
				/></linearGradient
			><linearGradient id="{uid}-gold" x2="0" y2="1"
				><stop stop-color="var(--gold-hi)" /><stop
					offset="1"
					stop-color="var(--gold)"
				/></linearGradient
			><linearGradient id="{uid}-shine" x2="1" y2="0.35"
				><stop offset="0.3" stop-color="var(--gold-hi)" stop-opacity="0" /><stop
					offset="0.5"
					stop-color="var(--tile-lit)"
					stop-opacity="0.85"
				/><stop offset="0.7" stop-color="var(--gold-hi)" stop-opacity="0" /></linearGradient
			>{#if inside}
				<radialGradient id="{uid}-edge" r="49%">
					<stop offset="0.6" stop-color="white" />
					<stop offset="1" stop-color="white" stop-opacity="0" />
				</radialGradient>
				<mask id="{uid}-surround" maskUnits="userSpaceOnUse" x="0" y="0" {width} {height}>
					<rect {width} {height} fill="url(#{uid}-edge)" />
				</mask>
				{#if continent}{@const f = onScreen(box)}
					<radialGradient id="{uid}-fade" r="50%">
						<stop offset="0.6" stop-color="white" />
						<stop offset="0.94" stop-color="white" stop-opacity="0" />
					</radialGradient>
					<mask id="{uid}-frame" maskUnits="userSpaceOnUse" x="0" y="0" {width} {height}>
						<rect x={f.x} y={f.y} width={f.w} height={f.h} fill="url(#{uid}-fade)" />
					</mask>
					<!-- a country the frame cuts (Russia on Europe's map) fades out just past it -->
					<filter
						id="{uid}-soft"
						filterUnits="userSpaceOnUse"
						x={f.x - 80}
						y={f.y - 80}
						width={f.w + 160}
						height={f.h + 160}><feGaussianBlur stdDeviation="6" /></filter
					>
					<mask id="{uid}-beyond" maskUnits="userSpaceOnUse" x="0" y="0" {width} {height}>
						<!-- half faded at the frame, gone ~12 px past it: before the map's own edge -->
						<rect x={f.x} y={f.y} width={f.w} height={f.h} fill="white" filter="url(#{uid}-soft)" />
					</mask>
				{/if}
			{/if}{#if shine}<clipPath id="{uid}-land"
					>{#each tiles as s (s.slug)}<path d={s.d} />{/each}</clipPath
				>{/if}</defs
		>
		{#if inside || world}
			<g
				class="surround"
				class:world-ground={world}
				mask={inside ? `url(#${uid}-surround)` : undefined}
				aria-hidden="true"
			>
				<g transform="{cameraAt} {area.surroundAt}">
					{#each area.surround as s (s.slug)}<path d={s.d} />{/each}
				</g>
				<!-- the world's neighbours fade to nothing before the continent's frame ends -->
				{#if worldGround.length}<g mask={continent ? `url(#${uid}-frame)` : undefined}
						><g
							class="plain-ground"
							transform="{cameraAt} translate({box.x} {box.y}) scale({sx} {sy})"
						>
							{#each worldGround as s}<path d={s.d} />{/each}
						</g></g
					>{/if}
				{#if ground.length}<g
						class="plain-ground"
						transform="{cameraAt} translate({box.x} {box.y}) scale({sx} {sy})"
					>
						{#each ground as s}<path d={s.d} />{/each}
					</g>{/if}
			</g>
		{/if}
		<!-- the mask is in screen pixels, so it sits outside the camera's transform -->
		<g mask={continent ? `url(#${uid}-beyond)` : undefined}>
			<g transform={cameraAt}>
				<g transform="translate({box.x} {box.y}) scale({sx} {sy})">
					{#each tiles as s (s.slug)}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex (only selectable paths enter the tab order) -->
						<path
							data-slug={s.slug}
							data-x={s.label.x}
							data-y={s.label.y}
							d={s.d}
							style:--fill={fill(s.slug)}
							style:--outline={lines[s.slug]}
							class:outlined={!!lines[s.slug]}
							class:asked={s.slug === asked}
							class:selected={s.slug === selected}
							class:wrong={s.slug === wrong}
							class:correct={s.slug === correct || s.slug === right}
							role={interactive ? 'button' : 'img'}
							tabindex={interactive ? 0 : undefined}
							aria-label={tx(area.names[s.slug])}
							onkeydown={(e) => keys(e, s.slug)}
						/>
					{/each}
					<!-- the marked shapes again on top, so no neighbour's seam covers their outline -->
					{#each tiles.filter((s) => marks.includes(s.slug)) as s (s.slug)}<path
							class="top"
							aria-hidden="true"
							d={s.d}
							style:--fill={fill(s.slug)}
							style:--outline={lines[s.slug]}
							class:outlined={!!lines[s.slug]}
							class:asked={s.slug === asked}
							class:selected={s.slug === selected}
							class:wrong={s.slug === wrong}
							class:correct={s.slug === correct || s.slug === right}
						/>{/each}
					{#if shine}<g class="shine" clip-path="url(#{uid}-land)" aria-hidden="true"
							><rect
								width={area.drawing.width}
								height={area.drawing.height}
								fill="url(#{uid}-shine)"
							/></g
						>{/if}
				</g>
			</g>
		</g>
		{#each dots as tile (tile.slug)}
			{@const p = screen(tile)}
			<circle
				aria-hidden="true"
				cx={p.x}
				cy={p.y}
				r="5"
				data-slug={tile.slug}
				style:--fill={fill(tile.slug)}
				class:asked={tile.slug === asked}
				class:selected={tile.slug === selected}
				class:wrong={tile.slug === wrong}
				class:correct={tile.slug === correct || tile.slug === right}
			/>
		{/each}
		<g class="names" aria-hidden="true"
			>{#each names as l (l.slug)}{@const p = screen(l)}<text x={p.x} y={p.y}>{l.name}</text
				>{/each}</g
		>
	</svg>
	{#if caption && anchor}<span
			class="cap caption"
			class:hinted={!!captionHint}
			bind:clientWidth={captionWidth}
			bind:clientHeight={captionHeight}
			style:left="{bubble?.x ?? 0}px"
			style:top="{bubble?.y ?? 0}px"
			>{#if captionFlag}<img src="/flags/{captionFlag}.svg" alt="" />{/if}{#if captionHint}<strong
					>{caption}</strong
				><small>{captionHint}</small>{:else}{caption}{/if}</span
		>{/if}
	<!-- KADASTR: a district’s up destination is its parent. -->
	{#if (inside || upFromRoot) && onnavigate}<button
			class="btn back"
			class:world-link={upFromRoot || continent}
			aria-label={upFromRoot ? t('asia') : continent ? t('world') : t('zoomOut')}
			onclick={() => onnavigate?.(upFromRoot ? 'osiyo' : area.up)}
			><PlaceInParent
				place={upFromRoot ? 'country-uz' : area.slug}
				trim={!upFromRoot && !world}
				on="panel"
			/>{#if upFromRoot}<small>{t('asia')}</small>{:else if continent}<small>{t('world')}</small
				>{/if}</button
		>{/if}
	{#if (!browse || continent) && zoomed}<button
			class="cap zoom"
			aria-label={t('zoomOut')}
			onclick={() => move(home, true)}>−</button
		>{/if}
	<!-- KADASTR: the source at the tab map's corner; a quiz shows it under its question. -->
	{#if area.credit && browse}<div class="credit"><MahallaCredit /></div>{/if}
</div>

<style>
	/* KADASTR: the SOATO line at the map's lower right, clear of its edges. */
	.credit {
		position: absolute;
		right: 8px;
		bottom: 8px;
		line-height: 1;
	}
	.map {
		width: 100%;
		height: 100%;
		position: relative;
		overflow: hidden;
		isolation: isolate;
	}
	svg {
		display: block;
		width: 100%;
		height: 100%;
		touch-action: none;
		user-select: none;
	}
	svg.browse {
		filter: drop-shadow(0 0 12px var(--map-glow)) drop-shadow(0 3px 0 var(--map-shadow));
		touch-action: pan-y;
	}
	svg.browse.continent {
		touch-action: none;
	}
	path,
	circle {
		fill: var(--fill, var(--tile-b));
		stroke: var(--seam);
		stroke-width: 1.25;
		vector-effect: non-scaling-stroke;
		stroke-linejoin: round;
		fill-rule: evenodd;
		outline: none;
	}
	[role='button'] {
		cursor: pointer;
	}
	/* keyboard focus: a stroke that follows the shape, never a box */
	[role='button']:focus-visible {
		stroke: var(--ring-deep);
		stroke-width: 3;
	}
	.top,
	.shine {
		pointer-events: none;
	}
	.surround {
		animation: fade-land 0.36s var(--out);
		opacity: 0.18;
		pointer-events: none;
	}
	/* KADASTR: identify taps on the district's plain ground before checking for near misses. */
	.plain-ground path {
		pointer-events: fill;
	}
	.outlined {
		stroke: var(--outline);
		stroke-width: 3;
	}
	.asked {
		stroke: var(--ring-deep);
		stroke-width: 3;
	}
	.selected {
		fill: color-mix(in srgb, var(--you) 40%, var(--tile-a));
		stroke: var(--ring-deep);
		stroke-width: 3;
	}
	svg.picker .selected {
		fill: var(--fill);
	}
	.wrong {
		fill: color-mix(in srgb, var(--red) 65%, var(--tile-a));
		stroke: var(--red);
		stroke-width: 3;
	}
	.correct {
		fill: var(--key-hi);
		stroke: var(--ring-deep);
		stroke-width: 3;
		animation: flash 0.55s ease-in-out 2;
	}
	.shine rect {
		transform-box: fill-box;
		transform: translateX(-80%);
		animation: sweep 1.3s 0.1s ease-in-out forwards;
	}
	@keyframes sweep {
		to {
			transform: translateX(80%);
		}
	}
	@keyframes fade-land {
		from {
			opacity: 1;
		}
	}
	@keyframes flash {
		50% {
			fill: var(--tile-lit);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.surround,
		.correct {
			animation: none;
		}
		.shine {
			display: none;
		}
	}
	.names {
		pointer-events: none;
	}
	text {
		text-anchor: middle;
		dominant-baseline: central;
		font: 700 12px var(--f-text);
		fill: var(--ring-deep);
		stroke: var(--tile-a);
		stroke-width: 3;
		paint-order: stroke;
	}
	.back,
	.zoom,
	.caption {
		position: absolute;
	}
	.zoom,
	.caption {
		border: 0;
		border-radius: 999px;
	}
	.back {
		top: 6px;
		left: 6px;
		width: 52px;
		height: 52px;
		padding: 6px;
	}
	.world-ground {
		animation: none;
	}
	.world-link {
		display: grid;
		grid-template: minmax(0, 1fr) auto / 1fr;
		gap: 0;
	}
	.world-link small {
		font: 700 10px/1 var(--f-text);
		text-transform: none;
	}
	.caption img {
		width: 24px;
		vertical-align: middle;
		margin-inline-end: 6px;
		border: 1px solid var(--seam);
		border-radius: 2px;
	}
	.zoom {
		bottom: max(12px, env(safe-area-inset-bottom));
		right: 12px;
		width: 44px;
		height: 44px;
		font-size: 24px;
	}
	.caption {
		padding: 5px 11px;
		max-width: calc(100% - 24px);
		transform: translate(-50%, -50%);
		font-size: 13px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		pointer-events: none;
	}
	/* KADASTR: the name over its hint; as wide as the map allows, so a long hint takes two lines,
	   not a tall column (Chilonzor-19's three mahallas). */
	.caption.hinted {
		width: max-content;
		max-width: min(340px, calc(100% - 24px));
		white-space: normal;
		text-align: center;
		text-wrap: balance;
		border-radius: var(--r-s);
	}
	.caption strong,
	.caption small {
		display: block;
	}
	.caption small {
		overflow-wrap: break-word;
		font-size: 12px;
	}
</style>
