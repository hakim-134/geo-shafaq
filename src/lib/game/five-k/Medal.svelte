<script lang="ts">
	// Medal: a big gold medal, the brand's eight-point star with the place's face in its heart,
	// drops in spinning once, lands with a thump (the map gives a tiny shake), "5 000" is
	// stamped across it, and a ring of light pulses out twice. Crisp and ceremonial. A friend's:
	// a smaller medal with the scorers' faces in its heart, no shake, one pulse.
	import { onMount } from 'svelte';
	import { sfx5kMedal, vibrate } from '#lib/sfx.svelte.js';
	import type { FiveKParts } from '../five-k.svelte.js';
	import Star from './Star.svelte';

	let {
		friend,
		face,
		number,
		line,
		jolt,
		width = $bindable(0),
		height = $bindable(0)
	}: FiveKParts = $props();

	const LAND = 420; // ms: when the medal lands
	const STAMP = 640; // ms: when "5 000" is stamped on it

	onMount(() => {
		const stopSound = sfx5kMedal(friend);
		if (friend) return stopSound;
		const shake = jolt(3, LAND, 220);
		const vibrated = vibrate([1, LAND - 1, 70, STAMP - LAND - 70, 50]);
		return () => {
			stopSound?.();
			shake?.cancel();
			if (vibrated) navigator.vibrate?.(0);
		};
	});
</script>

