<script lang="ts">
	// The Barg: the owner's leaf coin (PLAN 9.2). Never an emoji in its place.
	import smallCoin from '../../../static/barg/coin-64.webp?inline';

	let { size = 18 }: { size?: number } = $props();
	// Menu and chip icons arrive with the component, ready for the first paint.
	const src = $derived(size <= 32 ? smallCoin : `/barg/coin-${size <= 64 ? 128 : 512}.webp`);
</script>

<img class="coin" {src} alt="" width={size} height={size} />

<style>
	.coin {
		display: inline-block;
		flex: none;
		vertical-align: -0.18em;
	}
</style>
