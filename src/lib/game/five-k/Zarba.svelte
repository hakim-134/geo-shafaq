<script lang="ts">
	// Zarba, the hit: the stadium version. A white flash, the map gives one short shake, "5 000"
	// slams in huge and bounces, and gold eight-point stars burst out and fall. Loud and fast.
	// A friend's: no flash, no shake, a smaller slam and a few stars.
	import { onMount } from 'svelte';
	import { sfx5kHit, vibrate } from '#lib/sfx.svelte.js';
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

	const HIT = 110; // ms: when "5 000" lands, and everything answers it

	// the stars: out in every direction from the number, then falling, some near and some far
	const COUNT = 14;
	const stars = Array.from({ length: COUNT }, (_, i) => {
		const angle = ((i + Math.random() * 0.8) / COUNT) * 2 * Math.PI;
		const reach = 120 + Math.random() * 110;
		return {
			x: reach * Math.cos(angle),
			y: reach * Math.sin(angle) * 0.8 - 30,
			drop: 90 + Math.random() * 120,
			spin: (Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 300),
			size: 20 + Math.random() * 26,
			depth: i % 5 === 2,
			delay: HIT + Math.random() * 90
		};
	});

	onMount(() => {
		const stopSound = sfx5kHit(friend);
		if (friend) return stopSound;
		const shake = jolt(8, HIT, 360);
		const vibrated = vibrate([1, HIT - 1, 140, 70, 60]);
		return () => {
			stopSound?.();
			shake?.cancel();
			if (vibrated) navigator.vibrate?.(0);
		};
	});
</script>

<div class="back" aria-hidden="true">
	<div class="lines"></div>
	<div class="flash"></div>
