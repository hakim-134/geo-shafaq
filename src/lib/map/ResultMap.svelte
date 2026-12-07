<script lang="ts">
	// Where the place really was and where the player guessed, joined by a dashed line (Yandex).
	// Tapping the real place's badge opens its panorama on Yandex Maps.
	// With reveal (one round's result): the map frames both points, the line runs from the
	// guess to the real place, and the real pin drops there; onlanded says when it has.
	// With crowd (km): the crowd's gold ring around the real place, pulsing out as the pin lands.
	import type { BadgeFrame } from '#lib/game/five-k.svelte.js';
	import { onMount, type Snippet } from 'svelte';
	import {
		addBorder,
		bounds,
		boxOf,
		COLORS,
		countryShape,
		createMap,
		crowdLabel,
		crowdPulse,
		crowdRing,
		circleBox,
		dropMarker,
		flagMarker,
		growLine,
		guessLine,
		kmBetween,
		marker,
		yandexType,
		type PinPlayer,
		type BBox,
		type Layer,
		type YMap
	} from './map.js';
	import type { LatLon } from '#lib/api/client.js';
	import { pinColor } from '#lib/barg/skins.js';
	import { fmtDistance } from '#lib/format.js';
	import { i18n, t } from '#lib/i18n/index.svelte.js';
	import { load, save } from '#lib/storage.js';

	export interface Pair {
		actual: LatLon;
		heading?: number; // the round's first heading: the badge opens the panorama facing it
		guess?: LatLon;
		label?: string;
		guessColor?: string; // a room's player
		guessLabel?: string;
		guessPlayer?: PinPlayer;
		trail?: string; // a room's player's: '' for none
	}

	interface Props {
		pairs: Pair[];
		bbox: BBox;
		layer: Layer; // the look the player chose on the guess map
		guessBounds?: BBox; // frame guesses inside this box; use the box itself for an empty result
		smooth?: boolean; // animate a change of rounds
		reveal?: boolean;
		crowd?: number; // the average distance of the round's guesses, km
		onlanded?: () => void;
		overlay?: Snippet<[BadgeFrame]>;
	}
	let {
		pairs,
		bbox,
		layer,
		guessBounds,
		smooth = false,
		reveal = false,
		crowd,
		onlanded,
		overlay
	}: Props = $props();

	let el: HTMLDivElement;
	let map = $state<YMap | null>(null);
	/* eslint-disable @typescript-eslint/no-explicit-any */
	let drawn: any[] = [];
	let drawnKey = '';
	let run = 0;

	const RING_FIT = 8; // the ring may be this many times the farthest guess, and still be framed
	const PULSE_MS = 1000; // one pulse and the wait for the badge to land: as .sg-crowd-pulse
	const PULSE_DELAY_MS = 350;

	onMount(() => {
		let gone = false;
		createMap({ container: el, lang: i18n.lang, layer, bbox }).then(
			(m) => {
				if (gone) return m.destroy();
				countryShape().then(
					(s) => addBorder(m, s, false),
					() => {}
				);
				map = m;
			},
			() => onlanded?.() // no map: the result shows without it
		);
		return () => {
			gone = true;
			run++;
			map?.destroy();
		};
	});

	$effect(() => {
		map?.setType(yandexType(layer));
	});

	let badgeFrame = $state.raw<BadgeFrame>();
	const lat = $derived(pairs[0]?.actual.lat);
	const lon = $derived(pairs[0]?.actual.lon);
	$effect(() => {
		if (!overlay) return;
		const m = map;
		const actual = lat != null && lon != null ? [lat, lon] : undefined;
		function measure() {
			const rect = el.getBoundingClientRect();
			let badge: BadgeFrame['badge'];
			try {
				const projection = m?.options.get('projection');
				if (projection && actual) {
					const global = projection.toGlobalPixels(actual, m.getZoom());
					const page = global && m.converter?.globalToPage(global);
					if (page && page.every(Number.isFinite)) {
						// The flag's disc is at (20, 19) in the image anchored at its (20, 45) tip.
						badge = { x: page[0], y: page[1] - 26 };
					}
				}
			} catch {
				// A map changing projections can briefly have no pixel position.
			}
			badgeFrame = {
				left: rect.left + window.scrollX,
				top: rect.top + window.scrollY,
				width: rect.width,
				height: rect.height,
				badge
			};
		}
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		const moves = ['actiontick', 'boundschange', 'sizechange'];
		m?.events.add(moves, measure);
		return () => {
			ro.disconnect();
			m?.events.remove(moves, measure);
		};
	});

	// What the map frames: the round's points, clear of what lies over the map's edges.
	let framed: LatLon[] = [];
	function frameGuess({ lat, lon }: LatLon) {
		if (!guessBounds) return true;
		const [west, south, east, north] = guessBounds;
		return lon >= west && lon <= east && lat >= south && lat <= north;
	}

	function frame(m: YMap, animate = false) {
		m.container.fitToViewport();
		const box = framed.length ? boxOf(framed) : guessBounds;
		if (!box) return;
		const motion =
			animate && !matchMedia('(prefers-reduced-motion: reduce)').matches ? { duration: 400 } : {};
		// Two players can share a flag with neither guess in the frame.
		if (framed.length === 1 || (guessBounds && box[0] === box[2] && box[1] === box[3]))
			m.setCenter([box[1], box[0]], 15, motion);
		else
			// any zoom, not only whole steps: the flags fill the map, on a phone too. The
			// margins: Yandex's box and the flags' poles above the points, the key and the logo
			// under them; less on a short map (a result on a phone), or the pins pile up
			m.setBounds(bounds(box), {
				...motion,
				// (a duel's end map: more on top, or a round's flag hides under "Xaritada ochish")
				zoomMargin:
					m.container.getSize()[1] < 400 ? [guessBounds ? 96 : 64, 44, 66, 44] : [104, 56, 84, 56],
				preciseZoom: true,
				checkZoomRange: true
			});
	}

	// The panel beside the map settles after the map is drawn (its lines come in with the
	// reveal), and the map's box changes with it: frame the points again, or a pin is left
	// outside the picture.
	$effect(() => {
		const m = map;
		if (!m) return;
		let last = el.clientWidth + 'x' + el.clientHeight;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const ro = new ResizeObserver(() => {
			const now = el.clientWidth + 'x' + el.clientHeight;
			if (now === last) return;
			last = now;
			clearTimeout(timer);
			timer = setTimeout(() => frame(m), 150);
		});
		ro.observe(el);
		return () => {
			ro.disconnect();
			clearTimeout(timer);
		};
	});

	$effect(() => {
		const m = map;
		const list = pairs;
		const ringKm = reveal ? crowd : undefined;
		if (!m) return;
		// the same points again (a room's state comes again on a pause, a ring tick): what is
		// drawn stays, and a reveal under way plays on to its flag
		const key = JSON.stringify([list, reveal, ringKm, guessBounds]);
		if (key === drawnKey) return;
		const animate = smooth && !!drawnKey;
		drawnKey = key;
		const mine = ++run;
		for (const o of drawn) m.geoObjects.remove(o);
		drawn = [];
		const add = (o: any) => {
			if (mine !== run) return;
			m.geoObjects.add(o);
			drawn.push(o);
		};
		const points: LatLon[] = [];
		for (const { actual, guess } of list) {
			points.push(actual);
			if (guess && frameGuess(guess)) points.push(guess);
		}
		if (ringKm != null && list.length && ringFits(list, ringKm)) {
			const [w, s, e, n] = circleBox(list[0].actual, ringKm);
			points.push({ lat: s, lon: w }, { lat: n, lon: e });
		}

		framed = points;
		frame(m, animate);

		if (reveal && list.length) {
			revealPairs(m, list, ringKm, add, () => mine === run);
			return;
		}

		const objects: Promise<any>[] = [];
		const placed = new Set<string>(); // in a room, everyone's pairs share the real place
		for (const p of list) {
			const at = `${p.actual.lat},${p.actual.lon},${p.label ?? ''}`;
			if (!placed.has(at)) {
				placed.add(at);
				objects.push(flagMarker(p.actual, p.label, { at: p.actual, heading: p.heading }));
			}
			if (p.guess)
				objects.push(
					guessLine(p.guess, p.actual, p.trail),
					marker(p.guessColor ?? pinColor(), p.guess, p.guessLabel, p.guessPlayer)
				);
		}
		Promise.all(objects).then((os) => os.forEach(add));
	});

	// the first badge that lands on this device keeps calling with its ring a while: motion, no
	// words over the answer ("Panoramada ko‘rish ↗" under the plate says it; a laptop has a hint)
	function firstTime(): boolean {
		if (load('flag_tip', '')) return false;
		save('flag_tip', '1');
		return true;
	}

	// the map frames the ring unless it is far bigger than the guess: a guess a street away stays
	// readable, the ring runs past the edges, and that says the same
	function ringFits(list: Pair[], km: number): boolean {
		const far = Math.max(0, ...list.map((p) => (p.guess ? kmBetween(p.actual, p.guess) : 0)));
		return !far || km <= far * RING_FIT;
	}

	// the pulse runs out from the badge twice (app.css): the ring stays where the first one
	// ends, its label comes when the last one is gone. Still for reduced motion.
	async function playCrowd(
		m: YMap,
		list: Pair[],
		km: number,
		add: (o: any) => void,
		live: () => boolean
	) {
		const c = list[0].actual;
		const showLabel = async () => {
			const label = await crowdLabel(
				m,
				c,
				km,
				list.flatMap((p) => (p.guess ? [p.guess] : [])),
				t('crowdAverage', { d: fmtDistance(km) })
			);
			if (label && live()) add(label);
		};
		const ring = await crowdRing(c, km);
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
			add(ring);
			await showLabel();
			return;
		}
		const pulse = await crowdPulse(m, c, km);
		const stopPulse = () => {
			m.geoObjects.remove(pulse);
			drawn = drawn.filter((o) => o !== pulse);
		};
		// a pulse is as wide as the ring at this zoom: zoomed, it would be wrong
		const onZoom = (e: any) => e.get('newZoom') !== e.get('oldZoom') && stopPulse();
		add(pulse);
		m.events.add('boundschange', onZoom);
		setTimeout(() => live() && add(ring), PULSE_MS + PULSE_DELAY_MS);
		setTimeout(
			() => {
				m.events.remove('boundschange', onZoom);
				if (!live()) return;
				stopPulse();
				void showLabel();
			},
			2 * PULSE_MS + PULSE_DELAY_MS
		);
	}

	// the guesses first, then every line runs to the real place, then its pin drops
	async function revealPairs(
		m: YMap,
		list: Pair[],
		ringKm: number | undefined,
		add: (o: any) => void,
		live: () => boolean
	) {
		try {
			const guesses = list.filter((p) => p.guess);
			for (const p of guesses)
				add(await marker(p.guessColor ?? pinColor(), p.guess!, p.guessLabel, p.guessPlayer));
			const lines = await Promise.all(guesses.map((p) => guessLine(p.guess!, p.guess!, p.trail)));
			lines.forEach(add);
			await new Promise((r) => setTimeout(r, 250));
			if (!live()) return;
			await Promise.all(
				lines.map((l, i) => growLine(l, guesses[i].guess!, guesses[i].actual, 850))
			);
			if (!live()) return;
			add(
				await dropMarker(
					list[0].actual,
					{ at: list[0].actual, heading: list[0].heading },
					firstTime()
				)
			);
			if (ringKm != null) await playCrowd(m, list, ringKm, add, live);
		} catch {
			/* drawn as far as it got */
		}
		if (live()) onlanded?.();
	}
</script>

<div class="result-map ymap" bind:this={el}></div>
{#if badgeFrame}{@render overlay?.(badgeFrame)}{/if}

<style>
	.result-map {
		isolation: isolate;
		width: 100%;
		height: 100%;
	}
</style>
