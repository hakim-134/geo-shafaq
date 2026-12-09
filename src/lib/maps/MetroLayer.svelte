<svelte:options namespace="svg" />

<script lang="ts">
	import { tx } from '#lib/i18n/index.svelte.js';
	import { stationInfo, type MetroMap } from './metro.js';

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
		onpick?: (slug: string) => void;
	} = $props();
	const group = $derived(stationInfo(map, active, neighbours && !browse));
	const stations = $derived(
		map.lines.flatMap((line) => line.stations.map((station, index) => ({ station, line, index })))
	);
	// Draw the picked and asked dots last so nearby interchange dots cannot cover a correction.
	const ordered = $derived(
		active
			? [
					...stations.filter((s) => s.station.slug !== active && s.station.slug !== wrong),
					...stations.filter((s) => s.station.slug === wrong && s.station.slug !== active),
					...stations.filter((s) => s.station.slug === active)
				]
			: stations
	);
	const bySlug = $derived(new Map(stations.map(({ station }) => [station.slug, station])));
	const lit = $derived(neighbours ? (group?.neighbours.map((s) => s.slug) ?? []) : []);
	const quiet = (line: string) =>
		grey || (((!browse && neighbours) || face) && group && group.line.slug !== line);
</script>

<g class="metro" class:face>
	{#each map.lines as line (line.slug)}
		<path d={line.d} style:--colour={line.colour} class:quiet={quiet(line.slug)} />
	{/each}
	{#if !face || known}
		{#each map.meetings as [a, b]}
			{@const from = bySlug.get(a)}
			{@const to = bySlug.get(b)}
			{#if from && to}<line x1={from.x} y1={from.y} x2={to.x} y2={to.y} />{/if}
		{/each}
	{/if}
	{#if scale > 0}
		{#each ordered as { station, line, index } (station.slug)}
			{@const main = station.slug === active}
			{@const gold = known?.includes(station.slug)}
			{#if !face || main || known}
				<g
					transform="translate({station.x} {station.y}) scale({1 / scale})"
					style:--colour={line.colour}
					class:quiet={quiet(line.slug)}
					class:lit={main || lit.includes(station.slug)}
					class:gold
					class:wrong={wrong === station.slug}
					class:correct={main && correct}
				>
					<circle
						class="dot"
						r={face ? (main ? 3 : 2) : main || wrong === station.slug ? 5 : 3.3}
					/>
					{#if main}
						<circle class="halo" class:pulse={pulse || correct} r={face ? 5 : 8} />
					{/if}
					{#if !face}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<circle
							class="hit"
							data-slug={station.slug}
							data-active={main || undefined}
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
								if (e.detail === 0) onpick?.(station.slug);
							}}
							onkeydown={(e) => {
								if (e.key === 'Enter' || e.key === ' ') {
									e.preventDefault();
									onpick?.(station.slug);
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
	.face line,
	.face path {
		stroke-width: 1.5;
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
	.wrong .dot {
		fill: var(--red);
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