</div>
<div class="stack" bind:offsetWidth={width} bind:offsetHeight={height}>
	<div class="pop">{@render face()}</div>
	<div class="hit">
		<i class="halo" aria-hidden="true"></i>
		<i class="burst" aria-hidden="true"></i>
		<i class="wave" aria-hidden="true"></i>
		<i class="wave late" aria-hidden="true"></i>
		{#each stars as s, i (i)}
			<span
				class="fly"
				class:depth={s.depth}
				aria-hidden="true"
				style:--dx={s.x + 'px'}
				style:--dy={s.y + 'px'}
				style:animation-delay={s.delay + 'ms'}
			>
				<span
					class="fall"
					style:--drop={s.drop + 'px'}
					style:--spin={s.spin + 'deg'}
					style:width={s.size + 'px'}
					style:animation-delay={s.delay + 'ms'}><Star /></span
				>
			</span>
		{/each}
		<div class="slam">{@render number()}</div>
	</div>
	<div class="name">{@render line()}</div>
</div>

<style>
	/* the flash: white over the whole map, at its brightest as the number lands */
	.flash,
	.lines {
		position: absolute;
		inset: 0;
	}
	.flash {
		background: #fff;
		animation: flash 420ms ease-out both;
	}
	/* the lines of a hit: gold rays rushing in from the map's edges to the number */
	.lines {
		background: repeating-conic-gradient(
			from 0deg at var(--x) var(--y),
			color-mix(in srgb, var(--gold) 85%, transparent) 0deg 1.6deg,
			transparent 1.6deg 10deg
		);
		-webkit-mask-image: radial-gradient(circle at var(--x) var(--y), transparent 120px, #000 340px);
		mask-image: radial-gradient(circle at var(--x) var(--y), transparent 120px, #000 340px);
		opacity: 0;
		transform-origin: var(--x) var(--y);
		animation: lines 520ms ease-out 80ms both;
	}

	.hit {
		--num: min(26vw, 150px);
		position: relative;
	}
	/* what answers the hit lies round the number's middle, out of the stack's flow */
	.hit > :not(.slam) {
		position: absolute;
		left: 50%;
		top: 50%;
		translate: -50% -50%;
	}
	.slam {
		animation: slam 760ms linear both;
	}
	.pop {
		animation: pop 520ms var(--spring) 200ms both;
	}
	.name {
		animation: name 380ms var(--out) 380ms both;
	}
	/* the light the number stays in after the hit */
	.halo {
		z-index: -1;
		width: 130%;
		height: 170%;
		border-radius: 50%;
		background: radial-gradient(
			closest-side,
			#fff,
			color-mix(in srgb, var(--gold-hi) 85%, var(--gold)) 45%,
			color-mix(in srgb, var(--gold) 35%, transparent) 75%,
			transparent
		);
		animation: halo 300ms ease-out 110ms both;
	}
	/* the hit itself: a gold sun bursting behind the number, and two rings running out */
	.burst {
		z-index: -1;
		width: 360px;
		aspect-ratio: 1;
		border-radius: 50%;
		background: radial-gradient(
			closest-side,
			#fff,
			var(--gold-hi) 30%,
			color-mix(in srgb, var(--gold) 60%, transparent) 60%,
			transparent
		);
		opacity: 0;
		animation: burst 700ms ease-out 110ms both;
	}
	.wave {
		z-index: -1;
		width: 200px;
		aspect-ratio: 1;
		border-radius: 50%;
		border: 7px solid var(--gold-hi);
		box-shadow:
			0 0 18px var(--gold),
			inset 0 0 18px var(--gold);
		opacity: 0;
		animation: wave 620ms var(--out) 110ms both;
	}
	.wave.late {
		border-width: 4px;
		animation-delay: 230ms;
	}
	/* a star flies out from the hit (.fly), and falls and turns as it goes (.fall) */
	.fly {
		z-index: 1;
		animation: fly 800ms cubic-bezier(0.05, 0.7, 0.3, 1) both;
	}
	.fall {
		display: block;
		aspect-ratio: 1;
		filter: drop-shadow(0 2px 0 var(--gold-lo));
		animation: fall 1400ms cubic-bezier(0.45, 0, 0.9, 0.6) both;
	}
	.fly.depth {
		z-index: -1;
		filter: blur(1.5px);
		scale: 0.7;
	}

	/* a friend's: no flash, no lines, one ring, a few stars not flying so far */
	:global(.friend) > .back,
	:global(.friend) > .stack .wave.late,
	:global(.friend) > .stack .fly:nth-of-type(n + 9) {
		display: none;
	}
	:global(.friend) > .stack .fly {
		--reach: 0.6;
	}
	:global(.friend) > .stack .slam {
		animation-name: slam-soft;
	}
	:global(.friend) > .stack .hit {
		--num: clamp(30px, 9vw, 50px);
	}
	:global(.friend) > .stack .burst {
		width: 200px;
	}
	:global(.friend) > .stack .wave {
		width: 120px;
	}

	@keyframes flash {
		0% {
			opacity: 0;
		}
		26% {
			opacity: 0.9;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes lines {
		0% {
			opacity: 0;
			transform: scale(1.4);
		}
		25% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: none;
		}
	}
	/* "5 000" falls in from huge, hits at 110 ms, and bounces twice */
	@keyframes slam {
		0% {
			opacity: 0;
			transform: scale(3.6);
			animation-timing-function: cubic-bezier(0.55, 0, 1, 0.45);
		}
		6% {
			opacity: 0.7;
		}
		14.5% {
			opacity: 1;
			transform: scale(0.84);
			animation-timing-function: cubic-bezier(0, 0, 0.3, 1);
		}
		32% {
			transform: scale(1.14);
			animation-timing-function: ease-in-out;
		}
		50% {
			transform: scale(0.95);
			animation-timing-function: ease-in-out;
		}
		68% {
			transform: scale(1.03);
			animation-timing-function: ease-in-out;
		}
		100% {
			transform: none;
		}
	}
	@keyframes slam-soft {
		0% {
			opacity: 0;
			transform: scale(1.8);
			animation-timing-function: cubic-bezier(0.55, 0, 1, 0.45);
		}
		14.5% {
			opacity: 1;
			transform: scale(0.92);
			animation-timing-function: ease-out;
		}
		40% {
			transform: scale(1.05);
		}
		100% {
			transform: none;
		}
	}
	@keyframes pop {
		from {
			opacity: 0;
			transform: translateY(30px) scale(0.3);
		}
	}
	@keyframes name {
		from {
			opacity: 0;
			transform: translateY(12px);
		}
	}
	@keyframes halo {
		from {
			opacity: 0;
			scale: 0.4;
		}
	}
	@keyframes burst {
		0% {
			opacity: 0;
			transform: scale(0.2);
		}
		15% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: scale(1.9);
		}
	}
	@keyframes wave {
		0% {
			opacity: 0;
			transform: scale(0.3);
		}
		5% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: scale(3.2);
		}
	}
	@keyframes fly {
		from {
			transform: scale(0.2);
		}
		to {
			transform: translate(calc(var(--dx) * var(--reach, 1)), calc(var(--dy) * var(--reach, 1)));
		}
	}
	@keyframes fall {
		0% {
			opacity: 0;
		}
		6%,
		60% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: translateY(var(--drop)) rotate(var(--spin));
		}
	}

	/* reduced motion: the number in its gold light, still */
	@media (prefers-reduced-motion: reduce) {
		.back,
		.wave,
		.fly {
			display: none;
		}
		.burst {
			opacity: 0.55;
		}
	}
</style>
