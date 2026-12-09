<script lang="ts">
	// One past quiz race with friends (P1111 3.6, the owner 2026-12-07: "players after game talk
	// about it"), for anyone with its link. A finished game's look on the ground: the round back
	// key, the quiz's face beside its name as O‘rganish names it, the day and how many raced; the
	// standings best first (the place, the face in the colour the room gave the racer, the right
	// answers, the time, and after each what is better than the racer's last race at the same quiz:
	// "✓ 5 +1", "⏱ 0:09 −2 s"), the player's own row lit softly and the others' leading to their
	// profiles; one quiet "Ulashish" sending this page to the group; then the race question by
	// question (RaceReview), the first one someone missed open. Someone who wasn't in the race
	// ends on one green "O‘YNASH": this quiz's card in O‘rganish, at the same size and kind.
	import Face from '#lib/components/Face.svelte';
	import { onMount, setContext } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import GameBar from '#lib/components/GameBar.svelte';
	import ShareSheet from '#lib/components/ShareSheet.svelte';
	import PlaceInParent from '#lib/maps/PlaceInParent.svelte';
	import { isWorldArea } from '#lib/maps/area.js';
	import { isMetroTopic } from '#lib/maps/metro.js';
	import RaceReview from '#lib/learn/RaceReview.svelte';
	import { publicRaceKey } from '#lib/learn/public-review.js';
	import RaceGain from '#lib/learn/RaceGain.svelte';
	import { fasterBy, raceClocks } from '#lib/learn/race-clock.js';
	import { COUNTRY } from '#lib/maps/picks.js';
	import { quizName } from '#lib/learn/name.js';
	import { playerColor } from '#lib/game/colors.js';
	import { nativeShare, type Share } from '#lib/game/share.js';
	import { api, call, ApiError, type Schemas } from '#lib/api/client.js';
	import { ensureSession, session } from '#lib/session.svelte.js';
	import { t, type Key } from '#lib/i18n/index.svelte.js';
	import { fmtDay } from '#lib/format.js';
	import { fitWords } from '#lib/fit.js';

	let race = $state<Schemas['Race'] | null>(null);
	setContext(publicRaceKey, () => race);
	let missing = $state(false);
	let failed = $state(false);

	$effect(() => {
		void load(page.params.id ?? '');
	});

	onMount(() => {
		void ensureSession().catch(() => {});
	});

	async function load(id: string) {
		race = null;
		missing = false;
		failed = false;
		try {
			const got = await call(api().GET('/v1/races/{raceId}', { params: { path: { raceId: id } } }));
			if (page.params.id === id) race = got;
		} catch (e) {
			if (page.params.id !== id) return;
			if (e instanceof ApiError && (e.code === 'not_found' || e.code === 'bad_input'))
				missing = true;
			else failed = true;
		}
	}

	// back where the player came from: the races' list or a room; from anywhere else, Profil
	let back = $state<{ href: string; label: Key }>({ href: '/me', label: 'profile' });
	afterNavigate(({ from }) => {
		const path = from?.url?.pathname ?? '';
		if (path === '/races') back = { href: path + (from?.url?.search ?? ''), label: 'raceHistory' };
		else if (path.startsWith('/room/')) back = { href: path, label: 'tabFriends' };
	});

	const you = $derived(session.me?.user.id);
	const name = $derived(race ? quizName(race.quiz, race.quiz.area) : '');
	// a racer's colour, the one the room gave them: their face's corner here, their marks in the review
	const colorOf = (id: string) =>
		playerColor(race?.racers.find((r) => r.player.id === id)?.seat ?? 0);
	const clocks = $derived(race ? raceClocks(race.racers) : []);
	// someone who wasn't in it: this quiz's card in O‘rganish, set as the race was
	const raced = $derived(!!race?.racers.some((r) => r.player.id === you));
	const playHref = $derived.by(() => {
		if (!race) return '';
		const q = new URLSearchParams();
		if (race.quiz.area.slug !== COUNTRY) q.set('at', race.quiz.area.slug);
		q.set('quiz', race.quiz.id);
		if (race.quiz.topic !== 'buses' && !isMetroTopic(race.quiz.topic))
			q.set('kind', race.quiz.kind);
		q.set('size', String(race.quiz.size));
		return `/learn?${q}`;
	});

	// the page's own link, for the friends' group: the phone's share sheet, or our own
	let sharing = $state<Share | null>(null);
	async function share() {
		if (!race) return;
		const s = {
			url: `${location.origin}/race/${race.id}`,
			text: t('raceShareText', { quiz: name })
		};
		if (!(await nativeShare(s))) sharing = s;
	}
