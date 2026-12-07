<script lang="ts">
	// A game's settings as three facts a child can read: how hard (a coloured dot), how many
	// rounds (a flag), how much time (a clock). The home's settings line and a room's lobby.
	// Its words take the colour around them: white on the ground, ink on a panel. A duel has no
	// count of rounds: its health stands there instead, a heart and the number ("♥ 6 000"), and
	// its time only when the rules set one.
	import { t } from '#lib/i18n/index.svelte.js';
	import { fmtClock, fmtNum } from '#lib/format.js';
	import type { Choice } from '#lib/rules.js';

	let { choice, duel }: { choice: Choice; duel?: number } = $props();

	const diffColor = { easy: 'var(--key)', normal: 'var(--gold)', hard: 'var(--red)' };
	const rounds = $derived(choice.rounds ? t('nRounds', { n: choice.rounds }) : t('endlessShort'));
	const time = $derived(choice.timeSec ? fmtClock(choice.timeSec) : t('noTimeLimit'));
</script>

<span class="facts">
	<span class="fact">
		<i class="diff" style:background={diffColor[choice.preset]}></i>
		{t(`diff_${choice.preset}`)}
	</span>
	{#if duel}
		<!-- the heart is part of the words (a lobby hides the facts' icons) -->
		<span class="fact">
			<svg viewBox="0 0 24 24" class="heart" aria-hidden="true"
				><path
					d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"
				/></svg
			>
			{fmtNum(duel)}
		</span>
	{:else}
		<span class="fact" title={rounds}>
			<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"
				><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg
			>
			{rounds}
		</span>
	{/if}
	{#if !duel || choice.timeSec}
		<span class="fact">
			<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"
				><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9.5 2.5h5" /></svg
			>
			{time}
		</span>
	{/if}
</span>

<style>
	.facts {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px 14px;
		font-weight: 600;
	}
	.fact {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		white-space: nowrap;
	}
	.heart {
		width: 15px;
		height: 15px;
		fill: currentColor;
		stroke: none;
	}
	.fact .icon {
		width: 17px;
		height: 17px;
		opacity: 0.75;
	}
	.diff {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		box-shadow: 0 0 0 2px color-mix(in srgb, currentColor 22%, transparent);
	}
</style>
