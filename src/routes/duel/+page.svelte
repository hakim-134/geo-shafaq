<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { account, loadConfig, openSignIn } from '#lib/account.svelte.js';
	import { api, call, ApiError, type RoomPlayer } from '#lib/api/client.js';
	import Face from '#lib/components/Face.svelte';
	import { fmtClock, fmtNum } from '#lib/format.js';
	import { t, type Key } from '#lib/i18n/index.svelte.js';
	import PlaceInParent from '#lib/maps/PlaceInParent.svelte';
	import { COUNTRY } from '#lib/maps/picks.js';
	import { testProviders } from '#lib/rules.js';
	import { save } from '#lib/storage.js';
	import { ensureSession } from '#lib/session.svelte.js';
	import { sfxJoin } from '#lib/sfx.svelte.js';

	let enabled = $state(false);
	let waited = $state(0);
	let others = $state<number>();
	let found = $state(false);
	let opponent = $state<RoomPlayer>();
	let opponentRating = $state<number>();
	let keepWaiting = $state(false);
	let error = $state<Key>();
	let attempt = $state(0);
	const alone = $derived(!error && others === 0 && waited >= 15000 && !keepWaiting);

	$effect(() => {
		if (page.url.searchParams.get('kind') === 'fun') {
			void goto('/', { replace: true });
			return;
		}
		void attempt;
		const providers = testProviders();
		const body = providers.length ? { providers } : {};
		const controller = new AbortController();
		const { signal } = controller;
		let timer: ReturnType<typeof setTimeout>;
		let clock: ReturnType<typeof setInterval>;
		let joined = false;
		let since = Date.now();
		let lastAnswer = 0;
		others = undefined;
		found = false;
		waited = 0;
		opponent = undefined;
		opponentRating = undefined;
		keepWaiting = false;
		error = undefined;

		async function poll() {
			const sent = Date.now();
			try {
				joined = true;
				const status = await call(api().POST('/v1/match', { body, signal }));
				if (signal.aborted) return;
				error = undefined;
				waited = status.waited;
				lastAnswer = Date.now();
				since = lastAnswer - status.waited;
				others = status.others;
				if (status.status === 'matched' && status.room) {
					const code = status.room;
					clearInterval(clock);
					found = true;
					sfxJoin();
					void call(api().GET('/v1/rooms/{code}', { params: { path: { code } }, signal }))
						.then((room) => {
							if (signal.aborted) return;
							opponent = room.players.find((p) => p.id !== room.you);
							// a rated duel: whom you meet is their name and their number
							if (opponent)
								void call(
									api().GET('/v1/users/{userId}', {
										params: { path: { userId: opponent.id } },
										signal
									})
								).then(
									(p) => {
										if (!signal.aborted) opponentRating = p.user.rating?.value ?? 1000;
									},
									() => {}
								);
						})
						.catch(() => {});
					// long enough to read who it is
					timer = setTimeout(
						() => goto('/duel/' + encodeURIComponent(code), { replaceState: true }),
						1600
					);
					return;
				}
			} catch (e) {
				if (signal.aborted) return;
				if (e instanceof ApiError && (e.code === 'strangers_off' || e.code === 'sign_in')) {
					if (e.code === 'strangers_off' && account.config) account.config.strangers = false;
					await goto('/', { replaceState: true });
					if (e.code === 'sign_in') openSignIn('rated');
					return;
				}
				others = undefined;
				error = e instanceof ApiError && e.code === 'network' ? 'err_network' : 'err_other';
				if (e instanceof ApiError && e.status >= 400 && e.status < 500) return;
			}
			timer = setTimeout(poll, Math.max(0, 2000 - (Date.now() - sent)));
		}

		async function start() {
			try {
				const config = await loadConfig();
				if (signal.aborted) return;
				if (!config) {
					error = 'err_network';
					return;
				}
				if (!config.strangers) {
					void goto('/', { replaceState: true });
					return;
				}
				enabled = true;
				await ensureSession();
				if (signal.aborted) return;
				since = Date.now();
				clock = setInterval(() => {
					waited = Date.now() - since;
					// A queue entry expires after six seconds without a heartbeat.
					if (Date.now() - lastAnswer > 6000) others = undefined;
				}, 250);
				void poll();
			} catch {
				if (!signal.aborted) error = 'err_network';
			}
		}

		function stop() {
			controller.abort();
			clearTimeout(timer);
			clearInterval(clock);
			if (joined) {
				joined = false;
				void api()
					.DELETE('/v1/match', { keepalive: true })
					.catch(() => {});
			}
		}
		void start();
		window.addEventListener('pagehide', stop);
		return () => {
			stop();
			window.removeEventListener('pagehide', stop);
		};
	});