</script>

<svelte:head><title>{name || t('raceHistory')} — GeoShafaq</title></svelte:head>

<GameBar standalone />

<main class="race-page">
	<header class="head">
		<a class="back chip" href={back.href} aria-label={t(back.label)} title={t(back.label)}>
			<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
		</a>
		{#if race}
			<span class="pic">
				<PlaceInParent place={race.quiz.area.slug} trim={!isWorldArea(race.quiz.area.slug)} />
			</span>
			<div class="words">
				<h1 class="d float" use:fitWords={name}>{name}</h1>
				<p class="facts">
					{fmtDay(race.startedAt)} · {t('withPlayers', { n: race.racers.length })}
				</p>
			</div>
		{/if}
	</header>

	{#if race}
		<section class="board">
			<h2 class="section-title">{t('boardTitle')}</h2>
			<ol class="panel-list">
				{#each race.racers as r, i (r.player.id)}
					{@const mine = r.player.id === you}
					<li>
						<svelte:element
							this={mine ? 'div' : 'a'}
							class="row"
							class:me={mine}
							class:top={r.place === 1}
							href={mine ? undefined : `/u/${r.player.id}`}
						>
							<span class="place d">{r.place}</span>
							<Face player={r.player} class="ring" ring={playerColor(r.seat)}
								><em class="pc"></em></Face
							>
							<span class="name">{r.player.name}</span>
							<span class="nums">
								<span class="rights"
									><b class="d">✓ {r.rights}</b><RaceGain
										rights={r.previous ? r.rights - r.previous.rights : 0}
									/></span
								>
								<span class="time"
									>⏱ {clocks[i]}<RaceGain faster={fasterBy(r.ms, r.previous)} /></span
								>
							</span>
						</svelte:element>
					</li>
				{/each}
			</ol>
		</section>

		<button class="btn btn-chip share" onclick={share}>
			<svg viewBox="0 0 24 24" aria-hidden="true"
				><path
					d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5"
				/></svg
			>
			<span class="lbl">{t('share')}</span>
		</button>

		<RaceReview
			quiz={{ id: race.quiz.id, kind: race.quiz.kind }}
			questions={race.questions}
			racers={race.racers}
			{you}
			{colorOf}
			openMiss
		/>

		{#if you && !raced}
			<a class="btn btn-primary play" href={playHref}><span class="lbl">{t('play')}</span></a>
		{/if}
	{:else if missing}
		<div class="empty-state">
			<p>{t('challengeGone')}</p>
			<a class="btn btn-primary" href="/"><span class="lbl">{t('home')}</span></a>
		</div>
	{:else if failed}
		<div class="empty-state">
			<p>{t('err_network')}</p>
			<button class="btn btn-chip" onclick={() => load(page.params.id ?? '')}
				><span class="lbl">{t('retry')}</span></button
			>
		</div>
	{:else}
		<div class="spin"><span class="spinner"></span></div>
	{/if}
</main>

<ShareSheet share={sharing} title={t('share')} onclose={() => (sharing = null)} />

<style>
	.race-page {
		max-width: 640px;
		margin: 0 auto;
		padding: 6px 16px 48px;
		display: flex;
		flex-direction: column;
		gap: 22px;
	}

	/* the head: the round back key, then the quiz's face beside its name, as a finished game's */
	.head {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
	}
	.back {
		width: 44px;
		height: 44px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		flex: none;
		align-self: flex-start;
		transition: transform 0.1s var(--out);
	}
	.back:hover {
		background: color-mix(in srgb, var(--chip-bg), #fff 10%);
	}
	.back:active {
		transform: scale(0.92);
	}
	.back .icon {
		width: 22px;
		height: 22px;
		stroke-width: 2.8;
	}
	/* milk tiles on the ground, the place in gold, like the end of a game */
	.pic {
		width: 64px;
		height: 56px;
		flex: none;
		--pip-tile: var(--tile-a);
		--pip-on: var(--gold);
		filter: drop-shadow(0 3px 0 var(--map-shadow)) drop-shadow(0 0 8px var(--map-glow));
		animation: pop-in 0.5s var(--spring) both;
	}
	.words {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
	}
	h1 {
		display: block;
		width: 100%;
		font-size: clamp(22px, 6.4vw, 28px);
		line-height: 1.08;
		color: var(--on-ground);
		text-wrap: balance;
		transform-origin: 0 75%;
	}
	.facts {
		font-size: 14px;
		font-weight: 600;
		color: var(--on-ground-2);
	}

	/* the standings: ChallengeBoard's rows, with the right answers and the time at the right */
	.section-title {
		margin-bottom: 12px;
	}
	.panel-list > li {
		display: block;
		min-height: 0;
		padding: 0;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 64px;
		padding: 8px 16px;
		color: var(--ink);
		text-decoration: none;
		font-size: 15.5px;
		transition: background 0.15s;
	}
	a.row:hover {
		background: var(--panel-2);
	}
	a.row:active {
		background: color-mix(in srgb, var(--panel-2), var(--ink) 6%);
	}
	/* the player's own row: a soft gold, a gold bar at its edge */
	.row.me {
		background: color-mix(in srgb, var(--gold) 20%, var(--panel));
		box-shadow: inset 4px 0 0 var(--gold);
	}
	/* by night a gold tint goes olive: the panel's lighter step, the gold bar and name say it */
	:global(:root[data-theme='dark']) .row.me {
		background: var(--panel-2);
	}
	:global(:root[data-theme='dark']) .me .name {
		color: var(--gold-text);
	}
	.place {
		width: 28px;
		height: 28px;
		flex: none;
		display: grid;
		place-items: center;
		font-size: 16px;
		color: var(--ink-3);
	}
	/* the first place on a gold coin */
	.top .place {
		border-radius: 50%;
		background: linear-gradient(180deg, var(--gold-hi), var(--gold));
		box-shadow: 0 2px 0 var(--gold-lo);
		color: var(--gold-ink);
		font-size: 14px;
	}
	.board :global(.avatar) {
		width: 40px;
		height: 40px;
		font-size: 22px;
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 700;
	}
	.me .name {
		font-weight: 800;
	}
	.nums {
		flex: none;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 3px;
	}
	.rights,
	.time {
		display: flex;
		align-items: baseline;
		gap: 5px;
	}
	.rights b {
		font-size: 18px;
		line-height: 1;
		white-space: nowrap;
	}
	.time {
		font-size: 13px;
		font-weight: 700;
		color: var(--ink-3);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.share {
		align-self: flex-end;
		height: 46px;
		margin-top: -8px;
		padding: 0 18px;
		font-size: 15px;
	}

	/* someone who wasn't in the race: the one way in, this quiz's card */
	.play {
		width: 100%;
	}

	.spin {
		display: flex;
		justify-content: center;
		padding: 24px;
		color: var(--on-ground-2);
	}

	@media (min-width: 961px) {
		.race-page {
			padding: 18px 40px 64px;
		}
		.pic {
			width: 76px;
			height: 66px;
		}
		h1 {
			font-size: 32px;
		}
	}
</style>
