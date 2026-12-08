<script lang="ts">
	// Shafaq, the glow of the sky at dawn: a gold dawn rises from the map's foot, slow rays fan
	// out behind the place's face as it lights up, and "5 000" rises into the light and settles
	// with a bloom. Warm and proud. A friend's: a lower dawn, no flare, half the motes.
	import { onMount } from 'svelte';
	import { sfx5kDawn, vibrate } from '#lib/sfx.svelte.js';
	import type { FiveKParts } from '../five-k.svelte.js';
	import Star from './Star.svelte';

	let {
		friend,
		face,
		number,
		line,
		width = $bindable(0),
		height = $bindable(0)
	}: FiveKParts = $props();

	// motes of light drifting up through the dawn: where they start (in % of the map), how far
	// they rise, how big, and when
	const motes = Array.from({ length: 14 }, (_, i) => ({
		x: 4 + ((i * 41) % 92) + Math.random() * 4,
		y: 48 + Math.random() * 46,
		rise: 50 + Math.random() * 90,
		size: 7 + Math.random() * 9,
		delay: 200 + Math.random() * 1000
	}));

	onMount(() => {
		const stopSound = sfx5kDawn(friend);
		// a pulse that gathers as the light rises, and the long one as the 5 000 blooms
		if (friend) return stopSound;
		const vibrated = vibrate([10, 220, 14, 200, 20, 290, 170]);
		return () => {
			stopSound?.();
			if (vibrated) navigator.vibrate?.(0);
		};
	});
</script>

