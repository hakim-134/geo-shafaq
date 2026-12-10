<svelte:options namespace="svg" />

<script lang="ts">
	import { tx } from '#lib/i18n/index.svelte.js';
	import {
		drawsStation,
		stationInfo,
		stretchTrack,
		type MetroMap,
		type MetroScene
	} from './metro.js';

	let {
		map,
		scale,
		face = false,
		grey = false,
		active = '',
		neighbours = false,
		pulse = false,
		wrong = '',
		correct = false,
		known,
		browse = false,
		scene,
		onpick
	}: {
		map: MetroMap;
		scale: number;
		face?: boolean;
		grey?: boolean;
		active?: string;
		neighbours?: boolean;
		pulse?: boolean;
		wrong?: string;
		correct?: boolean;
		known?: string[];
		browse?: boolean;
		scene?: MetroScene; // steps 3, 4, 5 and the faces: says it all; the props above rest
		onpick?: (slug: string) => void;
	} = $props();
	const group = $derived(scene ? undefined : stationInfo(map, active, neighbours && !browse));
	const stations = $derived(
		map.lines.flatMap((line) =>
			line.stations.flatMap((station, index) =>
				drawsStation(line.slug, station.slug, scene) ? [{ station, line, index }] : []
			)
		)
	);
	const has = (list: string[] | undefined, slug: string) => !!list?.includes(slug);
	const isMain = (slug: string) => (scene ? has(scene.lit, slug) : slug === active);
	const isWrong = (slug: string) => (scene ? has(scene.wrong, slug) : slug === wrong);
	const isBlink = (slug: string) => (scene ? has(scene.blink, slug) : isMain(slug) && correct);
	const isPicked = (slug: string) => !!scene?.picked && scene.picked === slug;
	// Draw the marked dots last so nearby interchange dots cannot cover a correction.
	const rank = (slug: string) =>
		isMain(slug) || isBlink(slug) || isPicked(slug)
			? 3
			: isWrong(slug)
				? 2
				: has(scene?.found, slug)
					? 1
					: 0;
	const ordered = $derived(
		active || scene
			? [0, 1, 2, 3].flatMap((r) => stations.filter((s) => rank(s.station.slug) === r))
			: stations
	);
	const bySlug = $derived(new Map(stations.map(({ station }) => [station.slug, station])));
	const lit = $derived(neighbours ? (group?.neighbours.map((s) => s.slug) ?? []) : []);
	// a stretch of a line (Tartib): bold in its colour; the rest of its line thin
	const stretch = $derived.by(() => {
		const part = scene?.stretch;
		const line = part && map.lines.find((l) => l.slug === part.line);
		if (!part || !line || part.stations.length < 2) return;
		return {
			line: line.slug,
			colour: line.colour,
			d: stretchTrack(line, part.stations[0], part.stations.at(-1)!)
		};
	});
	const quiet = (line: string) =>
		scene
			? !!scene.lines && !scene.lines.includes(line)
			: grey || (((!browse && neighbours) || face) && group && group.line.slug !== line);
	// off the stretch, on its own line: a small quiet dot
	const aside = (line: string, slug: string) =>
		!!stretch && stretch.line === line && !scene!.stretch!.stations.includes(slug);
</script>

