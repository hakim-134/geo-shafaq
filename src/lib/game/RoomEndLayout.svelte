<script lang="ts">
	import type { Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	let {
		body,
		side,
		actions,
		race = false,
		duel = false
	}: {
		body: Snippet<[map?: Snippet]>;
		side: Snippet;
		actions: Snippet;
		race?: boolean;
		duel?: boolean;
	} = $props();
	const phone = new MediaQuery('(max-width: 760px)');
	const inlineMap = $derived(duel && phone.current);
</script>

{#snippet map()}
	<div class="end-map">{@render side()}</div>
{/snippet}

<div class="end" class:race class:duel>
	<div class="end-body">{@render body(inlineMap ? map : undefined)}</div>
	{#if race}
		<div class="end-review">{@render side()}</div>
	{:else if !inlineMap}
		{@render map()}
	{/if}
	{@render actions()}
</div>

<style>
	.end {
		position: fixed;
		inset: 0;
		z-index: 2000;
		background:
			radial-gradient(120% 60% at 50% 18%, var(--ground-glow), transparent 60%),
			linear-gradient(180deg, var(--ground-top), var(--ground-bot));
		color: var(--on-ground);
		display: grid;
		grid-template-columns: minmax(0, 540px) minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr) auto;
		grid-template-areas: 'body map' 'actions map';
		column-gap: 28px;
		padding: 0 24px 0 32px;
	}
	/* a long game's streets scroll under the keys: the column's foot fades, so a row cut in
	   half reads as "more below" */
	.end-body {
		grid-area: body;
		min-height: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 22px;
		padding: 26px 6px 22px;
		-webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 22px), transparent);
		mask-image: linear-gradient(to bottom, #000 calc(100% - 22px), transparent);
	}
	.end-map {
		grid-area: map;
		position: relative;
		min-height: 0;
		margin: 24px 0;
		border-radius: var(--r);
		overflow: hidden;
		background: var(--tile-b);
		box-shadow:
			0 4px 0 var(--stack),
			0 18px 36px var(--shade);
	}
	.end-map > :global(div:first-child) {
		position: absolute;
		inset: 0;
	}
	/* a race's questions, where the streets' map is: they rise once the podium has */
	.end-review {
		grid-area: map;
		min-height: 0;
		animation: review-in 0.45s var(--out) 2.3s both;
	}
	@keyframes review-in {
		from {
			opacity: 0;
			transform: translateY(18px);
		}
	}
	/* a laptop: the podium in the middle of the left column, its keys under it; the questions
	   beside it, a column of their own that scrolls */
	@media (min-width: 761px) {
		.end.race {
			grid-template-columns: minmax(0, 440px) minmax(0, 560px);
			justify-content: center;
			column-gap: 40px;
			padding-inline: 24px;
		}
		.end.race .end-body > :global(.podium-wrap) {
			margin-block: auto;
		}
		.end-review {
			overflow-y: auto;
			padding: 26px 6px 24px;
			-webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 22px), transparent);
			mask-image: linear-gradient(to bottom, #000 calc(100% - 22px), transparent);
		}
	}
	@media (max-width: 760px) {
		/* the end: one page that scrolls, the keys held at the bottom */
		.end {
			display: flex;
			flex-direction: column;
			overflow-y: auto;
			padding: 0;
		}
		/* at rest the first screen is the podium and the list: however short the list, the
		   map begins under the keys' ground (their block is about 165 px tall), so no edge of it
		   floats over the keys; it shows when scrolled to */
		.end-body {
			flex: none;
			min-height: calc(100vh - 160px);
			min-height: calc(100dvh - 160px);
			overflow: visible;
			padding: 26px 16px 8px;
			gap: 24px;
			-webkit-mask-image: none;
			mask-image: none;
		}
		/* a race's end: the questions follow the podium, the page scrolls as the streets' does */
		.end.race .end-body,
		.end.duel .end-body {
			min-height: 0;
		}
		.end-review {
			flex: none;
			padding: 6px 16px 8px;
		}
		.end-map {
			flex: none;
			height: 52vh;
			height: 52dvh;
			margin: 18px 16px 4px;
		}
		.end.duel .end-map {
			position: sticky;
			top: 8px;
			z-index: 1;
			height: min(300px, 40dvh);
			margin: 0;
		}
	}
</style>
