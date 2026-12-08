<script lang="ts">
	import '../app.css';
	import { snapshot } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, setContext } from 'svelte';
	import TabBar from '#lib/components/TabBar.svelte';
	import { activeTab, roomLobbyContext, type RoomLobby, type SetRoomLobby } from '#lib/tabs.js';
	import type { LayoutProps } from './$types';
	import { toast } from '#lib/toast.svelte.js';
	import { i18n } from '#lib/i18n/index.svelte.js';
	import { watchErrors } from '#lib/errors.js';
	import SignInSheet from '#lib/components/SignInSheet.svelte';
	import { loadConfig, signInFromTelegramApp } from '#lib/account.svelte.js';

	let { children }: LayoutProps = $props();

	let lobby = $state<RoomLobby | null>(null);
	setContext<SetRoomLobby>(roomLobbyContext, (room) => (lobby = room));

	const path = $derived((page.shallow?.url ?? page.url).pathname);
	const showTabs = $derived(
		path !== '/duel' &&
			!path.startsWith('/duel/') &&
			!path.startsWith('/game/') &&
			!page.params.quiz &&
			(!path.startsWith('/room/') || lobby?.code === page.params.code?.toUpperCase())
	);
	let content: HTMLDivElement;
	const scrollArea = () => {
		const pageScroll = content?.querySelector<HTMLElement>('.page-scroll');
		return pageScroll?.getClientRects().length ? pageScroll : content;
	};
	snapshot({
		capture: () => scrollArea()?.scrollTop ?? 0,
		restore: (top) => scrollArea()?.scrollTo(0, top),
		reset: () => scrollArea()?.scrollTo(0, 0)
	});

	onMount(() => {
		// Safari page zoom. Element handlers (including Yandex) receive the gesture first.
		const preventPageZoom = (event: Event) => event.preventDefault();
		document.addEventListener('gesturestart', preventPageZoom, { passive: false });
		document.addEventListener('gesturechange', preventPageZoom, { passive: false });
		return () => {
			document.removeEventListener('gesturestart', preventPageZoom);
			document.removeEventListener('gesturechange', preventPageZoom);
		};
	});

	void loadConfig();
	watchErrors();
	// opened inside Telegram (the bot's Mini App button): signs in by itself
	signInFromTelegramApp();

	$effect(() => {
		document.documentElement.lang = i18n.lang;
	});
</script>

<div class="app" class:with-tabs={showTabs}>
	<div class="content" class:page-scroll={showTabs} bind:this={content}>
		{@render children()}
	</div>
	{#if showTabs}<TabBar active={activeTab(path)} roomPlayers={lobby?.players} />{/if}
</div>

<SignInSheet />

<div class="toast" class:show={toast.shown} role="status" aria-live="polite">{toast.text}</div>

<style>
	.with-tabs {
		display: grid;
		height: 100dvh;
		grid-template: minmax(0, 1fr) auto / minmax(0, 1fr);
		grid-template-areas: 'page' 'tabs';
	}
	.with-tabs > .content {
		grid-area: page;
	}
	@media (min-width: 961px) {
		.with-tabs {
			grid-template: minmax(0, 1fr) / auto minmax(0, 1fr);
			grid-template-areas: 'tabs page';
		}
	}
</style>