<div class="back" aria-hidden="true">
	<div class="glow"></div>
	{#if !friend}<div class="flash"></div>{/if}
</div>
<div class="stack" bind:offsetWidth={width} bind:offsetHeight={height}>
	<div class="award">
		<i class="shadow" aria-hidden="true"></i>
		<i class="pulse" aria-hidden="true"></i>
		<i class="pulse second" aria-hidden="true"></i>
		{#if !friend}
			{#each Array(8) as _, i (i)}
				<span class="spark" aria-hidden="true" style:--angle={i * 45 + 22.5 + 'deg'}><Star /></span>
			{/each}
		{/if}
		<div class="drop">
			<div class="medal">
				<Star />
				<div class="heart">{@render face()}</div>
				<i class="shine" aria-hidden="true"></i>
			</div>
		</div>
	</div>
	<div class="stamp">
		<i class="dust" aria-hidden="true"></i>
		<div class="band">{@render number()}</div>
	</div>
	<div class="name">{@render line()}</div>
</div>

<style>
	/* a warm light on the map round the medal, from the moment it lands */
	.glow {
		position: absolute;
		inset: 0;
		background: radial-gradient(
			circle at var(--x) var(--y),
			color-mix(in srgb, var(--gold-hi) 80%, transparent) 0,
			color-mix(in srgb, var(--gold) 45%, transparent) 150px,
			transparent 330px
		);
		opacity: 0.7;
		animation: glow 900ms ease-out 100ms both;
	}
	.flash {
		position: absolute;
		inset: 0;
		background: #fff;
		animation: flash 420ms ease-out 310ms both;
	}
	@keyframes flash {
		0%,
		100% {
			opacity: 0;
		}
		26% {
			opacity: 0.9;
		}
	}
	.spark {
		width: 18px;
		height: 18px;
		animation: spark 830ms ease-out 420ms both;
	}
	@keyframes spark {
		from {
			opacity: 0;
			transform: rotate(var(--angle)) translateY(calc(var(--medal) * -0.38)) scale(0.5);
		}
		16% {
			opacity: 1;
		}
		to {
			opacity: 0;
			transform: rotate(var(--angle)) translateY(calc(var(--medal) * -0.92));
		}
	}
	.stack {
		--medal: 196px;
	}

	.award {
		position: relative;
		display: grid;
		place-items: center;
		width: var(--medal);
		aspect-ratio: 1;
	}
	.award > * {
		grid-area: 1 / 1;
	}
	.drop {
		width: 100%;
		height: 100%;
		perspective: 700px;
		animation: drop 420ms cubic-bezier(0.5, 0, 0.95, 0.6) both;
	}
	.medal {
		position: relative;
		width: 100%;
		height: 100%;
		display: grid;
		place-items: center;
		filter: drop-shadow(0 4px 0 var(--gold-lo)) drop-shadow(0 10px 14px var(--stack-2));
		animation:
			spin 520ms cubic-bezier(0.3, 0.1, 0.4, 1) both,
			thump 360ms ease-out 420ms both;
	}
	.medal > :global(*) {
		grid-area: 1 / 1;
	}
	.medal :global(.star) {
		--ray: var(--gold);
		--ray-line: var(--gold-lo);
		--core: var(--gold-hi);
	}
	/* the heart: a deep teal disc in a gold ring, the place's face in it */
	.heart {
		--face: calc(var(--medal) * 0.5);
		--coin: calc(var(--medal) * 0.4);
		--coin-gap: 0px;
		width: 58%;
		aspect-ratio: 1;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: radial-gradient(circle at 50% 35%, var(--plaque-a), var(--plaque-b));
		box-shadow:
			0 0 0 3px var(--gold-lo),
			0 0 0 5px var(--gold-hi),
			inset 0 3px 8px rgba(0, 0, 0, 0.35);
	}
	.heart :global(.coin + .coin) {
		margin-left: calc(var(--coin) * -0.3);
	}
	/* a gleam crossing the medal once it has settled */
	.shine {
		width: 100%;
		height: 100%;
		clip-path: polygon(
			50% 3%,
			62% 21%,
			83% 17%,
			79% 38%,
			97% 50%,
			79% 62%,
			83% 83%,
			62% 79%,
			50% 97%,
			38% 79%,
			17% 83%,
			21% 62%,
			3% 50%,
			21% 38%,
			17% 17%,
			38% 21%
		);
		background: linear-gradient(
			115deg,
			transparent 35%,
			rgba(255, 255, 255, 0.85) 48%,
			rgba(255, 255, 255, 0.85) 52%,
			transparent 65%
		);
		background-size: 300% 100%;
		background-position: 100% 0;
		animation: shine 650ms ease-in-out 1250ms both;
	}
	/* its shadow on the map grows as it falls */
	.shadow {
		width: 80%;
		height: 18%;
		align-self: end;
		margin-bottom: -6%;
		border-radius: 50%;
		background: radial-gradient(closest-side, var(--stack-2), transparent);
		animation: shadow 420ms ease-in both;
	}
	/* the ring of light, twice */
	.pulse {
		width: 100%;
		aspect-ratio: 1;
		border-radius: 50%;
		border: 6px solid var(--gold-hi);
		box-shadow:
			0 0 16px var(--gold),
			inset 0 0 16px var(--gold);
		opacity: 0;
		animation: pulse 760ms var(--out) 680ms both;
	}
	.pulse.second {
		animation-delay: 1040ms;
	}
	/* "5 000" stamped across the medal's foot on a deep teal band */
	.stamp {
		position: relative;
		z-index: 1;
		display: grid;
		place-items: center;
		margin-top: calc(var(--medal) * -0.3);
	}
	.stamp > * {
		grid-area: 1 / 1;
	}
	.band {
		--num: min(17vw, 84px);
		padding: 2px 22px 6px;
		border-radius: 18px;
		background: linear-gradient(180deg, var(--plaque-a), var(--plaque-b));
		box-shadow:
			inset 0 0 0 2px var(--gold),
			inset 0 0 0 4px var(--plaque-b),
			0 4px 0 var(--plaque-lip),
			0 10px 18px var(--stack-2);
		animation: stamp 380ms linear 540ms both;
	}
	@media (min-width: 761px) {
		.stack {
			--medal: 236px;
		}
		.band {
			--num: 104px;
		}
	}
	.band :global(.number) {
		color: var(--gold-text);
		text-shadow:
			0 2px 0 var(--gold-lo),
			0 4px 0 var(--plaque-lip);
	}
	.dust {
		width: 150%;
		height: 220%;
		border-radius: 50%;
		background: radial-gradient(closest-side, #fff, var(--gold-hi) 40%, transparent);
		opacity: 0;
		animation: dust 520ms ease-out 640ms both;
	}
	.name {
		animation: name 380ms var(--out) 800ms both;
	}

	/* a friend's: a smaller medal, their faces in its heart, no glow on the map, one pulse */
	:global(.friend) > .back,
	:global(.friend) > .stack .pulse.second {
		display: none;
	}
	:global(.friend) > .stack {
		--medal: 136px;
	}
	:global(.friend) > .stack .band {
		--num: clamp(30px, 9vw, 46px);
		padding: 0 14px 4px;
		border-radius: 14px;
	}

	@keyframes glow {
		from {
			opacity: 0;
		}
		40% {
			opacity: 1;
		}
	}
	@keyframes drop {
		from {
			opacity: 0;
			transform: translateY(-200px) scale(0.85);
		}
		12% {
			opacity: 1;
		}
	}
	@keyframes spin {
		from {
			transform: rotateY(-360deg);
		}
	}
	@keyframes thump {
		0% {
			scale: 1;
		}
		22% {
			scale: 1.1 0.86;
		}
		55% {
			scale: 0.97 1.04;
		}
		100% {
			scale: 1;
		}
	}
	@keyframes shadow {
		from {
			opacity: 0;
			transform: scale(0.3);
		}
	}
	@keyframes pulse {
		0% {
			opacity: 0;
			transform: scale(0.85);
		}
		4% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: scale(2.3);
		}
	}
	@keyframes shine {
		from {
			background-position: 100% 0;
		}
		to {
			background-position: 0 0;
		}
	}
	/* the stamp comes down from above the screen, hits, and settles */
	@keyframes stamp {
		0% {
			opacity: 0;
			transform: scale(2.2) rotate(-7deg);
			animation-timing-function: cubic-bezier(0.55, 0, 1, 0.45);
		}
		26% {
			opacity: 1;
			transform: scale(0.92) rotate(-1deg);
			animation-timing-function: ease-out;
		}
		55% {
			transform: scale(1.04);
			animation-timing-function: ease-in-out;
		}
		100% {
			transform: none;
		}
	}
	@keyframes dust {
		0% {
			opacity: 0;
			transform: scale(0.5);
		}
		20% {
			opacity: 0.9;
		}
		100% {
			opacity: 0;
			transform: scale(1.3);
		}
	}
	@keyframes name {
		from {
			opacity: 0;
			transform: translateY(10px);
		}
	}

	/* reduced motion: the medal, its band and the warm light, still */
	@media (prefers-reduced-motion: reduce) {
		.glow {
			animation: none;
		}
		.flash,
		.spark,
		.pulse,
		.shine,
		.dust {
			display: none;
		}
	}
</style>
