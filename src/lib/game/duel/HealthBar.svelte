<script lang="ts" module>
	import type { RoomPlayer } from '#lib/api/client.js';

	/** One side of a duel as a bar shows it. */
	export interface BarSide {
		player?: RoomPlayer;
		health: number;
		multiplier: number;
		ring: string; // the player's room colour: their pin on the map
		you: boolean;
	}
</script>

<script lang="ts">
	// One player's health in a duel, the way fighting games and GeoGuessr's duels show it: a
	// slanted bar on a dark capsule, the face at its outer end, the name over it and the health
	// in the game's heavy digits on the bar. Healthy it is green, under 3 000 gold, under 1 000
	// red. A hit slides the bar down with a pale trail that drains after it (on this phone's own
	// bar, `hurt`, the trail flashes red first), the number counts down and springs, the bar
	// shakes once. The multiplier, above ×1, is a gold badge on the face's top outer corner, so
	// the name stays whole. Yours sits on the left; the other's is its mirror on the right.
	import { untrack } from 'svelte';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import Face from '#lib/components/Face.svelte';
	import { fmtNum } from '#lib/format.js';
	import { barShare, barTone, fmtMultiplier, showMultiplier } from './duel.js';

	let {
		side,
		start,
		at = 'left',
		hurt = false
	}: { side: BarSide; start: number; at?: 'left' | 'right'; hurt?: boolean } = $props();

	const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
	const shown = new Tween(
		untrack(() => side.health),
		{
			duration: still ? 0 : 450,
			easing: cubicOut
		}
	);
	const tone = $derived(barTone(side.health));

	let root = $state<HTMLElement>();
	let num = $state<HTMLElement>();
	let before = untrack(() => side.health);
	$effect(() => {
		const h = side.health;
		untrack(() => {
			shown.target = h;
			if (h < before && !still) {
				root?.animate(
					[
						{ transform: 'translateX(0)' },
						{ transform: 'translateX(-6px)' },
						{ transform: 'translateX(5px)' },
						{ transform: 'translateX(-3px)' },
						{ transform: 'translateX(0)' }
					],
					{ duration: 380, easing: 'ease-out' }
				);
				num?.animate(
					[
						{ transform: 'skewX(-8deg) scale(1)' },
						{ transform: 'skewX(-8deg) scale(1.35)' },
						{ transform: 'skewX(-8deg) scale(0.92)' },
						{ transform: 'skewX(-8deg) scale(1)' }
					],
					{ duration: 520, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
				);
			}
			before = h;
		});
	});
</script>

<div
	class="bar {at} {tone}"
	class:gone={side.player?.left}
	class:hurt
	bind:this={root}
	style:--share={barShare(side.health, start)}
>
	<Face player={side.player} fallback="?" class="ring" ring={side.ring}
		><em class="pc"></em>{#if showMultiplier(side.multiplier)}{#key side.multiplier}<span
					class="mult d">{fmtMultiplier(side.multiplier)}</span
				>{/key}{/if}</Face
	>
	<div class="body">
		<span class="name" class:you={side.you}>{side.player?.name ?? ''}</span>
		<div class="meter">
			<span class="track"><i class="ghost"></i><i class="fill"></i></span>
			<b class="num d" bind:this={num}>{fmtNum(shown.current)}</b>
		</div>
	</div>
</div>

<style>
	/* the capsule: a dark parallelogram behind the face's far half and the bar */
	.bar {
		--slant: -14deg;
		position: relative;
		display: flex;
		align-items: center;
		min-width: 0;
		height: 54px;
		color: var(--cap-ink);
		pointer-events: none;
	}
	.bar.right {
		--slant: 14deg;
		flex-direction: row-reverse;
	}
	.bar::before {
		content: '';
		position: absolute;
		inset: 5px 4px 5px 22px;
		border-radius: 12px;
		transform: skewX(var(--slant));
		background: var(--cap-bg);
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.16),
			inset 0 0 0 1px var(--cap-line),
			0 3px 0 var(--cap-lip),
			0 10px 20px rgba(0, 0, 0, 0.25);
	}
	.right::before {
		inset: 5px 22px 5px 4px;
	}
	.gone {
		opacity: 0.55;
	}
	/* the face: a milk disc with a lip, at the bar's outer end */
	.bar :global(.avatar) {
		z-index: 1;
		width: 46px;
		height: 46px;
		font-size: 25px;
		background: var(--tile-a);
		box-shadow:
			0 3px 0 color-mix(in srgb, var(--tile-b) 70%, var(--stack)),
			0 6px 12px rgba(0, 0, 0, 0.3);
	}
	.body {
		position: relative;
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: 0 12px 0 7px;
	}
	.right .body {
		align-items: flex-end;
		padding: 0 7px 0 12px;
	}
	.name {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 12px;
		font-weight: 700;
		line-height: 1.1;
		color: var(--cap-ink-2);
	}
	.name.you {
		color: var(--gold-text);
	}
	/* the bar: a slanted track, the health filling it from the face's end */
	.meter {
		position: relative;
		width: 100%;
		height: 22px;
	}
	.track {
		position: absolute;
		inset: 0;
		overflow: hidden;
		border-radius: 5px;
		transform: skewX(var(--slant));
		background: rgba(0, 0, 0, 0.42);
		box-shadow: inset 0 0 0 1.5px var(--cap-line);
	}
	.fill,
	.ghost {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 0;
		width: calc(var(--share) * 100%);
	}
	.right .fill,
	.right .ghost {
		left: auto;
		right: 0;
	}
	.fill {
		background: linear-gradient(180deg, var(--key-hi), var(--key) 60%, var(--key-lo));
		box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, 0.4);
		transition:
			width 0.45s var(--out),
			background 0.3s;
	}
	.warn .fill {
		background: linear-gradient(180deg, var(--gold-hi), var(--gold) 60%, var(--gold-lo));
	}
	.danger .fill {
		background: linear-gradient(180deg, #f2384a, var(--red) 60%, #b5101f);
		animation: danger-glow 1s ease-in-out infinite;
	}
	@keyframes danger-glow {
		50% {
			filter: brightness(1.3);
		}
	}
	/* what a hit took: a pale trail that waits a beat, then drains */
	.ghost {
		background: rgba(255, 240, 225, 0.85);
		transition: width 0.6s ease-in 0.5s;
	}
	/* the hit on this phone's own player: the lost piece flashes red while it waits to drain */
	.hurt .ghost {
		animation: hurt 0.5s steps(1) both;
	}
	@keyframes hurt {
		0%,
		40% {
			background: #ff2a3a;
		}
		20%,
		60% {
			background: #fff;
		}
		80%,
		100% {
			background: #ff2a3a;
		}
	}
	/* the health, white with a dark edge so it reads on green, gold, red and the empty track */
	.num {
		position: absolute;
		top: 50%;
		left: 9px;
		margin-top: -11px;
		font-size: 18px;
		line-height: 22px;
		color: #fff;
		text-shadow:
			0 1.5px 0 rgba(0, 0, 0, 0.55),
			0 0 4px rgba(0, 0, 0, 0.55);
		white-space: nowrap;
	}
	.right .num {
		left: auto;
		right: 9px;
	}
	/* the multiplier: a gold badge on the face's top outer corner, where a crown would sit */
	.mult {
		position: absolute;
		z-index: 2;
		top: -9px;
		left: -9px;
		padding: 2px 6px;
		border-radius: 9px;
		background: linear-gradient(180deg, var(--gold-hi), var(--gold));
		box-shadow:
			0 2px 0 var(--gold-lo),
			0 0 0 2px var(--ring-deep);
		color: var(--gold-ink);
		font-size: 12.5px;
		line-height: 1.1;
		white-space: nowrap;
		animation: mult-in 0.5s var(--spring) both;
	}
	.right .mult {
		left: auto;
		right: -9px;
	}
	@keyframes mult-in {
		from {
			transform: var(--lean) scale(0.3);
			opacity: 0;
		}
		to {
			transform: var(--lean) scale(1);
		}
	}
	@media (min-width: 761px) {
		.bar {
			height: 60px;
		}
		.bar :global(.avatar) {
			width: 52px;
			height: 52px;
			font-size: 29px;
		}
		.name {
			font-size: 13.5px;
		}
		.meter {
			height: 26px;
		}
		.num {
			margin-top: -13px;
			font-size: 21px;
			line-height: 26px;
		}
	}
</style>
