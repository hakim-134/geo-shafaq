<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { apiUrl } from '#lib/config.js';

	type Player = { avatar: string; photo?: string; frame?: string; prefs?: { frame?: string } };
	let {
		player,
		fallback = '',
		ring,
		frame,
		class: classes,
		children,
		...attributes
	}: HTMLAttributes<HTMLSpanElement> & {
		player?: Player;
		fallback?: string;
		ring?: string;
		frame?: string;
	} = $props();

	let failed = $state<string>();
	const src = $derived(player?.photo && new URL(player.photo, apiUrl() + '/').href);
</script>

<span
	class={['avatar', classes]}
	style:--ring={ring}
	data-frame={frame ?? player?.frame ?? player?.prefs?.frame}
	{...attributes}
>
	{#if src && failed !== src}
		{#key src}
			<img
				class="avatar-photo"
				{src}
				alt=""
				draggable="false"
				loading="lazy"
				decoding="async"
				onerror={(e) => (failed = e.currentTarget.getAttribute('src') ?? undefined)}
			/>
		{/key}
	{:else}
		{player?.avatar ?? fallback}
	{/if}
	{@render children?.()}
</span>
