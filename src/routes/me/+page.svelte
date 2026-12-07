<script lang="ts">
	// The player's own page, kept short: who (the face as a big gold coin, a tap changes it), the
	// player's own Tashkent (why the game exists: a tap on a district shows its streets), up to
	// three numbers on a milk strip (never a 0), the last quiz races with friends (none: no section),
	// and a menu to the rest, each a simple page of its own. A guest is
	// asked, once, at the end, to keep the games with Telegram. On a laptop the map stands large
	// at the right and the rest beside it, as the home's map does.
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import Face from '#lib/components/Face.svelte';
	import GameBar from '#lib/components/GameBar.svelte';
	import MenuRow from '#lib/components/MenuRow.svelte';
	import Coin from '#lib/barg/Coin.svelte';
	import Atlas from '#lib/maps/Atlas.svelte';
	import { CITY, loadPlaceArea } from '#lib/maps/area.js';
	import DistrictSheet from '#lib/maps/DistrictSheet.svelte';
	import RaceRow from '#lib/learn/RaceRow.svelte';
	import { api, call, type Profile, type Schemas } from '#lib/api/client.js';
	import { ensureSession, session } from '#lib/session.svelte.js';
	import { account, openSignIn } from '#lib/account.svelte.js';
	import { i18n, t } from '#lib/i18n/index.svelte.js';
	import { fmtMonth, fmtNum } from '#lib/format.js';
	import { fitWords } from '#lib/fit.js';

	let justSaved = $state(false);
	afterNavigate(({ type }) => {
		justSaved = type === 'goto' && !!page.state.profileSaved;
	});

	let profile = $state<Profile | null>(null);
	let failed = $state(false);
	let district = $state<Schemas['PlaceCard'] | null>(null); // tapped on the map
	let races = $state<Schemas['RacePage'] | null>(null); // the last few; all of them on /races
	const RACES = 5;

	let city = $state.raw<Awaited<ReturnType<typeof loadPlaceArea>>>();
	let mapFailed = $state(false);
	const colors = $derived(
		Object.fromEntries(
			(city?.detail.children ?? []).map(({ slug, progress }) => [
				slug,
				progress.total ? Math.min(1, progress.learned / progress.total) : 0
			])
		)
	);

	$effect(() => {
		void session.version;
		profile = null;
		city = undefined;
		district = null;
		races = null;
		void load();
	});

	async function loadCity() {
		const version = session.version;
		mapFailed = false;
		try {
			const area = await loadPlaceArea(CITY, true, { freshProgress: true });
			if (session.version === version) city = area;
		} catch {
			if (session.version === version) mapFailed = true;
		}
	}

	// the profile stands without them: a failed list is no section
	async function loadRaces() {
		const version = session.version;
		try {
			const page = await call(
				api().GET('/v1/me/races', { params: { query: { limit: RACES, page: 1 } } })
			);
			if (session.version === version) races = page;
		} catch {
			/* no section */
		}
	}

	async function load() {
		const version = session.version;
		failed = false;
		try {
			await ensureSession();
			if (session.version !== version) return;
			void loadCity();
			void loadRaces();
			const result = await call(api().GET('/v1/me/profile'));
			if (session.version === version) profile = result;
		} catch {
			if (session.version === version) failed = true;
		}
	}

	const me = $derived(session.me);
	const ids = $derived(me?.identities ?? []);
	const providerName = { telegram: 'Telegram', google: 'Google' } as const;
	const waysFact = $derived(
		ids.length ? ids.map((i) => providerName[i.provider]).join(', ') : t('notLinked')
	);
</script>

<svelte:head><title>{me?.user.name ?? t('profile')} — GeoShafaq</title></svelte:head>

