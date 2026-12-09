<!-- The dawn’s sparks use the brand’s eight-point star. -->
<svg class="star" viewBox="0 0 32 32" aria-hidden="true">
	<path
		class="ray"
		d="M16 1l3.9 5.6 6.7-1.2-1.2 6.7L31 16l-5.6 3.9 1.2 6.7-6.7-1.2L16 31l-3.9-5.6-6.7 1.2 1.2-6.7L1 16l5.6-3.9-1.2-6.7 6.7 1.2z"
	/>
	<path
		class="core"
		d="M16 8l2.3 3.3 3.9-.7-.7 3.9L24.8 16l-3.3 2.3.7 3.9-3.9-.7L16 24.8l-2.3-3.3-3.9.7.7-3.9L7.2 16l3.3-2.3-.7-3.9 3.9.7z"
	/>
</svg>

<style>
	.star {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.ray {
		fill: var(--gold-hi);
		stroke: var(--ray-line, var(--gold-lo));
		stroke-width: 1;
		stroke-linejoin: round;
	}
	.core {
		fill: #fff;
	}
</style>
