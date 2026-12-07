<script lang="ts">
	// What a racer did better than at their last race at this quiz and size (P1111 3.6), right
	// after the number it changes, the same on the podium and on the race's page: "✓ 5 +1" more
	// right answers, "⏱ 0:09 −2 s" faster, in small plain gold (fewer right answers: "−1" in red).
	// Nothing when the same, or slower.
	import { t } from '#lib/i18n/index.svelte.js';

	let {
		rights = 0, // right answers more than then (fewer: below 0)
		faster = 0, // whole seconds faster than then
		on = 'panel' // what it stands on: the ground's gold, or the panel's
	}: { rights?: number; faster?: number; on?: 'ground' | 'panel' } = $props();
</script>

{#if rights}
	<small
		class="gain"
		class:over-ground={on === 'ground'}
		class:worse={rights < 0}
		role="img"
		aria-label={rights > 0 ? t('raceBetter', { n: rights }) : t('raceWorse', { n: -rights })}
		>{rights > 0 ? '+' : '−'}{Math.abs(rights)}</small
	>
{:else if faster > 0}
	<small
		class="gain"
		class:over-ground={on === 'ground'}
		role="img"
		aria-label={t('raceFasterLabel', { n: faster })}>{t('raceFaster', { n: faster })}</small
	>
{/if}

<style>
	.gain {
		font-family: var(--f-text);
		font-size: 13px;
		font-weight: 800;
		line-height: 1;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
		color: var(--gold-on-panel);
		text-shadow: none;
	}
	.gain.worse {
		color: var(--red);
	}
	/* by night the panel is dark: the lighter red reads there */
	:global(:root[data-theme='dark']) .gain.worse {
		color: var(--red-on-ground);
	}
	/* not "ground" or "panel": those are the kit's own classes (a panel is a card) */
	.over-ground {
		color: var(--gold-text);
		text-shadow: 0 1px 0 var(--stack-2);
	}
	.over-ground.worse {
		color: var(--red-on-ground);
	}
</style>