<div class="map-page profile-page">
	<GameBar standalone />

	<main class="me">
		{#if profile && me}
			<section class="who">
				<a
					class="face"
					class:justSaved
					onanimationend={() => (justSaved = false)}
					href="/me/edit"
					aria-label={t('editNameAvatar')}
					title={t('editNameAvatar')}
				>
					<Face player={me.user} class="coin" />
					<span class="pen" aria-hidden="true"
						><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg></span
					>
				</a>
				<div class="who-text">
					{#if me.user.guest}<span class="kick-tag">{t('guestBadge')}</span>{/if}
					<h1 class="d float" use:fitWords={me.user.name}>{me.user.name}</h1>
					<p class="joined">{t('joined', { date: fmtMonth(profile.user.joinedAt, i18n.lang) })}</p>
				</div>
				{#if me.barg}
					<a class="barg chip" href="/me/wallet" aria-label={t('walletTitle')}>
						<Coin size={22} />
						<b class="d">{fmtNum(me.barg)}</b>
						<svg viewBox="0 0 24 24" class="icon chev" aria-hidden="true"
							><path d="m9 6 6 6-6 6" /></svg
						>
					</a>
				{/if}
			</section>

			<!-- the big picture: the player's own Tashkent; a tap on a district shows its streets -->
			<section class="my-map">
				<header class="map-title">
					{#if !profile.stats.games}<span class="kick-tag">{t('startHere')}</span>{/if}
					<h2 class="d float">{t('yourTashkent')}</h2>
					{#if profile.stats.games}
						<p>
							{#if profile.streets.learned}
								<b class="d">{fmtNum(profile.streets.learned)}</b> / {fmtNum(profile.streets.total)}
								{t('streetsLearnedShort')}
							{:else}{t('firstLearnHint')}{/if}
						</p>
					{/if}
				</header>
				<div class="atlas">
					{#if city}
						<Atlas
							area={city}
							browse
							{colors}
							onpick={(slug) =>
								(district = city?.detail.children.find((c) => c.slug === slug) ?? null)}
						/>
					{:else if mapFailed}
						<button class="chip" onclick={loadCity}>{t('err_network')} · {t('retry')}</button>
					{:else}<span class="spinner" aria-label={t('waitABit')}></span>{/if}
				</div>
			</section>

			<div class="details page-scroll">
				<!-- up to three numbers: one at 0 has no cell, none at all before the first game -->
				{#if profile.stats.games || profile.stats.best || profile.stats.perfect}
					<div class="stats">
						{#if profile.stats.games}
							<div><b>{fmtNum(profile.stats.games)}</b><span>{t('games')}</span></div>
						{/if}
						{#if profile.stats.best}
							<div><b>{fmtNum(profile.stats.best)}</b><span>{t('best')}</span></div>
						{/if}
						{#if profile.stats.perfect}
							<div><b>{fmtNum(profile.stats.perfect)}</b><span>{t('statPerfect')}</span></div>
						{/if}
					</div>
				{/if}

				<!-- the last races with friends, to go over with them (P1111 3.6); none: no section -->
				{#if races?.races.length}
					<section class="races">
						<header class="races-head">
							<h2 class="section-title">{t('raceHistory')}</h2>
							{#if races.total > races.races.length}
								<a class="all chip" href="/races">{t('filterAll')}</a>
							{/if}
						</header>
						<div class="panel-list">
							{#each races.races as r (r.id)}<RaceRow race={r} />{/each}
						</div>
					</section>
				{/if}

				<nav class="panel-list">
					{#if account.config?.strangers && !me.user.guest}
						{@const rating = profile.user.rating ?? me.user.rating}
						<MenuRow
							href="/rating"
							label={t('rating')}
							fact={fmtNum(rating?.value ?? 1000) +
								(rating?.duels ? ' · ' + t('ratedCount', { n: rating.duels }) : '')}
							color="var(--gold-lo)"
						>
							{#snippet icon()}<svg viewBox="0 0 24 24"
									><path d="M4 19v-5h4v5m2 0V5h4v14m2 0V9h4v10" /></svg
								>{/snippet}
						</MenuRow>
					{/if}
					<MenuRow
						href="/games"
						label={t('myGames')}
						fact={profile.stats.games ? t('nGames', { n: profile.stats.games }) : ''}
					>
						{#snippet icon()}<svg viewBox="0 0 24 24"
								><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg
							>{/snippet}
					</MenuRow>
					<MenuRow
						href="/me/records"
						label={t('myRecords')}
						fact={profile.maps.length ? t('nMaps', { n: profile.maps.length }) : ''}
						color="var(--gold-lo)"
					>
						{#snippet icon()}<svg viewBox="0 0 24 24"
								><path
									d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7"
								/></svg
							>{/snippet}
					</MenuRow>
					{#if !me.barg}
						<MenuRow href="/me/wallet" label={t('walletTitle')} color="var(--gold-lo)">
							{#snippet icon()}<Coin size={24} />{/snippet}
						</MenuRow>
					{/if}
					<MenuRow href="/me/missed" label={t('missedTitle')} color="var(--red)">
						{#snippet icon()}
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<path d="M12 21s6.5-6.6 6.5-11.5a6.5 6.5 0 0 0-13 0C5.5 14.4 12 21 12 21z" />
								<path d="m10 7.5 4 4m0-4-4 4" />
							</svg>
						{/snippet}
					</MenuRow>
					<MenuRow href="/me/streets" label={t('myStreets')} color="var(--gold)">
						{#snippet icon()}
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<path d="M4 20 9.5 4M20 20 14.5 4M12 6v2.5M12 11v2.5M12 16v2.5" />
							</svg>
						{/snippet}
					</MenuRow>
					<MenuRow href="/shop" label={t('shopTitle')} color="var(--key)">
						{#snippet icon()}<svg viewBox="0 0 24 24"
								><path d="M4 9.5 5.5 4h13L20 9.5M4 9.5V20h16V9.5M4 9.5h16M9.5 20v-6h5v6" /></svg
							>{/snippet}
					</MenuRow>
					<MenuRow href="/settings" label={t('settings')} color="#4f6f76">
						{#snippet icon()}<svg viewBox="0 0 24 24"
								><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle
									cx="10"
									cy="17"
									r="2"
								/></svg
							>{/snippet}
					</MenuRow>
					<MenuRow
						href="/me/accounts"
						label={t('accountsTitle')}
						fact={waysFact}
						color="var(--telegram)"
					>
						{#snippet icon()}<svg viewBox="0 0 24 24"
								><rect x="5" y="10.5" width="14" height="10" rx="2" /><path
									d="M8 10.5V8a4 4 0 0 1 8 0v2.5"
								/></svg
							>{/snippet}
					</MenuRow>
				</nav>

				{#if me.user.guest}
					<section class="panel save">
						<h2 class="section-title">{t('nudgeTitle')}</h2>
						<p>{t('nudgeText')}</p>
						<button class="btn btn-telegram" onclick={() => openSignIn('save')}>
							<svg viewBox="0 0 24 24" aria-hidden="true"
								><path d="m21 4.5-3 15-5.5-4.5-3 3v-5l8-7.5-10 6L3 10z" /></svg
							>
							{t('signIn')}
						</button>
					</section>
				{/if}
			</div>
		{:else if failed}
			<div class="empty-state center">
				<p>{t('err_network')}</p>
				<button class="btn btn-primary" onclick={load}><span class="lbl">{t('retry')}</span></button
				>
			</div>
		{:else}
			<div class="center"><span class="spinner"></span></div>
		{/if}
	</main>
</div>

<DistrictSheet place={district} onclose={() => (district = null)} />

<style>
	/* one column on a phone; on a laptop the map at the right, the rest at the left */
	.me {
		width: 100%;
		max-width: 640px;
		margin: 0 auto;
		padding: 4px 16px 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: auto minmax(0, 1fr) max(164px, 37%);
		gap: 10px;
	}
	/* Reserve two and a half menu rows below the stats, even on a short phone. */
	.me:has(.stats) {
		grid-template-rows: auto minmax(0, 1fr) max(256px, 40%);
	}
	.center {
		grid-area: 1 / 1 / -1 / -1;
		display: grid;
		place-content: center;
		justify-items: center;
	}
	.details {
		min-height: 0;
		overscroll-behavior: contain;
		display: grid;
		align-content: start;
		grid-auto-rows: max-content;
		gap: 12px;
		margin-inline: -8px;
		padding: 2px 8px 16px;
	}

	/* who: the face as a big gold coin (a tap changes it: the small pen says so), the name
	   floating on the ground, "mehmon" as the gold tag over it */
	.who {
		display: flex;
		align-items: center;
		gap: 18px;
	}
	.face {
		position: relative;
		flex: none;
		text-decoration: none;
		transition: transform 0.15s var(--spring);
	}
	.face:hover {
		transform: translateY(-1px) rotate(-4deg);
	}
	.face:active {
		transform: translateY(3px);
	}
	.face :global(.coin) {
		width: 92px;
		height: 92px;
		font-size: 50px;
		background: linear-gradient(180deg, var(--gold-hi), var(--gold));
		box-shadow:
			inset 0 3px 0 rgba(255, 255, 255, 0.6),
			inset 0 -3px 0 rgba(0, 0, 0, 0.08),
			0 5px 0 var(--gold-lo),
			0 14px 24px var(--shade);
	}
	@media (prefers-reduced-motion: no-preference) {
		.face.justSaved :global(.coin) {
			animation: boing 0.4s var(--out);
		}
	}
	.pen {
		position: absolute;
		right: -2px;
		bottom: 0;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background: var(--panel);
		color: var(--ink);
		display: grid;
		place-items: center;
		box-shadow:
			0 2px 0 var(--panel-lip),
			0 4px 10px var(--shade);
	}
	.pen svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.who-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
	}
	h1 {
		display: block;
		width: 100%;
		font-size: 32px;
		line-height: 1.1;
		color: var(--on-ground);
		transform-origin: 0 75%;
	}
	.joined {
		font-size: 14px;
		font-weight: 600;
		color: var(--on-ground-3);
	}
	/* the Barg: a quiet chip on the ground, the coin and the sum; a tap opens the wallet */
	.barg {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		height: 38px;
		padding: 0 8px 0 7px;
		border-radius: 999px;
		transition: transform 0.1s var(--out);
	}
	.barg:active {
		transform: scale(0.96);
	}
	.barg b {
		font-size: 18px;
		line-height: 1;
	}
	.barg .chev {
		width: 16px;
		height: 16px;
		color: var(--on-ground-3);
		stroke-width: 2.6;
	}

	.my-map {
		min-height: 0;
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
	}
	.map-title {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 4px 10px;
	}
	.map-title h2 {
		font-size: 24px;
		line-height: 1.1;
	}
	.map-title p {
		font-weight: 600;
		color: var(--on-ground-2);
	}
	.map-title b {
		color: var(--gold-text);
	}
	.atlas {
		min-height: 0;
		display: grid;
		place-items: center;
		touch-action: none;
	}

	.stats b {
		font-size: 30px;
	}

	.races {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.races-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding-left: 4px;
	}
	/* "Hammasi": a quiet chip at the heading's right, to every race */
	.all {
		display: inline-flex;
		align-items: center;
		min-height: 36px;
		padding: 0 14px;
		border-radius: 999px;
		font-size: 14px;
	}

	.save {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.save p {
		font-size: 14.5px;
		line-height: 1.45;
		color: var(--ink-2);
		margin-bottom: 8px;
	}
	.save .btn {
		width: 100%;
	}
	.save .btn svg {
		width: 20px;
		height: 20px;
		stroke-width: 2;
	}

	@media (max-height: 700px) {
		.me {
			gap: 6px;
		}
		.face :global(.coin) {
			width: 58px;
			height: 58px;
			font-size: 32px;
		}
		.pen {
			width: 24px;
			height: 24px;
		}
		.who {
			gap: 10px;
		}
		.who-text {
			gap: 2px;
		}
		h1 {
			font-size: 24px;
		}
		.joined,
		.map-title p {
			font-size: 12px;
		}
		.map-title h2 {
			font-size: 20px;
		}
		.stats > div {
			padding-block: 8px;
		}
	}
	@media (min-width: 961px), (orientation: landscape) and (max-height: 559px) {
		.me,
		.me:has(.stats) {
			max-width: 1400px;
			padding: 8px clamp(16px, 3vw, 40px) 0;
			grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
			grid-template-areas: 'who map' 'details map';
			grid-template-rows: auto minmax(0, 1fr);
			column-gap: clamp(12px, 3vw, 56px);
		}
		.who {
			grid-area: who;
		}
		.my-map {
			--atlas-width: 100%;
			grid-area: map;
		}
		.details {
			grid-area: details;
		}
		/* the heading clear of the face over it: about 24 px, as the menu's card from the races' */
		.races {
			margin-top: 12px;
		}
	}
</style>
