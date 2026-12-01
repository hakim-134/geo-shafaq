<script lang="ts">
	// KADASTR: attribution shared by the atlas and mahalla quiz results.
	import { t } from '#lib/i18n/index.svelte.js';
</script>

<!-- KADASTR: SOATO attribution wherever its borders are shown. -->
<a href="https://github.com/pdlpad/SOATO" target="_blank" rel="noopener">{t('mahallaCredit')}</a>

<style>
	/* KADASTR: a quiet line of small text on the ground, light or dark; a soft shade keeps it
	   readable where a tile lies under it. */
	a {
		color: var(--on-ground-3);
		font-size: 10px;
		line-height: 1.3;
		text-decoration-thickness: 1px;
		text-underline-offset: 2px;
		text-shadow: 0 0 3px var(--cap-lip);
	}
</style>