<g class="metro" class:face>
	{#each map.lines as line (line.slug)}
		<path
			d={line.d}
			style:--colour={line.colour}
			class:quiet={quiet(line.slug)}
			class:thin={stretch?.line === line.slug}
		/>
	{/each}
	{#if stretch?.d}<path class="stretch" d={stretch.d} style:--colour={stretch.colour} />{/if}
	{#if !face || known || scene?.bars}
		<!-- a meeting known (both its stations gold): a gold capsule round its two dots -->
		{#each map.meetings as [a, b]}
			{@const from = bySlug.get(a)}
			{@const to = bySlug.get(b)}
			{@const gold = has(known, a) && has(known, b)}
			{#if from && to && (!face || known || has(scene?.bars, a))}{#if gold}<line
						class="known-edge"
						x1={from.x}
						y1={from.y}
						x2={to.x}
						y2={to.y}
					/>{/if}<line
					class:lit={has(scene?.bars, a) || has(scene?.bars, b)}
					class:gold
					x1={from.x}
					y1={from.y}
					x2={to.x}
					y2={to.y}
				/>{/if}
		{/each}
	{/if}
	{#if scale > 0}
		{#each ordered as { station, line, index } (station.slug)}
			{@const slug = station.slug}
			{@const main = isMain(slug)}
			{@const marked =
				main || isWrong(slug) || isBlink(slug) || isPicked(slug) || has(scene?.found, slug)}
			{@const gold = known?.includes(slug)}
			{#if !face || main || known}
				<g
					transform="translate({station.x} {station.y}) scale({1 / scale})"
					style:--colour={line.colour}
					class:quiet={quiet(line.slug) || aside(line.slug, slug)}
					class:aside={aside(line.slug, slug)}
					class:lit={main || lit.includes(slug)}
					class:gold
					class:found={has(scene?.found, slug)}
					class:picked={isPicked(slug)}
					class:wrong={isWrong(slug)}
					class:correct={isBlink(slug)}
				>
					<circle
						class="dot"
						r={face ? (main ? 3 : 2) : marked ? 5 : aside(line.slug, slug) ? 2.4 : 3.3}
					/>
					{#if main || (scene && (isBlink(slug) || isPicked(slug)))}
						<circle
							class="halo"
							class:pulse={(scene ? !!scene.pulse && main : pulse) || isBlink(slug)}
							r={face ? 5 : 8}
						/>
					{/if}
					{#if !face}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<circle
							class="hit"
							data-slug={slug}
							data-active={(scene ? isPicked(slug) || main : main) || undefined}
							r="12"
							role={onpick ? 'button' : undefined}
							tabindex={onpick ? 0 : undefined}
							aria-label={browse
								? tx(station.name)
								: onpick
									? `${tx(line.name)} · ${index + 1}/${line.stations.length}`
									: undefined}
							onclick={(e) => {
								// Pointer taps go through the atlas crowd zoom. AT can send a click alone.
								if (e.detail === 0) onpick?.(slug);
							}}
							onkeydown={(e) => {
								if (e.key === 'Enter' || e.key === ' ') {
									e.preventDefault();
									onpick?.(slug);
								}
							}}
						/>
					{/if}
				</g>
			{/if}
		{/each}
	{/if}
</g>

<style>
	.metro {
		--dot-fill: white;
		--lighten: 0%;
		--neutral: color-mix(in srgb, var(--tile-lit) 52%, var(--ring-deep));
	}
	:global([data-theme='dark']) .metro {
		--dot-fill: var(--ground-bot);
		--lighten: 17%;
	}
	path,
	.dot {
		stroke: color-mix(in srgb, var(--colour), white var(--lighten));
	}
	.quiet,
	.quiet .dot {
		stroke: var(--neutral);
	}
	path,
	line {
		fill: none;
		stroke-width: 4;
		stroke-linecap: round;
		stroke-linejoin: round;
		vector-effect: non-scaling-stroke;
		pointer-events: none;
	}
	line {
		stroke: var(--ring-deep);
		stroke-width: 3;
	}
	/* a meeting's bar, lit after its question: gold on a deep edge */
	line.lit {
		stroke: var(--gold);
		stroke-width: 5;
	}
	/* a known meeting: a gold capsule on a deep edge, its two dots inside */
	line.gold {
		stroke: var(--gold);
		stroke-width: 10;
	}
	line.known-edge {
		stroke: var(--ring-deep);
		stroke-width: 13;
	}
	.face line,
	.face path {
		stroke-width: 1.5;
	}
	.face line.gold {
		stroke-width: 5;
	}
	.face line.known-edge {
		stroke-width: 6.5;
	}
	/* Tartib: the asked stretch bold, the rest of its line a thin trace */
	path.thin {
		stroke-width: 1.5;
		stroke-opacity: 0.55;
	}
	path.stretch {
		stroke-width: 6;
	}
	.face path.thin {
		stroke-width: 1;
	}
	.face path.stretch {
		stroke-width: 3;
	}
	.face .dot {
		stroke-width: 1;
	}
	.dot {
		fill: var(--dot-fill);
		stroke-width: 1.8;
		pointer-events: none;
	}
	.gold .dot,
	.lit .dot {
		fill: var(--gold);
	}
	.lit .dot {
		stroke: var(--ring-deep);
	}
	.found .dot {
		fill: var(--key-hi);
		stroke: var(--ring-deep);
	}
	.picked .dot {
		fill: var(--you);
		stroke: var(--ring-deep);
	}
	.picked .halo {
		stroke: var(--you);
	}
	.wrong .dot {
		fill: var(--red);
		stroke: var(--ring-deep);
	}
	.correct .dot {
		fill: var(--key-hi);
	}
	.correct .halo {
		stroke: var(--key-hi);
	}
	.halo {
		fill: none;
		stroke: var(--gold);
		stroke-width: 2;
		pointer-events: none;
	}
	.hit {
		outline: none;
		fill: transparent;
		stroke: none;
	}
	.hit[role='button'] {
		cursor: pointer;
	}
	.hit:focus-visible {
		stroke: var(--ring-deep);
		outline: none;
	}
	@media (prefers-reduced-motion: no-preference) {
		.correct .dot {
			animation: correction-blink 1.2s ease-in-out infinite alternate;
		}
		@keyframes correction-blink {
			to {
				fill: var(--tile-lit);
			}
		}
		.pulse {
			animation: station-pulse 1.4s ease-in-out infinite alternate;
		}
		@keyframes station-pulse {
			to {
				opacity: 0.35;
				transform: scale(1.25);
			}
		}
	}
</style>
