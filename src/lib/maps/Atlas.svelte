<script module lang="ts">
	// the wide maps on screen now (one, but a page swap can overlap two for a moment)
	const spreading = new Set<symbol>();
</script>

<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { fade } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fitName, visibleNames, type Camera, type Rect, type MapName } from './names.js';
	import PlaceInParent, { pieces, points } from '#lib/maps/PlaceInParent.svelte';
	import MahallaCredit from './MahallaCredit.svelte'; // KADASTR: map attribution.
	import { COUNTRY } from '#lib/maps/picks.js';
	import { shortName } from '#lib/maps/progress.js';
	import { t, tx } from '#lib/i18n/index.svelte.js';
	import { bounds, CITY, REGION, WORLD, isWorldArea, type Area, type quizParts } from './area.js';
	import MetroLayer from './MetroLayer.svelte';
	import {
		drawnStations,
		placeStationNames,
		stationInfo,
		stationLabel,
		type MetroMap,
		type MetroScene,
		type ScreenDot
	} from './metro.js';
	import { alongLine, placeStops, type BusRoute } from './buses.js';
	import { mapWide } from '#lib/map-wide.svelte.js';
	import {
		clampAxis,
		clip,
		inflate,
		inScrollingPage,
		inside as within,
		MARGIN,
		pageUI,
		releasePage,
		screenInFrame,
		shift,
		type GroundTile
	} from './wide.js';
	import { foldPage } from './fold.js';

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
		wrongs = [], // more misses, red as `wrong` and all in view with it: a race's review
		correct = '',
		right = '',
		focusCorrection = true,
		caption = '',
		captionFlag = '',
		captionHint = '', // KADASTR: the linked place names in a Learn tap bubble.
		shine = false,
		reset = 0,
		headroom = 0, // KADASTR: measured question and credit.
		pill = true, // a question's pill over the map; without one (a race's review) no room for it
		zoomKey = true, // the "−" key back to the whole place; a race's small review map has none
		foot = 54,
		names = false, // a bus quiz names the districts where they fit: there they are not the answer
		metro,
		metroActive = '',
		metroReveal = false,
		greyMetro = false,
		knownStations = [],
		metroScene, // the metro's steps 3, 4, 5 and a race's review: what is lit, named and framed
		routes = [], // Tashkent's buses over the city (the tab, a learned set): taps pass through
		goldRoutes = [], // of them, the ones the player knows
		reviewRoutes, // a race review: the wrongly picked buses, compared with the asked route
		route, // the asked bus: one bold line, the city and all of it in view
		stops = false, // after the answer: its stops named, the camera on the route
		wideMap = true // the wide map's try (P1209 2.1); a race review's small map stays in its box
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
		wrongs?: string[];
		correct?: string;
		right?: string;
		focusCorrection?: boolean;
		caption?: string;
		captionFlag?: string;
		captionHint?: string; // KADASTR: optional second part of the caption.
		shine?: boolean;
		reset?: number;
		headroom?: number; // KADASTR: keep the drawing clear of the whole quiz header.
		pill?: boolean;
		zoomKey?: boolean;
		foot?: number;
		names?: boolean;
		metro?: MetroMap;
		metroActive?: string;
		metroReveal?: boolean;
		greyMetro?: boolean;
		knownStations?: string[];
		metroScene?: MetroScene;
		routes?: BusRoute[];
		goldRoutes?: string[];
		reviewRoutes?: BusRoute[];
		route?: BusRoute;
		stops?: boolean;
		wideMap?: boolean;
	} = $props();

	type Point = { x: number; y: number };
	const uid = $props.id();
	const TOP = 68; // the pill over a quiz map
	const head = $derived(pill ? Math.max(headroom, TOP + (area.credit ? 18 : 0)) : 12); // KADASTR: the source under the pill.
	const misses = $derived(wrong ? [wrong, ...wrongs] : wrongs);
	let fitWidth = $state(0),
		width = $state(0),
		height = $state(0);
	const inset = $derived((width - fitWidth) / 2);
	let svg: SVGSVGElement;
	let captionWidth = $state(0),
		captionHeight = $state(0),
		fontVersion = $state(0);
	let camera = $state<Camera>({ x: 0, y: 0, k: 1 });
	let positioned = false,
		frame = 0;
	// The wide map (P1209 2.1): the drawing spans the whole screen under the page, and this box is
	// the frame it rests in. At rest the map looks as it does in its box; zoomed in, the land runs
	// to the screen's own edges underneath the page's text and keys. The camera's maths
	// stay in the frame's pixels; the drawing is moved by the frame's place on the screen.
	let mapEl: HTMLDivElement, stageEl: HTMLDivElement;
	let paged = $state(false); // the page round the map scrolls (a phone on its side): the usual map
	let measured = $state(false); // measured once: until then the map is drawn in its box
	const wideOn = $derived(wideMap && mapWide.on && !paged && measured);
	let frameAt = $state.raw({ x: 0, y: 0 }); // the frame's top left on the screen
	let screenSize = $state.raw({ w: 0, h: 0 });
	let pageRects = $state.raw<Rect[]>([]); // the page's text and keys, on the screen
	let pageTiles = $state.raw<GroundTile[]>([]);
	const view = $derived(screenInFrame(frameAt, screenSize)); // the screen, in the frame's pixels
	const frameBox = $derived({ x: 0, y: 0, w: width, h: height });
	const shiftAt = $derived(wideOn ? `translate(${frameAt.x} ${frameAt.y})` : undefined);
	const world = $derived(isWorldArea(area.slug));
	const inside = $derived(area.slug !== COUNTRY && area.slug !== WORLD);
	const continent = $derived(world && inside);
	const upFromRoot = $derived(learn && area.slug === COUNTRY);
	// the world's neighbours (faded out inside the continent's frame) and a quiz's own ground
	const worldGround = $derived('ground' in area.drawing ? (area.drawing.ground ?? []) : []);
	const ground = $derived(parts?.ground ?? []); // KADASTR: the district's mahallas outside the set.
	// On Asia's map, Uzbekistan is home: outlined, the way back in.
	const HOME = 'country-uz';
	const homeMark = $derived(learn && browse && area.slug === 'osiyo');
	const lines = $derived(homeMark ? { ...outlines, [HOME]: 'var(--ring-deep)' } : outlines);
	const box = $derived(area.box);
	const cameraAt = $derived(`translate(${camera.x} ${camera.y}) scale(${camera.k})`);
	const sx = $derived(box.w / area.drawing.width),
		sy = $derived(box.h / area.drawing.height);
	// the drawing's units in the camera's (a bus's line and stops are in the city's drawing)
	const onMap = (p: Point) => ({ x: box.x + p.x * sx, y: box.y + p.y * sy });
	const scene = $derived(metro ? metroScene : undefined);
	// by what they hold, so a new scene with the same names and frame (a tap in Tartib) doesn't
	// move the camera or hide the names while it glides
	const sceneOn = $derived(!!scene);
	const sceneNamed = $derived(scene?.named?.join(',') ?? '');
	const sceneFrame = $derived(scene?.frame?.join(',') ?? '');
	const named = $derived(browse || names || metroReveal || !!sceneNamed);
	const stations = $derived(metro?.lines.flatMap((line) => line.stations) ?? []);
	const activeStation = $derived(
		sceneOn ? undefined : stationInfo(metro, metroActive, metroReveal && !browse)
	);
	const pickStations = (list: string) =>
		list
			? [...new Set(list.split(','))].flatMap((slug) => stations.filter((s) => s.slug === slug))
			: [];
	const revealedStations = $derived(
		sceneOn
			? pickStations(sceneNamed)
			: activeStation && metroReveal
				? [activeStation.station, ...activeStation.neighbours]
				: []
	);
	const missedStation = $derived(
		(metroReveal || sceneOn) && focusCorrection && wrong
			? stations.find((s) => s.slug === wrong)
			: undefined
	);
	const framedStations = $derived(
		sceneOn
			? pickStations(sceneFrame)
			: missedStation
				? [...revealedStations, missedStation]
				: revealedStations
	);
	const stationBounds = $derived(
		framedStations.length
			? union(framedStations.map((s) => ({ ...onMap(s), w: 0, h: 0 })))
			: undefined
	);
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
	// the asked bus: the city and the whole route, even where it leaves the city
	const lineBox = (r: Pick<BusRoute, 'box'>) => ({
		...onMap(r.box),
		w: r.box.w * sx,
		h: r.box.h * sy
	});
	const routeBox = $derived(route && lineBox(route));
	const held = $derived(
		metro
			? union([box, ...metro.lines.map(lineBox)])
			: routeBox
				? union([box, routeBox, ...(reviewRoutes ?? []).map(lineBox)])
				: box
	);
	const home = $derived.by(() => {
		const top = browse ? 12 : head,
			bottom = browse ? 12 + (area.credit ? 18 : 0) : foot; // KADASTR: the source on Learn.
		const fit = (left: number, upper: number, w: number, h: number) => {
			const k = Math.min(Math.max(32, w) / held.w, Math.max(32, h) / held.h);
			return {
				k,
				x: inset + left + w / 2 - (held.x + held.w / 2) * k,
				y: upper + h / 2 - (held.y + held.h / 2) * k
			};
		};
		const whole = fit(14, top, fitWidth - 28, height - top - bottom);
		// The world's squares never cover land (Turkey on Asia's map): the map sits beside the
		// square or under it, whichever leaves it bigger.
		if (!(browse && onnavigate && (continent || upFromRoot))) return whole;
		const SQUARE = 76;
		const beside = fit(SQUARE, top, fitWidth - SQUARE - 14, height - top - bottom);
		const under = fit(14, SQUARE, fitWidth - 28, height - SQUARE - bottom);
		return beside.k >= under.k ? beside : under;
	});
	const maxZoom = $derived(
		browse && !metro
			? Math.min(24, Math.max(4, 48 / (home.k * Math.min(...tiles.map((t) => t.span)))))
			: 24
	);
	// An in-flight move already follows its destination. A free pan or zoom has none.
	let destination: Camera | undefined;
	function move(to: Camera, animate: boolean) {
		cancelAnimationFrame(frame);
		destination = to;
		// where the camera lands the names show at once (a race's reveal is short)
		const land = () => {
			camera = to;
			if (named && !touching) rested = { at: camera, area };
		};
		if (!animate || !positioned || matchMedia('(prefers-reduced-motion: reduce)').matches) land();
		else {
			const start = camera,
				time = performance.now();
			const step = (now: number) => {
				const u = Math.min(1, (now - time) / 360),
					v = 1 - (1 - u) ** 3;
				if (u === 1) {
					land();
					return;
				}
				camera = {
					k: start.k + (to.k - start.k) * v,
					x: start.x + (to.x - start.x) * v,
					y: start.y + (to.y - start.y) * v
				};
				frame = requestAnimationFrame(step);
			};
			frame = requestAnimationFrame(step);
		}
		positioned = true;
	}
	// after a bus answer the camera glides to the route, room left at its sides for the names of
	// the stops at its edges; never further out than the whole view (the route fits there already)
	const focus = $derived.by(() => {
		if (stationBounds) {
			const top = browse ? Math.max(58, captionHeight + 18) : head,
				bottom = browse ? 20 : foot;
			const free = height - top - bottom;
			const fit = (bounds: Rect) => {
				const k = Math.max(
					home.k,
					Math.min(
						home.k * 18,
						(width * (scene?.fill ?? 0.55)) / Math.max(0.01, bounds.w),
						(free - 68) / Math.max(0.01, bounds.h)
					)
				);
				return {
					k,
					x: width / 2 - (bounds.x + bounds.w / 2) * k,
					y: top + free / 2 - (bounds.y + bounds.h / 2) * k
				};
			};
			const at = fit(stationBounds);
			if (!metro || browse) return at;
			// a line's end next to the frame but under the pill or the keys comes into the frame too
			const framed = new Set(framedStations.map((s) => s.slug));
			const hidden = metro.lines
				.flatMap(({ stations: line }) => [
					[line[0], line[1]],
					[line.at(-1)!, line.at(-2)!]
				])
				.filter(([end, next]) => next && !framed.has(end.slug) && framed.has(next.slug))
				.map(([end]) => ({ ...onMap(end), w: 0, h: 0 }))
				.filter(({ x, y }) => {
					const sx = x * at.k + at.x,
						sy = y * at.k + at.y;
					return (
						sx > 0 && sx < width && ((sy > 0 && sy < top) || (sy > height - bottom && sy < height))
					);
				});
			return hidden.length ? fit(union([stationBounds, ...hidden])) : at;
		}
		if (!routeBox || !stops) return undefined;
		const free = height - foot - head,
			side = Math.min(120, Math.max(64, width * 0.22));
		const fit = Math.min(
			(width - 2 * side) / Math.max(routeBox.w, 0.01),
			(free - 80) / Math.max(routeBox.h, 0.01)
		);
		const k = Math.min(home.k * 5, Math.max(home.k, fit));
		return {
			k,
			x: width / 2 - (routeBox.x + routeBox.w / 2) * k,
			y: head + free / 2 - (routeBox.y + routeBox.h / 2) * k
		};
	});
	const cameraKey = $derived({
		area,
		reset,
		width,
		height,
		home,
		station: learn && browse ? metroActive : ''
	});
	let previous: typeof cameraKey | undefined;
	$effect(() => {
		if (!fitWidth || !width || !height) return;
		const last = previous;
		previous = cameraKey;
		const jump = !!last && isWorldArea(last.area.slug) !== world;
		const target = focus ?? home;
		untrack(() => {
			// Switching cards replaces the drawing. Keep the player's scale and geographic
			// centre, even when the new card leaves a different height for the map.
			if (learn && browse && last?.area.slug === area.slug && last.reset === reset) {
				const resized = width !== last.width || height !== last.height;
				// A fresh station requests focus; dismissing it on the same drawing requests home.
				const keep = focus
					? cameraKey.station && last.station === cameraKey.station && (resized || !destination)
					: destination !== last.home && (!last.station || last.area !== area);
				if (keep) {
					cancelAnimationFrame(frame);
					destination = undefined;
					if (resized)
						camera = {
							k: camera.k,
							x: camera.x + (width - last.width) / 2,
							y: camera.y + (height - last.height) / 2
						};
					return;
				}
			}
			move(target, !jump);
			if (jump && !matchMedia('(prefers-reduced-motion: reduce)').matches)
				svg.animate([{ opacity: 0 }, { opacity: 1 }], 200);
		});
	});
	// a map that opens on a correction (a race's review) waits for its size: its home first
	$effect(() => {
		const tile = correct && tiles.find((s) => s.slug === correct);
		const missed = tiles.filter((s) => misses.includes(s.slug));
		if (tile && fitWidth && width && height)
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
				if (shown(tile) && missed.every(shown) && tile.span * camera.k >= 48) return;
				const both = union([tile.main, ...missed.map((m) => m.main)]);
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
		const fontsLoaded = () => fontVersion++;
		void document.fonts.ready.then(fontsLoaded);
		document.fonts.addEventListener('loadingdone', fontsLoaded);
		return () => document.fonts.removeEventListener('loadingdone', fontsLoaded);
	});
	onDestroy(() => cancelAnimationFrame(frame));

	// The wide map: the stage goes to the back of the page, under all of it (the page's layer is
	// lifted over it), and comes home when the map is usual again.
	function spread(node: HTMLDivElement) {
		if (!wideOn) return;
		const home = node.parentElement!;
		const me = Symbol();
		spreading.add(me);
		document.documentElement.classList.add('map-wide');
		document.body.prepend(node);
		return () => {
			spreading.delete(me);
			if (!spreading.size) {
				document.documentElement.classList.remove('map-wide');
				releasePage();
			}
			home.prepend(node);
		};
	}
	// What the wide map measures: the frame's place, the screen, the page's text and keys. Again
	// when the page changes (a question, a panel, a scroll), at most every 120 ms: never per
	// animation frame.
	const same = (a: GroundTile[], b: GroundTile[]) =>
		a.length === b.length &&
		a.every(
			(r, i) =>
				Math.abs(r.x - b[i].x) < 0.5 &&
				Math.abs(r.y - b[i].y) < 0.5 &&
				Math.abs(r.w - b[i].w) < 0.5 &&
				Math.abs(r.h - b[i].h) < 0.5 &&
				r.key === b[i].key
		);
	$effect(() => {
		if (!wideMap || !mapWide.on) return;
		let queued = 0,
			timer: ReturnType<typeof setTimeout> | undefined,
			last = -Infinity;
		function measure() {
			queued = 0;
			last = performance.now();
			paged = inScrollingPage(mapEl);
			if (paged) return;
			// on whole pixels, as the browser draws the map in its box
			const r = mapEl.getBoundingClientRect();
			const x = Math.round(r.left),
				y = Math.round(r.top);
			if (x !== frameAt.x || y !== frameAt.y) frameAt = { x, y };
			// the stage covers the screen (the layout's viewport) once it is out at the back
			const screen = stageEl.parentElement === document.body ? stageEl : document.documentElement;
			const w = screen.clientWidth,
				h = screen.clientHeight;
			if (w !== screenSize.w || h !== screenSize.h) screenSize = { w, h };
			const roots = [...document.body.children].filter((el) => !el.hasAttribute('data-map-stage'));
			const { obstacles, tiles } = pageUI(roots, { x: 0, y: 0, w, h }, mapEl);
			if (!same(obstacles, pageRects)) pageRects = obstacles;
			if (!same(tiles, pageTiles)) pageTiles = tiles;
			measured = true;
		}
		function schedule(now = false) {
			if (queued || (timer && !now)) return;
			clearTimeout(timer);
			timer = undefined;
			const wait = now ? 0 : last + 120 - performance.now();
			if (wait <= 0) queued = requestAnimationFrame(measure);
			else
				timer = setTimeout(() => {
					timer = undefined;
					queued = requestAnimationFrame(measure);
				}, wait);
		}
		const onStage = (n: Node) =>
			!!(n instanceof Element ? n : n.parentElement)?.closest('[data-map-stage]');
		const changes = new MutationObserver((records) => {
			if (records.some((r) => !onStage(r.target))) schedule();
		});
		changes.observe(document.body, {
			subtree: true,
			childList: true,
			characterData: true,
			attributes: true,
			attributeFilter: [
				'class',
				'data-folding',
				'hidden',
				'open',
				'disabled',
				'inert',
				'aria-hidden',
				'aria-busy'
			]
		});
		const sizes = new ResizeObserver(() => schedule());
		sizes.observe(mapEl);
		sizes.observe(document.body);
		const listen = { capture: true, passive: true };
		const later = () => schedule();
		addEventListener('resize', later);
		addEventListener('scroll', later, listen);
		document.addEventListener('transitionend', later, listen);
		document.addEventListener('animationend', later, listen);
		document.fonts.addEventListener('loadingdone', later);
		remeasure = () => schedule(true);
		schedule();
		return () => {
			remeasure = () => {};
			cancelAnimationFrame(queued);
			clearTimeout(timer);
			changes.disconnect();
			sizes.disconnect();
			removeEventListener('resize', later);
			removeEventListener('scroll', later, listen);
			document.removeEventListener('transitionend', later, listen);
			document.removeEventListener('animationend', later, listen);
			document.fonts.removeEventListener('loadingdone', later);
		};
	});
	const isZoomed = (at: Camera) =>
		learn && browse
			? at.k !== home.k || at.x !== home.x || at.y !== home.y
			: at.k > home.k * (browse ? 1 : 1.02);
	const zoomed = $derived(isZoomed(camera));
	const out = $derived(wideOn && zoomed); // the wide map, zoomed in: out of its frame
	// Only a hand gesture on a phone's browse map folds its panel.
	const narrow = new MediaQuery('max-width: 960px');
	let byHand = $state(false);
	let fold = $state.raw<ReturnType<typeof foldPage>>();
	const keptTop = $derived(fold?.kept.y);
	const folding = $derived(out && browse && narrow.current && byHand);
	let remeasure = () => {};
	$effect(() => {
		if (!out) byHand = false;
	});
	$effect(() => {
		if (!folding) return;
		// Measure again when the viewport or the frame changes size while folded.
		void screenSize;
		void height;
		void width;
		const active = untrack(() => foldPage(mapEl));
		fold = active;
		remeasure();
		return () => {
			active?.restore();
			fold = undefined;
			remeasure();
		};
	});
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
		[asked, selected, ...misses, correct, right, ...Object.keys(lines)].filter(Boolean)
	);
	// the place under a mouse (or a pen), its border drawn so it reads as tappable before the tap
	// (review 1208); a finger has no hover, and a press or a drag hides it
	let hovered = $state('');
	const hoveredTile = $derived(
		hovered && (!metro || browse) && !marks.includes(hovered)
			? tiles.find((s) => s.slug === hovered)
			: undefined
	);
	function hover(e: PointerEvent) {
		const at =
			interactive && e.pointerType !== 'touch' && !pointers.size
				? (e.target as Element | null)?.closest?.('[data-slug]')?.getAttribute('data-slug')
				: '';
		if ((at ?? '') !== hovered) hovered = at ?? '';
	}

	// Measure once per map, font and size. Keep the rings for fitting names in a cropped view.
	const compactWorld = $derived(area.slug === WORLD && fitWidth <= 430);
	// a laptop's quiz screen is far from the eyes: a bus quiz's names a little bigger there
	const wide = $derived(!browse && width > 960);
	const fontSize = $derived(compactWorld ? 11 : wide ? 14 : 12);
	const labels = $derived.by((): MapName[] => {
		if (metro || !named || !fitWidth || !width || !height) return [];
		void fontVersion;
		const measure = document.createElement('canvas').getContext('2d');
		if (!measure) return [];
		const family = getComputedStyle(svg).getPropertyValue('--f-text');
		measure.font = `700 ${fontSize}px ${family || 'sans-serif'}`;
		const ordered = [...tiles].sort((a, b) => b.main.w * b.main.h - a.main.w * a.main.h);
		const fitted: MapName[] = [];
		for (const tile of ordered) {
			const fullName = tx(area.names[tile.slug]);
			const name = world ? fullName : shortName(fullName);
			if (!name) continue;
			const w = measure.measureText(name).width + (compactWorld ? 2 : 4),
				h = compactWorld ? 12 : fontSize + 2;
			const rings = pieces(tile.d).map((piece) =>
				points(piece).map(([x, y]): [number, number] => [box.x + x * sx, box.y + y * sy])
			);
			let main = tile.main;
			if (continent) {
				// The continent mask cuts off land outside its projection frame.
				const x = Math.max(main.x, box.x),
					y = Math.max(main.y, box.y);
				main = {
					x,
					y,
					w: Math.min(main.x + main.w, box.x + box.w) - x,
					h: Math.min(main.y + main.h, box.y + box.h) - y
				};
			}
			if (homeMark && tile.slug === HOME) {
				fitted.unshift({
					x: tile.x,
					y: tile.y,
					minZoom: 1,
					outside: true,
					name,
					slug: tile.slug,
					rings,
					main,
					w,
					h
				});
				continue;
			}
			// Tiny holes in the world's mainland leave narrow rows for names on a phone.
			const fit = fitName(rings, main, tile, w, h, home.k, maxZoom, compactWorld ? 0.25 : 5);
			if (fit) fitted.push({ ...fit, name, slug: tile.slug, rings, main, w, h });
		}
		return fitted;
	});

	let touching = $state(false);
	let rested = $state.raw<{ at: Camera; area: Area }>();
	$effect(() => {
		if (!named || touching || (rested?.at === camera && rested.area === area)) return;
		const snapshot = { at: camera, area };
		const timer = setTimeout(() => (rested = snapshot), 120);
		return () => clearTimeout(timer);
	});
	const still = $derived(rested?.area === area ? rested.at : undefined);
	// where names may go: the frame, or the whole screen once the wide map is zoomed in
	const namesOut = $derived(wideOn && !!still && isZoomed(still));
	const nameView = $derived(namesOut ? view : frameBox);
	// the stations' names are set for the camera at rest: they ride along a pan (a reveal's small
	// shift as the keys change), and hide while it zooms
	const stationNamesOn = $derived(!!still && Math.abs(camera.k / still.k - 1) < 0.02);
	const back = $derived(!!((inside || upFromRoot) && onnavigate));
	// KADASTR: reserve the actual attribution footprint, including when the language changes.
	let creditWidth = $state(0),
		creditHeight = $state(0);
	// The asked bus's line on screen at rest (the districts' names keep clear of it); after the
	// answer, its stops and where their names go: the ends always, a middle stop only with its
	// name (one with no room loses its dot too).
	function lineAt(route: BusRoute, at: Camera) {
		return points(route.d).map(([x, y]) => {
			const p = onMap({ x, y });
			return { x: p.x * at.k + at.x, y: p.y * at.k + at.y };
		});
	}
	const line = $derived(route && still ? lineAt(route, still) : []);
	const STOP = 6; // a middle stop's dot; an end's is bigger
	const stopSize = $derived(wide ? 15 : 12); // an end's name is a pixel bigger
	const stopNames = $derived.by(() => {
		if (!route || !stops || !still || !width) return [];
		void fontVersion;
		const measure = document.createElement('canvas').getContext('2d');
		if (!measure) return [];
		const family = getComputedStyle(svg).getPropertyValue('--f-text') || 'sans-serif';
		const last = route.stops.length - 1;
		const spots = route.stops.map((s, i) => {
			const p = onMap(s),
				end = i === 0 || i === last,
				name = tx(s.name);
			measure.font = `${end ? 800 : 700} ${stopSize + Number(end)}px ${family}`;
			// the box the letters take, as the page draws them: the name sits on its baseline
			const m = measure.measureText(name);
			return {
				x: p.x * still.k + still.x,
				y: p.y * still.k + still.y,
				w: m.width + 4,
				h: Math.ceil(m.fontBoundingBoxAscent + m.fontBoundingBoxDescent),
				rise: m.fontBoundingBoxAscent,
				end,
				name
			};
		});
		const free = { x: 6, y: head, w: width - 12, h: height - foot - head };
		const placed = placeStops(spots, line, free, wideObstacles, STOP + 1);
		return spots.flatMap((s, i) => {
			const r = placed[i];
			return r && !wideObstacles.some((block) => clip(r, block))
				? [{ ...r, name: s.name, end: s.end, rise: s.rise, dot: s }]
				: [];
		});
	});
	// the map's own keys over the land (the back square, "−"), in the frame's pixels; and its source line
	const mapKeys = $derived.by((): Rect[] => {
		const rects: Rect[] = [];
		if (back) rects.push({ x: inset + 6, y: 6, w: 52, h: 52 });
		if (zoomed && zoomKey)
			rects.push({ x: width - inset - 56, y: browse ? 12 : height - 56, w: 44, h: 44 });
		return rects;
	});
	// KADASTR: the credit follows the visible bottom-right corner above the kept row.
	const creditBox = $derived(
		(area.credit || metro) && browse
			? {
					x: (keptTop === undefined ? frameAt.x + width - inset : screenSize.w) - 8 - creditWidth,
					y: (keptTop ?? frameAt.y + height) - 8 - creditHeight,
					w: creditWidth,
					h: creditHeight
				}
			: undefined
	);
	const tileBoxes: GroundTile[] = $derived(
		creditBox ? [...pageTiles, inflate(creditBox, 4)] : pageTiles
	);
	const wideObstacles = $derived.by(() => {
		if (!namesOut) return [];
		const rects = [...pageRects, ...tileBoxes].map((r) => inflate(shift(r, frameAt, -1), MARGIN));
		return rects.concat(mapKeys.map((r) => inflate(r, MARGIN)));
	});
	const obstacles = $derived.by(() => {
		const rects: Rect[] = [...wideObstacles];
		if (!namesOut && !browse)
			rects.push({ x: 0, y: 0, w: width, h: head }, { x: 0, y: height - foot, w: width, h: foot });
		rects.push(...alongLine(line));
		for (const { x, y, r } of stationDots) rects.push({ x: x - r, y: y - r, w: 2 * r, h: 2 * r });
		if (still && reviewRoutes)
			for (const r of reviewRoutes) rects.push(...alongLine(lineAt(r, still)));
		if (namesOut) return rects;
		if (back) rects.push({ x: inset + 6, y: 6, w: 52, h: 52 });
		if (still && isZoomed(still)) rects.push({ x: width - inset - 56, y: 12, w: 44, h: 44 });
		if (area.credit || (browse && metro))
			rects.push({
				x: width - inset - 8 - creditWidth,
				y: height - 8 - creditHeight,
				w: creditWidth,
				h: creditHeight
			}); // KADASTR: credit at lower right.
		return rects;
	});

	const anchor = $derived(
		missedStation
			? { main: { ...onMap(missedStation), w: 0, h: 0 } }
			: stationBounds && browse
				? { main: stationBounds }
				: tiles.find((s) => s.slug === (wrong || selected || correct || asked))
	);
	// Choose the less crowded side at rest. During a gesture the caption just follows its tile.
	function captionAt(at: Camera, preferBelow: boolean) {
		if (!anchor || !caption) return null;
		if (browse && activeStation) return { x: width / 2, y: 8 + captionHeight / 2 };
		const main = anchor.main,
			w = captionWidth,
			h = captionHeight;
		const x = Math.min(
			width - 12 - w / 2,
			Math.max(12 + w / 2, (main.x + main.w / 2) * at.k + at.x)
		);
		let upper = browse ? 12 : head + 4,
			lower = height - (browse ? 12 : Math.max(12, foot));
		if (browse && back && x - w / 2 < inset + 62) upper = 62;
		if (browse && isZoomed(at) && x + w / 2 > width - inset - 60) upper = 60;
		// KADASTR: keep the caption above the source.
		if (browse && area.credit && x + w / 2 > width - inset - 12 - creditWidth)
			lower -= creditHeight;
		const top = main.y * at.k + at.y,
			bottom = top + main.h * at.k;
		const above = top - 8 - h / 2,
			below = bottom + 8 + h / 2;
		const fits = (y: number) => y - h / 2 >= upper && y + h / 2 <= lower;
		if (missedStation && activeStation) {
			const right = onMap(activeStation.station).y * at.k + at.y;
			if (right >= top && fits(above)) return { x, y: above };
			if (right < top && fits(below)) return { x, y: below };
		}
		if (fits(below) && (preferBelow || !fits(above))) return { x, y: below };
		if (fits(above)) return { x, y: above };
		const preferred = top - upper > lower - bottom ? above : below;
		return { x, y: Math.max(upper + h / 2, Math.min(lower - h / 2, preferred)) };
	}
	// every station's dot on the screen at rest (a lit one with its halo), and the tracks there
	const stationDots = $derived.by((): ScreenDot[] => {
		if (!metro || !still) return [];
		return drawnStations(metro, scene).map((station) => {
			const p = onMap(station);
			const r = station.slug === metroActive || scene?.lit?.includes(station.slug) ? 9 : 5;
			return { slug: station.slug, x: p.x * still.k + still.x, y: p.y * still.k + still.y, r };
		});
	});
	const metroTracks = $derived.by((): Point[] => {
		if (!metro || !still || !named) return [];
		const out: Point[] = [];
		const { x, y, w, h } = nameView;
		const off = (p: Point, q: Point) =>
			Math.max(p.x, q.x) < x ||
			Math.min(p.x, q.x) > x + w ||
			Math.max(p.y, q.y) < y ||
			Math.min(p.y, q.y) > y + h;
		for (const line of metro.lines) {
			const track = points(line.d).map(([x, y]) => {
				const p = onMap({ x, y });
				return { x: p.x * still.k + still.x, y: p.y * still.k + still.y };
			});
			for (let i = 0; i + 1 < track.length; i++) {
				const p = track[i],
					q = track[i + 1];
				if (off(p, q)) continue;
				const steps = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 6));
				for (let k = 0; k <= steps; k++)
					out.push({ x: p.x + ((q.x - p.x) * k) / steps, y: p.y + ((q.y - p.y) * k) / steps });
			}
		}
		return out;
	});
	// The named stations (a reveal's asked and answer, a tapped one and its neighbours) go beside
	// their own dots first; browsing, the others' names then show where they fit.
	const metroLabels = $derived.by(() => {
		type Named = ScreenDot & { name: string; two?: string; sizes: { w: number; h: number }[] };
		const none = { beside: [] as Named[], optional: [] as MapName[] };
		if (!metro || !still || !named) return none;
		void fontVersion;
		const ctx = document.createElement('canvas').getContext('2d');
		if (!ctx) return none;
		ctx.font = `700 ${fontSize}px ${getComputedStyle(svg).getPropertyValue('--f-text')}`;
		const wide = (text: string) => ctx.measureText(text).width + 6;
		const sized = (s: (typeof stations)[number]) => {
			const name = tx(s.name);
			return { slug: s.slug, name, w: wide(name), h: fontSize + 4 };
		};
		// a long name may take two lines, broken where they come out the most even
		const twoLines = (name: string) => {
			const words = name.split(' ');
			const cuts = words
				.slice(1)
				.map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
			const [a, b] = cuts.sort(
				(x, y) => Math.max(...x.map(wide)) - Math.max(...y.map(wide))
			)[0] ?? [name, ''];
			return b
				? {
						two: `${a}\n${b}`,
						w: Math.max(wide(a), wide(b)),
						h: 2 * fontSize + 6,
						rows: [wide(a), wide(b)]
					}
				: undefined;
		};
		const dots = new Map(stationDots.map((d) => [d.slug, d]));
		return {
			beside: revealedStations.flatMap((s): Named[] => {
				const dot = dots.get(s.slug);
				if (!dot) return [];
				const { name, w, h } = sized(s);
				const two = twoLines(name);
				return [{ ...dot, name, two: two?.two, sizes: two ? [{ w, h }, two] : [{ w, h }] }];
			}),
			optional: browse
				? stations
						.filter((s) => !revealedStations.includes(s))
						.map((s) => stationLabel({ ...onMap(s), ...sized(s) }, still.k))
				: []
		};
	});

	const layout = $derived.by(() => {
		// a bus's answer: the map is its stops' alone, the districts' names fade out
		if (!named || !still || stops) return { names: [], preferBelow: false };
		const place = (blocked: Rect[]) => {
			if (!metro) return visibleNames(labels, still, home.k, nameView, blocked);
			const { beside, optional } = metroLabels;
			const spots = placeStationNames(
				beside,
				stationDots,
				metroTracks,
				{ x: nameView.x + 4, y: nameView.y + 4, w: nameView.w - 8, h: nameView.h - 8 },
				blocked,
				scene?.stretch?.stations
			);
			const placed = spots.map((spot): MapName => {
				const { slug, name, two, sizes } = beside.find((b) => b.slug === spot.slug)!;
				const { w, h } = sizes[spot.lines - 1];
				const x = (spot.x - still.x) / still.k,
					y = (spot.y - still.y) / still.k;
				const text = spot.lines > 1 && two ? two : name;
				return { slug, name: text, x, y, w, h, minZoom: 1, main: { x, y, w: 0, h: 0 }, rings: [] };
			});
			const boxes = placed.map(({ w, h }, i) => ({
				x: spots[i].x - w / 2,
				y: spots[i].y - h / 2,
				w,
				h
			}));
			return [
				...placed,
				...visibleNames(optional, still, home.k, nameView, [...blocked, ...boxes])
			];
		};
		const above = captionAt(still, false);
		if (!above) return { names: place(obstacles), preferBelow: false };
		const withCaption = (p: Point) =>
			place([
				...obstacles,
				{ x: p.x - captionWidth / 2, y: p.y - captionHeight / 2, w: captionWidth, h: captionHeight }
			]);
		const names = withCaption(above);
		const below = captionAt(still, true);
		if (below && below.y !== above.y) {
			const alternative = withCaption(below);
			if (alternative.length > names.length) return { names: alternative, preferBelow: true };
		}
		return { names, preferBelow: false };
	});
	const bubble = $derived(captionAt(camera, layout.preferBelow));
	// Ask the drawing which tiles actually overlap painted land. The SVG viewport is the
	// screen in wide mode. Sample during a gesture without walking the page on every frame.
	let overLand = $state.raw<boolean[]>([]);
	let sampledAt = -Infinity;
	$effect(() => {
		if (!out) {
			overLand = [];
			return;
		}
		const boxes = tileBoxes;
		void camera;
		void area;
		const timer = setTimeout(
			() => {
				sampledAt = performance.now();
				const query = svg.createSVGRect();
				const hits = boxes.map((r) => {
					query.x = r.x;
					query.y = r.y;
					query.width = r.w;
					query.height = r.h;
					return svg.getIntersectionList(query, null).length > 0;
				});
				if (hits.length !== overLand.length || hits.some((hit, i) => hit !== overLand[i]))
					overLand = hits;
			},
			Math.max(0, sampledAt + 64 - performance.now())
		);
		return () => clearTimeout(timer);
	});
	// Fill the language and theme keys themselves, preserving their own hit areas and corners.
	$effect(() => {
		if (!out) return;
		const keys = tileBoxes.flatMap((r, i) => (r.key && overLand[i] ? [r.key] : []));
		for (const key of keys) key.setAttribute('data-map-on-land', '');
		return () => {
			for (const key of keys) key.removeAttribute('data-map-on-land');
		};
	});
	// the masks round the neighbours and a continent's cut countries reach the screen's edges too
	const surroundBox = $derived(out ? view : frameBox);
	const maskRegion = $derived(wideOn ? view : frameBox);
	// Between resting layouts keep existing anchors. Only home needs a new position as
	// the player pans or pinches; fitting every coastline on animation frames stalls a phone.
	const shownNames = $derived.by(() => {
		if (!homeMark || camera === still || !labels[0]?.outside) return layout.names;
		const fixed = [labels[0], ...layout.names.filter((n) => !n.outside)];
		const blocked = bubble
			? [
					...obstacles,
					{
						x: bubble.x - captionWidth / 2,
						y: bubble.y - captionHeight / 2,
						w: captionWidth,
						h: captionHeight
					}
				]
			: obstacles;
		return visibleNames(fixed, camera, home.k, out ? view : frameBox, blocked, false);
	});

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
		const r = mapEl.getBoundingClientRect(); // the frame: the drawing's own box on the wide map
		return { x: e.clientX - r.left, y: e.clientY - r.top };
	};
	function gesture(before: Point, after: Point, factor: number) {
		lastTap = undefined;
		cancelAnimationFrame(frame);
		const k = Math.min(home.k * maxZoom, Math.max(home.k, camera.k * factor));
		destination = k === home.k ? home : undefined;
		if (k === home.k) {
			camera = home;
			return;
		}
		let x = after.x - ((before.x - camera.x) * k) / camera.k,
			y = after.y - ((before.y - camera.y) * k) / camera.k;
		if (browse) {
			// the place keeps a part past the frame's middle (or the screen's, on the wide map)
			const limit = metro ? held : box;
			const across = [width / 2],
				down = [height / 2];
			if (wideOn) (across.push(view.x + view.w / 2), down.push(view.y + view.h / 2));
			x = clampAxis(x, across, limit.x, limit.x + limit.w, k);
			y = clampAxis(y, down, limit.y, limit.y + limit.h, k);
		}
		camera = { k, x, y };
		// the player's own hands moved the map in: the panel under it may fold
		byHand = true;
	}
	function pointerDown(e: PointerEvent) {
		if (e.button !== 0) return;
		// Text inside a pass-through wrapper still belongs to the page.
		if (out && !pointers.size && pageRects.some((r) => within({ x: e.clientX, y: e.clientY }, r)))
			return;
		hovered = '';
		const p = local(e);
		if (!pointers.size) {
			down = p;
			dragged = false;
		} else dragged = true;
		touching = true;
		pointers.set(e.pointerId, p);
		svg.setPointerCapture(e.pointerId);
	}
	function pointerMove(e: PointerEvent) {
		const old = pointers.get(e.pointerId);
		if (!old) return hover(e);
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
		if (metro && !browse && !stations.some((s) => s.slug === slug)) return;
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
	function release(e: PointerEvent) {
		const held = pointers.delete(e.pointerId);
		touching = pointers.size > 0;
		return held;
	}
	function pointerUp(e: PointerEvent) {
		if (!release(e) || dragged || !interactive) return;
		const p = local(e);
		if (performance.now() - zoomStarted <= 350) return;
		const hit = document.elementFromPoint(e.clientX, e.clientY);
		// KADASTR: tapping plain district ground must not select a nearby mavze.
		if (hit?.closest('.plain-ground')) {
			lastTap = undefined;
			return;
		}
		if (metro) {
			const nearby = stations
				.map((s) => {
					const dot = screen(onMap(s));
					return { slug: s.slug, distance: Math.hypot(dot.x - p.x, dot.y - p.y) };
				})
				.filter((s) => s.distance <= 12)
				.sort((a, b) => a.distance - b.distance);
			// Labels are a pointer-transparent overlay so drags and pinches reach the map. In a
			// quiz a dot under the finger wins over a name beside it (Qo‘shnilar names the asked
			// station while its neighbours are tapped).
			const label =
				(browse || !nearby.length) &&
				still === camera &&
				shownNames.find((name) => {
					const center = screen(name);
					return Math.abs(center.x - p.x) <= name.w / 2 && Math.abs(center.y - p.y) <= name.h / 2;
				});
			if (label) {
				tap(label.slug);
				return;
			}
			if (nearby.length > 1 && zoomAt(p)) {
				zoomStarted = performance.now();
				lastTap = undefined;
				return;
			}
			if (nearby.length) {
				tap(nearby[0].slug);
				return;
			}
			if (!browse) return;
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
		e.preventDefault();
		const p = local(e);
		const unit =
			e.deltaMode === WheelEvent.DOM_DELTA_LINE
				? 16
				: e.deltaMode === WheelEvent.DOM_DELTA_PAGE
					? height
					: 1;
		const delta = browse ? (e.deltaY * unit) / 100 : Math.sign(e.deltaY);
		gesture(p, p, Math.exp(-delta * 0.18));
	}
	function keys(e: KeyboardEvent, slug: string) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			activate(slug);
		}
	}
