<script lang="ts">
	import Sheet from '#lib/components/Sheet.svelte';
	import { t } from '#lib/i18n/index.svelte.js';

	let open = $state(false);
</script>

<button class="link-btn" onclick={() => (open = true)}>{t('fairPlay')}</button>
<Sheet {open} onclose={() => (open = false)} title={t('fairPlay')}>
	<div class="fair">
		{#each ['fairAccounts', 'fairReport', 'fairSpeed', 'fairLimits'] as const as key (key)}
			<p>{t(key)}</p>
		{/each}
	</div>
</Sheet>

<style>
	.link-btn {
		display: block;
		margin: 0 auto;
		min-height: 44px;
	}
	.fair {
		display: grid;
		gap: 12px;
	}
</style>
