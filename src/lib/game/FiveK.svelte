<script lang="ts">
	// The 5 000 moment (P1111 2.4): a perfect round is an event, on the map's 🏁 badge and inside
	// the map, never over the card. It starts as the count lands, peaks hard, has its own sound
	// and buzz, lets every tap pass through and is gone within FIVE_K_MS. It plays one of three
	// ways (five-k/), kept until the owner has picked one in /lab/5k; the game plays the default.
	// Someone else's 5 000 in a room (friend) is smaller and calmer: the scorers' faces instead
	// of the place's, and no flash, shake or buzz.
	import Face from '#lib/components/Face.svelte';
	import type { Schemas } from '#lib/api/client.js';
	import { fmtNum } from '#lib/format.js';
	import { tx } from '#lib/i18n/index.svelte.js';
	import PlaceInParent from '#lib/maps/PlaceInParent.svelte';
	import {
		FIVE_K_WAY,
		fitMoment,
		type BadgeFrame,
		type FiveKVariant,
		type fiveKNames
	} from './five-k.svelte.js';
	import Shafaq from './five-k/Shafaq.svelte';
	import Zarba from './five-k/Zarba.svelte';
	import Medal from './five-k/Medal.svelte';

	let {
		place,
		frame,
		friend = false,
		names,
		colorOf,
		variant = FIVE_K_WAY
	}: {
		place: Schemas['PlaceInfo'];
		frame: BadgeFrame;
		friend?: boolean;
		names?: ReturnType<typeof fiveKNames>;
		colorOf?: (id: string) => string;
		variant?: FiveKVariant;
	} = $props();

	const ways = { shafaq: Shafaq, zarba: Zarba, medal: Medal };
	const Way = $derived(ways[variant]);
	let moment = $state<HTMLElement>();
	let width = $state(0);
	let height = $state(0);
	const layout = $derived(fitMoment(frame, width, height));

	/** The map under the moment gives one short shake, px at its strongest (not for reduced motion). */
	function jolt(px: number, delay: number, ms = 320) {
		const map = moment?.parentElement;
		if (!map || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const steps = [0, 1, -0.75, 0.5, -0.3, 0.12, 0];
		return map.animate(
			steps.map((k, i) => ({
				transform: `translate(${k * px}px, ${(i % 2 ? -0.5 : 0.4) * k * px}px)`
			})),
			{ duration: ms, delay, easing: 'ease-out' }
		);
	}
</script>

<div
	class="moment"
	class:friend
	role="status"
	bind:this={moment}
	style:--x={layout.x + 'px'}
	style:--y={layout.y + 'px'}
	style:--scale={layout.scale}
	style:--line-width={Math.max(1, frame.width - 20) + 'px'}
>
	<Way {friend} {jolt} bind:width bind:height>
		{#snippet face()}
			{#if friend}
				<div class="coins">
					{#each names ?? [] as part}
						{#if typeof part !== 'string'}
							<Face player={part} class="coin" ring={colorOf?.(part.id)} aria-hidden="true" />
						{/if}
					{/each}
				</div>
			{:else if place.slug}
				<div class="face"><PlaceInParent place={place.slug} /></div>
			{/if}
		{/snippet}
		{#snippet number()}<b class="number d">{fmtNum(5000)}</b>{/snippet}
		{#snippet line()}
			<div class="line cap">
				{#if names}
					{#each names as part}
						{#if typeof part === 'string'}<span>{part}</span>
						{:else}
							<span class="scorer">
								{#if !friend}<Face
										player={part}
										class="ring"
										ring={colorOf?.(part.id)}
										aria-hidden="true"
									/>{/if}
								{part.name}
							</span>
						{/if}
					{/each}
				{:else}{tx(place.street ?? place.district ?? place.city ?? place.region) || '—'}{/if}
			</div>
		{/snippet}
	</Way>
</div>

<style>
	.moment,
	.moment :global(*) {
		pointer-events: none;
	}
	.moment {
		position: absolute;
		inset: 0;
		z-index: 2;
		overflow: hidden;
		animation: leave 450ms ease-in 2350ms both;
	}
	/* each way's layers: one over the whole map, and the stack on the badge */
	.moment > :global(.back) {
		position: absolute;
		inset: 0;
		overflow: hidden;
	}
	.moment > :global(.stack) {
		position: absolute;
		left: var(--x);
		top: var(--y);
		width: max-content;
		display: grid;
		justify-items: center;
		gap: 8px;
		transform: translate(-50%, -50%) scale(var(--scale));
		isolation: isolate;
	}
	.face {
		width: var(--face, clamp(100px, 20vw, 130px));
		aspect-ratio: 1;
	}
	.coins {
		display: flex;
		gap: var(--coin-gap, 8px);
	}
	.coins :global(.coin) {
		width: var(--coin, 72px);
		height: var(--coin, 72px);
		font-size: calc(var(--coin, 72px) * 0.64);
		background: linear-gradient(var(--gold-hi), var(--gold));
		border: 4px solid var(--gold);
		box-shadow: 0 0 0 2px var(--ring);
	}
	.number {
		font-size: var(--num, min(22vw, 128px));
		line-height: 1;
		color: var(--gold);
		text-shadow:
			0 2px 0 var(--gold-lo),
			0 5px 0 var(--stack),
			0 8px 14px var(--stack-2);
	}
	.friend .number {
		font-size: var(--num, clamp(30px, 9vw, 50px));
	}
	.line {
		display: flex;
		align-items: center;
		gap: 0.25em;
		max-width: var(--line-width);
		min-width: 0;
		padding: 4px 12px;
		border-radius: 999px;
		font-weight: 800;
		text-align: center;
		justify-content: center;
		overflow-wrap: normal;
	}
	.scorer {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-shadow: 0 1px 1px var(--cap-lip);
	}
	.scorer :global(.avatar) {
		width: 1.5em;
		height: 1.5em;
		border: 2px solid var(--ring);
		vertical-align: middle;
	}
	@keyframes leave {
		to {
			opacity: 0;
		}
	}
	/* reduced motion: no motion at all, a still glowing frame of the same idea that fades in and
	   out (app.css cuts every animation short, hence the !important); each way hides what only
	   makes sense moving */
	@media (prefers-reduced-motion: reduce) {
		.moment {
			animation: quiet 2.8s ease both;
			animation-duration: 2.8s !important;
		}
		.moment :global(*) {
			animation: none !important;
		}
	}
	@keyframes quiet {
		0%,
		100% {
			opacity: 0;
		}
		14%,
		82% {
			opacity: 1;
		}
	}
</style>