</script>

<div class="fit-frame" bind:clientWidth={fitWidth}>
	<div
		class="map"
		class:browse
		style:--fit-inset="{inset}px"
		bind:this={mapEl}
		bind:clientWidth={width}
		bind:clientHeight={height}
	>
		<!-- the drawing and its names: in the box, or (the wide map) the whole screen under the page -->
		<div
			class="stage"
			class:wide={wideOn}
			class:out
			class:browse
			data-map-stage
			bind:this={stageEl}
			style:--frame-x={wideOn ? `${frameAt.x}px` : undefined}
			style:--frame-y={wideOn ? `${frameAt.y}px` : undefined}
			style:--frame-w={wideOn ? `${width}px` : undefined}
			style:--frame-h={wideOn ? `${height}px` : undefined}
			{@attach spread}
		>
			<svg
				bind:this={svg}
				class:browse
				class:picker={!!fills}
				role="group"
				aria-label={area.slug === WORLD ? t('world') : tx(area.name)}
				onpointerdown={pointerDown}
				onpointermove={pointerMove}
				onpointerup={pointerUp}
				onpointercancel={release}
				onlostpointercapture={release}
				onpointerleave={() => (hovered = '')}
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
						<mask
							id="{uid}-surround"
							maskUnits="userSpaceOnUse"
							x={surroundBox.x}
							y={surroundBox.y}
							width={surroundBox.w}
							height={surroundBox.h}
						>
							<rect
								x={surroundBox.x}
								y={surroundBox.y}
								width={surroundBox.w}
								height={surroundBox.h}
								fill="url(#{uid}-edge)"
							/>
						</mask>
						{#if continent}{@const f = onScreen(box)}
							<radialGradient id="{uid}-fade" r="50%">
								<stop offset="0.6" stop-color="white" />
								<stop offset="0.94" stop-color="white" stop-opacity="0" />
							</radialGradient>
							<mask
								id="{uid}-frame"
								maskUnits="userSpaceOnUse"
								x={maskRegion.x}
								y={maskRegion.y}
								width={maskRegion.w}
								height={maskRegion.h}
							>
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
							<mask
								id="{uid}-beyond"
								maskUnits="userSpaceOnUse"
								x={maskRegion.x}
								y={maskRegion.y}
								width={maskRegion.w}
								height={maskRegion.h}
							>
								<!-- half faded at the frame, gone ~12 px past it: before the map's own edge -->
								<rect
									x={f.x}
									y={f.y}
									width={f.w}
									height={f.h}
									fill="white"
									filter="url(#{uid}-soft)"
								/>
							</mask>
						{/if}
					{/if}{#if shine}<clipPath id="{uid}-land"
							>{#each tiles as s (s.slug)}<path d={s.d} />{/each}</clipPath
						>{/if}</defs
				>
				<g transform={shiftAt}>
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
										class:wrong={misses.includes(s.slug)}
										class:correct={s.slug === correct || s.slug === right}
										role={interactive && (!metro || browse) ? 'button' : 'img'}
										tabindex={interactive && (!metro || browse) ? 0 : undefined}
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
										class:wrong={misses.includes(s.slug)}
										class:correct={s.slug === correct || s.slug === right}
									/>{/each}
								{#if hoveredTile}<path
										class="top hover-halo"
										aria-hidden="true"
										d={hoveredTile.d}
									/><path class="top hover" aria-hidden="true" d={hoveredTile.d} />{/if}
								{#if shine}<g class="shine" clip-path="url(#{uid}-land)" aria-hidden="true"
										><rect
											width={area.drawing.width}
											height={area.drawing.height}
											fill="url(#{uid}-shine)"
										/></g
									>{/if}
								{#if metro}<MetroLayer
										map={metro}
										scale={camera.k * sx}
										active={metroActive}
										neighbours={metroReveal}
										grey={greyMetro}
										pulse={!!asked && !metroReveal}
										correct={metroReveal && focusCorrection && !!correct}
										wrong={missedStation?.slug}
										known={knownStations}
										{scene}
										{browse}
										{onpick}
									/>{/if}
							</g>
						</g>
					</g>
					<!-- the buses: lines over the districts that take no taps; the known ones gold, the asked one
		     bold, on a deep-teal edge and a light halo so it reads on milk and on the ground alike -->
					{#if routes.length || route}<g class="routes" aria-hidden="true" transform={cameraAt}
							><g transform="translate({box.x} {box.y}) scale({sx} {sy})"
								>{#each routes.filter((r) => !goldRoutes.includes(r.slug)) as r (r.slug)}<path
										class="faint"
										d={r.d}
									/>{/each}{#each routes.filter( (r) => goldRoutes.includes(r.slug) ) as r (r.slug)}<path
										class="edge"
										d={r.d}
									/>{/each}{#each routes.filter( (r) => goldRoutes.includes(r.slug) ) as r (r.slug)}<path
										class="gold"
										d={r.d}
									/>{/each}{#each reviewRoutes ?? [] as r (r.slug)}
									<path class="missed-route" d={r.d} />
								{/each}{#if route && reviewRoutes}
									<path class="edge asked" d={route.d} />
									<path class="right-route" d={route.d} />
								{:else if route}<path class="halo" d={route.d} /><path
										class="edge asked"
										d={route.d}
									/><path class="gold asked" d={route.d} />{/if}</g
							></g
						>{/if}
					{#if route}{#each [route.stops[0], route.stops.at(-1)] as s, i (i)}{#if s}{@const p =
									screen(onMap(s))}<circle
									class="stop end"
									aria-hidden="true"
									cx={p.x}
									cy={p.y}
									r={STOP + 1}
								/>{/if}{/each}{/if}
					{#each dots as tile (tile.slug)}
						{@const p = screen(tile)}
						<circle
							aria-hidden="true"
							cx={p.x}
							cy={p.y}
							r="5"
							data-slug={tile.slug}
							style:--fill={fill(tile.slug)}
							class:hover={tile.slug === hovered}
							class:asked={tile.slug === asked}
							class:selected={tile.slug === selected}
							class:wrong={misses.includes(tile.slug)}
							class:correct={tile.slug === correct || tile.slug === right}
						/>
					{/each}
				</g>
			</svg>
			{#if named}
				<svg
					class="names"
					class:quiet={!browse && !metro}
					aria-hidden="true"
					style:--name-size="{fontSize}px"
				>
					<g transform={shiftAt}>
						{#each metro && !stationNamesOn ? [] : shownNames as l (l.slug)}
							{@const p = screen(l)}
							<text
								transition:fade={{
									duration: metro || homeMark || prefersReducedMotion.current ? 0 : 150
								}}
								data-label={metro ? l.slug : undefined}
								x={p.x}
								y={p.y}
								>{#if l.name.includes('\n')}{#each l.name.split('\n') as line, i (i)}<tspan
											x={p.x}
											dy={i ? '1.15em' : '-0.575em'}>{line}</tspan
										>{/each}{:else}{l.name}{/if}</text
							>
						{/each}
						<!-- a bus's stops, a dot and its name each, once the camera rests on the route -->
						{#if stopNames.length && still === camera}<g
								class="stops"
								style:--stop-size="{stopSize}px"
								transition:fade={{ duration: prefersReducedMotion.current ? 0 : 200 }}
								>{#each stopNames as n, i (i)}{#if !n.end}<circle
											class="stop"
											cx={n.dot.x}
											cy={n.dot.y}
											r={STOP - 1}
										/>{/if}<text class:end={n.end} x={n.x + n.w / 2} y={n.y + n.rise}>{n.name}</text
									>{/each}</g
							>{/if}
					</g>
				</svg>
			{/if}
			{#if wideOn}
				<div class="tile-layer" aria-hidden="true">
					{#if fold?.panel}
						<!-- Clipping the panel clips its shadow too. Keep its own elevation under the row. -->
						<div
							class="panel fold-shadow"
							style:left={fold.kept.x + 'px'}
							style:top={fold.kept.y + 'px'}
							style:width={fold.kept.w + 'px'}
							style:height={fold.kept.h + 'px'}
							style:border-radius={fold.round + 'px'}
						></div>
					{/if}
					{#each tileBoxes as r, i (i)}
						{#if !r.key && out && overLand[i]}
							<div
								class="ground-tile"
								transition:fade={{ duration: prefersReducedMotion.current ? 0 : 150 }}
								style:left={r.x + 'px'}
								style:top={r.y + 'px'}
								style:width={r.w + 'px'}
								style:height={r.h + 'px'}
							></div>
						{/if}
					{/each}
				</div>
			{/if}
		</div>
		{#if caption && anchor}<span
				class="cap caption"
				class:station-caption={browse && !!activeStation}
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
		{#if back}<button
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
		{#if zoomed && zoomKey}<button
				class="cap zoom"
				class:browse
				aria-label={t('zoomOut')}
				onclick={() => {
					if (browse && activeStation) onpick?.('');
					move(home, true);
				}}>−</button
			>{/if}
		<!-- KADASTR: the source at the tab map's corner; a quiz shows it under its question. -->
		{#if (area.credit || metro) && browse}<div
				class="credit"
				class:fold-credit={keptTop !== undefined}
				style:--credit-bottom={keptTop === undefined
					? undefined
					: screenSize.h - keptTop + 8 + 'px'}
				bind:clientWidth={creditWidth}
				bind:clientHeight={creditHeight}
			>
				{#if metro}<a
						class="osm"
						href="https://www.openstreetmap.org/copyright"
						target="_blank"
						rel="noopener">{t('osmShort')}</a
					>
				{:else}<MahallaCredit />{/if}
			</div>{/if}
	</div>
</div>

<style>
	/* KADASTR: the SOATO line at the map's lower right, clear of its edges. */
	.credit {
		position: absolute;
		right: calc(var(--fit-inset) + 8px);
		bottom: 8px;
		line-height: 1;
	}
	/* KADASTR: keep the link itself in the same position as its tile and label obstacle. */
	.fold-credit {
		position: fixed;
		right: 8px;
		bottom: var(--credit-bottom);
	}
	.osm {
		color: var(--on-ground-3);
		font-size: 10px;
		text-shadow: 0 0 3px var(--cap-lip);
	}
	.caption.station-caption {
		width: max-content;
		max-width: calc(100% - 2 * var(--fit-inset) - 128px);
		white-space: normal;
		text-align: center;
		text-wrap: balance;
	}
	/* the drawing's layer: the map's box, or (the wide map) the whole screen at the back of the page,
	   which is lifted over it */
	.stage {
		position: absolute;
		inset: 0;
	}
	.stage.wide {
		position: fixed;
		z-index: 0;
	}
	.tile-layer {
		position: absolute;
		inset: 0;
		overflow: clip;
		pointer-events: none;
	}
	.fold-shadow {
		position: absolute;
		background: none;
	}
	.ground-tile {
		position: absolute;
		border-radius: var(--r);
		background: var(--ground-top);
		box-shadow: 0 14px 28px var(--shade);
		pointer-events: auto;
	}
	:global(html.map-wide .app) {
		position: relative;
		z-index: 1;
	}
	/* the wide map's land keeps to its frame at rest, with the box's own edges; zoomed in, it runs
	   to the screen's (no mask, and only the lip under the land: the glow's blur over the whole
	   screen would slow a phone's pan) */
	.stage.wide:not(.out) > svg:not(.names) {
		--fade-x: 0px;
		--fade-y: 0px;
		mask-image:
			linear-gradient(
				to right,
				transparent,
				black var(--fade-x),
				black calc(100% - var(--fade-x)),
				transparent
			),
			linear-gradient(
				to bottom,
				transparent,
				black var(--fade-y),
				black calc(100% - var(--fade-y)),
				transparent
			);
		mask-composite: intersect;
		mask-repeat: no-repeat;
		mask-size: var(--frame-w) var(--frame-h);
		mask-position: var(--frame-x) var(--frame-y);
	}
	.stage.wide.out > svg.browse {
		mask-image: none;
		filter: drop-shadow(0 3px 0 var(--map-shadow));
	}
	.stage.wide.out .surround path {
		pointer-events: visiblePainted;
	}
	.stage.wide.browse > svg:not(.names) {
		--fade-x: 20px;
		--fade-y: 20px;
	}
	@media (max-width: 960px) {
		.stage.wide.browse > svg:not(.names) {
			--fade-x: 0px;
		}
	}
	/* the wide map's fold (fold.ts): the panel's parts slide down, cut to the kept row; while a
	   part is folding the page round it cannot scroll (the slid part would make it) */
	:global(html.map-wide [data-folding]) {
		transform: none;
		clip-path: inset(-80px round 0px);
		transition:
			transform 0.2s var(--out),
			clip-path 0.2s var(--out);
	}
	:global(html.map-wide.map-folded [data-folding]) {
		transform: translateY(var(--fold-y));
		clip-path: var(--fold-cut);
	}
	:global(html.map-folded [data-folding] [inert]) {
		visibility: hidden;
	}
	:global(html.map-folded .page-scroll[data-folding]) {
		overflow: hidden;
	}
	:global(.content:has([data-folding])) {
		overflow: clip;
	}
	@media (prefers-reduced-motion: reduce) {
		:global(html.map-wide [data-folding]) {
			transition: none;
		}
	}
	/* the page's wrappers round its text and keys let a tap through to the wide map under them */
	:global([data-map-through]) {
		pointer-events: none;
	}
	:global(:where([data-map-through]) > :where(:not([data-map-through]))) {
		pointer-events: auto;
	}
	.fit-frame {
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
	}
	.map {
		width: 100%;
		height: 100%;
		position: relative;
		overflow: hidden;
		isolation: isolate;
	}
	@media (max-width: 960px) {
		.map.browse {
			width: var(--atlas-width, 100vw);
			margin-inline: calc((100% - var(--atlas-width, 100vw)) / 2);
		}
		/* the land runs off the screen's own sides; it fades only above and below */
		.map.browse svg.browse {
			mask-image: linear-gradient(
				to bottom,
				transparent,
				black 20px,
				black calc(100% - 20px),
				transparent
			);
		}
	}
	svg {
		display: block;
		width: 100%;
		height: 100%;
		touch-action: none;
		user-select: none;
	}
	svg.browse {
		mask-image:
			linear-gradient(to right, transparent, black 20px, black calc(100% - 20px), transparent),
			linear-gradient(to bottom, transparent, black 20px, black calc(100% - 20px), transparent);
		mask-composite: intersect;
		filter: drop-shadow(0 0 12px var(--map-glow)) drop-shadow(0 3px 0 var(--map-shadow));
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
	/* a hovered place: its border only, the fill as it is; by night a milk line under it, so
	   the side on the dark ground stays drawn too */
	path.hover,
	.hover-halo {
		fill: none;
	}
	.hover {
		stroke: var(--ring-deep);
		stroke-width: 2.5;
	}
	.hover-halo {
		stroke: none;
	}
	:global(:root[data-theme='dark']) .hover-halo {
		stroke: var(--tile-a);
		stroke-width: 5;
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
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	/* in a bus quiz the districts' names only help to read where the line goes */
	.quiet text {
		fill-opacity: 0.6;
	}
	.routes path {
		fill: none;
		stroke-linecap: round;
		stroke-linejoin: round;
		pointer-events: none;
	}
	.routes .faint {
		stroke: var(--ring-deep);
		stroke-opacity: 0.32;
		stroke-width: 1.5;
	}
	.routes .edge {
		stroke: var(--ring-deep);
		stroke-width: 4.5;
	}
	.routes .gold {
		stroke: var(--gold);
		stroke-width: 2.5;
	}
	.routes .halo {
		stroke: var(--tile-a);
		stroke-opacity: 0.85;
		stroke-width: 11;
	}
	.routes .edge.asked {
		stroke-width: 7.5;
	}
	.routes .missed-route {
		stroke: var(--red);
		stroke-width: 9;
	}
	.routes .right-route {
		stroke: var(--key-hi);
		stroke-width: 4.5;
	}
	.routes .gold.asked {
		stroke-width: 4.5;
	}
	circle.stop {
		fill: var(--tile-a);
		stroke: var(--ring-deep);
		stroke-width: 2.5;
		pointer-events: none;
	}
	circle.stop.end {
		fill: var(--ring-deep);
		stroke: var(--tile-a);
	}
	.stops text {
		dominant-baseline: alphabetic;
		font: 700 var(--stop-size) var(--f-text);
	}
	.stops text.end {
		font: 800 calc(var(--stop-size) + 1px) var(--f-text);
	}
	text {
		text-anchor: middle;
		dominant-baseline: central;
		font: 700 var(--name-size) var(--f-text);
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
		left: calc(var(--fit-inset) + 6px);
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
		right: calc(var(--fit-inset) + 12px);
		width: 44px;
		height: 44px;
		font-size: 24px;
	}
	.zoom.browse {
		top: 12px;
		bottom: auto;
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
