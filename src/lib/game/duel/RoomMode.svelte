<script lang="ts">
	import { t } from '#lib/i18n/index.svelte.js';

	let {
		duel,
		disabled,
		onchange
	}: { duel: boolean; disabled: boolean; onchange: (duel: boolean) => void } = $props();
</script>

<div class="room-mode">
	<div class="segmented on-ground">
		<button aria-pressed={!duel} {disabled} onclick={() => duel && onchange(false)}
			>{t('modeTogether')}</button
		>
		<button aria-pressed={duel} {disabled} onclick={() => !duel && onchange(true)}
			>{t('duel')}</button
		>
	</div>
	<p>{t(duel ? 'duelLine' : 'modeTogetherLine')}</p>
</div>

<style>
	p {
		margin-top: 4px;
		text-align: center;
		font-size: 13px;
		color: var(--on-ground-2);
	}
	@media (max-height: 700px) and (max-width: 960px) {
		.segmented button {
			min-height: 34px;
		}
	}
</style>