</script>

<svelte:window
	onpageshow={(e) => {
		if (e.persisted) attempt++;
	}}
/>
<svelte:head><title>{enabled ? t('duel') + ' — ' : ''}GeoShafaq</title></svelte:head>
<main class="search">
	{#if enabled}
		<div class="land" aria-hidden="true">
			<PlaceInParent parent={COUNTRY} />
		</div>
		<section>
			{#if page.url.searchParams.has('missed') && !found}<p>{t('matchMissed')}</p>{/if}
			{#if found && opponent}<Face player={opponent} class="opponent" />
				<p class="who">
					<b>{opponent.name}</b>{#if opponentRating != null}<span class="d">
							· {fmtNum(opponentRating)}</span
						>{/if}
				</p>{:else}<span class="pulse" class:still={found || !!error} aria-hidden="true"
				></span>{/if}
			<h1 class="d float" aria-live="polite">
				{found ? t('matchFound') : error ? t(error) : alone ? t('matchAlone') : t('matchSearching')}
			</h1>
			{#if !found}
				<p class="what">{t('wholeCountry')}</p>
				<b class="clock d">{fmtClock(Math.floor(waited / 1000))}</b>
				{#if others && !error}<p>{t('matchOthers', { n: others })}</p>{/if}
				{#if alone}
					<button class="btn btn-primary" onclick={() => (keepWaiting = true)}
						><span class="lbl">{t('matchWait')}</span></button
					>
					<a class="btn btn-chip" href="/friends">{t('matchFriend')}</a>
					<a class="btn btn-chip" href="/" onclick={() => save('play_mode', 'solo')}
						>{t('matchSolo')}</a
					>
				{:else if error}
					<button class="btn btn-chip" onclick={() => attempt++}>{t('retry')}</button>
				{/if}
				<a class="link-btn cancel" href="/">{t('cancel')}</a>
			{/if}
		</section>
	{:else if error}
		<p>{t(error)}</p>
		<button class="btn btn-chip" onclick={() => attempt++}>{t('retry')}</button>
		<a class="link-btn" href="/">{t('cancel')}</a>
	{:else}
		<span class="spinner"></span>
		<a class="link-btn cancel" href="/">{t('cancel')}</a>
	{/if}
</main>

<style>
	.search {
		position: relative;
		isolation: isolate;
		min-height: 100dvh;
		display: grid;
		align-content: center;
		justify-items: center;
		padding: 24px 18px;
		text-align: center;
	}
	.land {
		position: absolute;
		inset: 8% 5%;
		pointer-events: none;
		opacity: 0.13;
		z-index: -1;
	}
	.who {
		font-size: 18px;
		color: var(--on-ground);
	}
	.who span {
		margin-left: 0.3em;
		color: var(--gold-text);
	}
	.what {
		font-weight: 700;
		color: var(--on-ground-2);
	}
	section {
		width: min(100%, 360px);
		display: grid;
		justify-items: center;
		gap: 12px;
	}
	h1 {
		font-size: clamp(24px, 6vw, 36px);
		line-height: 1.2;
	}
	.clock {
		font-variant-numeric: tabular-nums;
		color: var(--on-ground-2);
	}
	.pulse {
		width: 24px;
		height: 24px;
		margin: 20px;
		border-radius: 50%;
		background: var(--gold);
		box-shadow: 0 0 0 10px var(--chip-bg);
	}
	@media (prefers-reduced-motion: no-preference) {
		.pulse:not(.still) {
			animation: breathe 2s ease-in-out infinite alternate;
		}
	}
	@keyframes breathe {
		to {
			transform: scale(1.2);
			box-shadow: 0 0 0 18px var(--chip-bg);
		}
	}
	section :global(.opponent) {
		width: 68px;
		height: 68px;
		font-size: 38px;
	}
	section .btn {
		width: 100%;
	}
	.cancel {
		display: grid;
		place-items: center;
		min-height: 44px;
		color: var(--on-ground);
	}
</style>