<div class="back" aria-hidden="true">
	<div class="dawn"></div>
	<div class="flare"></div>
	{#each motes as m, i (i)}
		<span
			class="mote"
			style:left={m.x + '%'}
			style:top={m.y + '%'}
			style:--rise={-m.rise + 'px'}
			style:width={m.size + 'px'}
			style:animation-delay={m.delay + 'ms'}><Star /></span
		>
	{/each}
</div>
<div class="stack" bind:offsetWidth={width} bind:offsetHeight={height}>
	<div class="rays" aria-hidden="true"></div>
	<div class="sun" aria-hidden="true"></div>
	<div class="lift">{@render face()}</div>
	<div class="rise">
		<i class="bloom" aria-hidden="true"></i>
		{@render number()}
	</div>
	<div class="name">{@render line()}</div>
</div>

<style>
	/* the dawn: a dome of light from below the map's foot, white-gold at the horizon, then
	   gold, then the red of shafaq, then the map */
	.dawn,
	.flare {
		position: absolute;
		inset: 0;
	}
	.dawn {
		background:
			radial-gradient(
				120% 78% at 50% 112%,
				#fff 0%,
				var(--gold-hi) 16%,
				var(--gold) 34%,
				color-mix(in srgb, var(--gold) 72%, var(--red)) 50%,
				color-mix(in srgb, var(--red) 20%, transparent) 66%,
				transparent 82%
			),
			linear-gradient(to top, color-mix(in srgb, var(--gold) 22%, transparent), transparent 70%);
		opacity: 0.92;
		transform-origin: 50% 100%;
		animation: dawn 800ms var(--out) both;
	}
	/* the peak: the horizon flares white-gold as the 5 000 arrives */
	.flare {
		background: radial-gradient(
			110% 85% at 50% 105%,
			#fff 0%,
			#fff 18%,
			var(--gold-hi) 40%,
			color-mix(in srgb, var(--gold-hi) 45%, transparent) 62%,
			transparent 82%
		);
		animation: flare 900ms ease-out 720ms both;
	}
	.mote {
		position: absolute;
		aspect-ratio: 1;
		filter: drop-shadow(0 0 4px var(--gold-hi));
		animation: mote 1500ms ease-out both;
	}
	.mote :global(.star) {
		--ray: var(--gold-hi);
		--ray-line: transparent;
		--core: #fff;
	}

	/* the rays: sixteen soft beams fanning out and turning slowly behind the face */
	.rays,
	.sun {
		position: absolute;
		z-index: -1;
		left: 50%;
		top: 32%;
		translate: -50% -50%;
		border-radius: 50%;
	}
	.rays {
		width: 560px;
		aspect-ratio: 1;
		background: repeating-conic-gradient(
			from 4deg,
			color-mix(in srgb, var(--gold-hi) 80%, transparent) 0deg 7deg,
			transparent 7deg 22.5deg
		);
		-webkit-mask-image: radial-gradient(closest-side, #000 18%, transparent 100%);
		mask-image: radial-gradient(closest-side, #000 18%, transparent 100%);
		animation:
			fan 1200ms var(--out) 120ms both,
			turn 2800ms linear both;
	}
	.sun {
		width: 260px;
		aspect-ratio: 1;
		background: radial-gradient(
			closest-side,
			#fff 0%,
			var(--gold-hi) 34%,
			color-mix(in srgb, var(--gold) 55%, transparent) 62%,
			transparent
		);
		opacity: 0.85;
		animation: sun 700ms var(--out) 150ms both;
	}
	/* the face rises out of the dusk and lights up */
	.lift {
		--face: clamp(120px, 34vw, 156px);
		animation: lift 650ms var(--out) 100ms both;
	}
	@media (min-width: 761px) {
		.lift {
			--face: 190px;
		}
	}
	.lift :global(.face) {
		filter: drop-shadow(0 0 10px var(--gold-hi)) drop-shadow(0 3px 0 var(--gold-lo));
		animation: light 900ms ease-out 100ms both;
	}
	/* "5 000" rises into the light, settles, and blooms */
	.rise {
		position: relative;
		display: grid;
		place-items: center;
		animation: rise 700ms ease-out 330ms both;
	}
	.rise :global(.number) {
		animation: glow 1400ms ease-out 760ms both;
	}
	.bloom {
		position: absolute;
		z-index: -1;
		width: 150%;
		height: 190%;
		border-radius: 50%;
		background: radial-gradient(
			closest-side,
			#fff,
			var(--gold-hi) 40%,
			color-mix(in srgb, var(--gold-hi) 30%, transparent) 70%,
			transparent
		);
		opacity: 0.45;
		animation: bloom 1100ms ease-out 760ms both;
	}
	.name {
		animation: name 400ms var(--out) 900ms both;
	}

	/* a friend's: the same dawn, lower and quieter */
	:global(.friend) > .back .dawn {
		opacity: 0.6;
		scale: 1 0.7;
	}
	:global(.friend) > .back .flare,
	:global(.friend) > .back .mote:nth-of-type(odd) {
		display: none;
	}
	:global(.friend) > .stack .rays {
		width: 340px;
		opacity: 0.6;
	}
	:global(.friend) > .stack .sun {
		width: 170px;
	}
	:global(.friend) > .stack .bloom {
		opacity: 0.3;
	}

	@keyframes dawn {
		from {
			opacity: 0;
			transform: translateY(28%) scaleY(0.7);
		}
	}
	@keyframes flare {
		0% {
			opacity: 0;
		}
		14% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes mote {
		0% {
			opacity: 0;
			transform: scale(0);
		}
		25% {
			opacity: 1;
			transform: translateY(calc(var(--rise) * 0.25)) scale(1) rotate(20deg);
		}
		100% {
			opacity: 0;
			transform: translateY(var(--rise)) scale(0.4) rotate(70deg);
		}
	}
	@keyframes fan {
		from {
			opacity: 0;
			scale: 0.15;
		}
	}
	@keyframes turn {
		from {
			rotate: -8deg;
		}
		to {
			rotate: 16deg;
		}
	}
	@keyframes sun {
		from {
			opacity: 0;
			scale: 0.2;
		}
	}
	@keyframes lift {
		from {
			opacity: 0;
			transform: translateY(40px) scale(0.7);
		}
	}
	@keyframes light {
		from {
			filter: brightness(1.5) drop-shadow(0 0 2px var(--gold-hi))
				drop-shadow(0 3px 0 var(--gold-lo));
		}
		55% {
			filter: brightness(1.15) drop-shadow(0 0 22px var(--gold-hi))
				drop-shadow(0 3px 0 var(--gold-lo));
		}
	}
	/* it rises into the light, and the light makes it swell for a beat */
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(80px) scale(0.8);
			filter: blur(8px);
		}
		55% {
			opacity: 1;
			transform: translateY(-4px) scale(1);
			filter: blur(0);
		}
		72% {
			transform: scale(1.14);
			filter: blur(0);
		}
		to {
			filter: blur(0);
		}
	}
	@keyframes glow {
		0% {
			text-shadow:
				0 2px 0 var(--gold-lo),
				0 5px 0 var(--stack),
				0 0 0 transparent;
		}
		20% {
			text-shadow:
				0 2px 0 var(--gold-lo),
				0 5px 0 var(--stack),
				0 0 34px var(--gold-hi);
		}
		100% {
			text-shadow:
				0 2px 0 var(--gold-lo),
				0 5px 0 var(--stack),
				0 0 10px color-mix(in srgb, var(--gold-hi) 70%, transparent);
		}
	}
	@keyframes bloom {
		0% {
			opacity: 0;
			scale: 0.4;
		}
		22% {
			opacity: 1;
			scale: 1.05;
		}
	}
	@keyframes name {
		from {
			opacity: 0;
			transform: translateY(10px);
		}
	}

	/* reduced motion: the dawn, the rays and the face lit, still */
	@media (prefers-reduced-motion: reduce) {
		.flare,
		.mote {
			display: none;
		}
	}
</style>
