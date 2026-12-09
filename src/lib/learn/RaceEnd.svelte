<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { api, call } from '#lib/api/client.js';
	import type { RoomLink } from '#lib/room.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { nativeShare, type Share } from '#lib/game/share.js';
	import ShareSheet from '#lib/components/ShareSheet.svelte';
	import RoomEndLayout from '#lib/game/RoomEndLayout.svelte';
	import Podium from '#lib/game/Podium.svelte';
	import PlaceInParent from '#lib/maps/PlaceInParent.svelte';
	import { isWorldArea } from '#lib/maps/area.js';
	import RaceReview, { type ReviewRacer } from './RaceReview.svelte';
	import type { QuizData } from './load.js';
	import { quizName } from './name.js';

	let {
		link,
		loadQuiz,
		colorOf,
		onrename,
		endActions,
		roomMenu,
		inviteIcon,
		copied,
		oninvite,
		busy = $bindable(false),
		onerror
	}: {
		link: RoomLink;
		loadQuiz: (id: string) => Promise<QuizData>;
		colorOf: (id: string) => string;
		onrename?: () => void;
		endActions: Snippet<[Snippet]>;
		roomMenu: Snippet<[Snippet<[() => void]>]>;
		inviteIcon: Snippet;
		copied: boolean;
		oninvite: (title: string) => void;
		busy?: boolean;
		onerror: (e: unknown) => void;
	} = $props();
	const st = $derived(link.state!);
	const race = $derived(st.race!);
	const quiz = $derived(st.quiz!);
	const players = $derived(new Map(st.players.map((p) => [p.id, p])));
	// Runs already have podium order. Both the podium and review omit absent players.
	const racers = $derived(
		race.runs.flatMap((run) => {
			const player = players.get(run.player);
			return player ? [{ run, player }] : [];
		})
	);
	const standings = $derived(racers.map(({ run, player }) => ({ ...player, total: run.rights })));
	const timeOf = (id: string) => race.runs.find((r) => r.player === id)?.ms ?? 0;
	const previousOf = (id: string) => race.runs.find((r) => r.player === id)?.previous;
	const reviewRacers = $derived<ReviewRacer[]>(
		racers.map(({ run, player }) => ({
			player,
			rights: run.rights,
			ms: run.ms,
			picks: run.picks ?? [],
			times: run.times ?? []
		}))
	);

	// A direct visit to the podium may be the first time this room loads its quiz.
	let quizData = $state.raw<QuizData>();
	onMount(() => {
		loadQuiz(quiz.id).then((d) => (quizData = d), onerror);
	});
	const quizTitle = $derived(quizData ? quizName(quizData.quiz.card, quizData.base) : '');
	let sharing = $state<Share | null>(null);
	// a finished race's link, to talk it over afterwards: who went wrong where
	async function shareRace() {
		const share = {
			url: `${location.origin}/race/${race.id}`,
			text: t('raceShareText', { quiz: quizTitle })
		};
		if (!(await nativeShare(share))) sharing = share;
	}

	// a race's end: the host takes the room back to its streets (its map and rules kept)
	async function toStreets() {
		if (busy) return;
		busy = true;
		try {
			await link.act(() =>
				call(api().POST('/v1/rooms/{code}/quiz', { params: { path: { code: st.code } }, body: {} }))
			);
		} catch (e) {
			onerror(e);
		} finally {
			busy = false;
		}
	}
</script>

<RoomEndLayout race>
	{#snippet body()}
		<p class="race-quiz">
			{#if quizData}<span class="race-face" aria-hidden="true"
					>{#if quizData.metro}<PlaceInParent
							parent={quizData.quiz.card.area}
							metro={quizData.metro}
						/>{:else}<PlaceInParent
							place={quizData.quiz.card.area}
							trim={!isWorldArea(quizData.quiz.card.area)}
						/>{/if}</span
				><b>{quizTitle}</b>{/if}
			<span>{t('raceQuestions', { n: quiz.size })}</span>
		</p>
		<Podium {standings} you={st.you ?? ''} {colorOf} {timeOf} {previousOf} {onrename} />
	{/snippet}
	{#snippet side()}
		<RaceReview
			{quiz}
			questions={race.questions}
			racers={reviewRacers}
			you={st.you}
			{colorOf}
			onshare={shareRace}
		/>
	{/snippet}
	{#snippet actions()}
		{#snippet inviteKey()}
			<button class="btn btn-chip share-btn" onclick={() => oninvite(quizTitle)}>
				{@render inviteIcon()}
				{copied ? t('linkCopied') : t('challengeFriend')}
			</button>
		{/snippet}
		{@render endActions(inviteKey)}
	{/snippet}
</RoomEndLayout>

{#snippet items(close: () => void)}
	<button
		onclick={() => {
			close();
			shareRace();
		}}
	>
		<span class="tile" aria-hidden="true"
			><svg viewBox="0 0 24 24"
				><path
					d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5"
				/></svg
			></span
		>
		{t('share')}
	</button>
	{#if st.joined && st.host === st.you}
		<button
			onclick={() => {
				close();
				toStreets();
			}}
		>
			<span class="tile" aria-hidden="true"
				><svg viewBox="0 0 24 24"
					><path d="M12 21s6.5-6.5 6.5-11a6.5 6.5 0 1 0-13 0C5.5 14.5 12 21 12 21z" /><circle
						cx="12"
						cy="10"
						r="2.2"
					/></svg
				></span
			>
			{t('raceStreets')}
		</button>
	{/if}
{/snippet}
{@render roomMenu(items)}
<ShareSheet share={sharing} title={t('share')} onclose={() => (sharing = null)} />

<style>
	/* a race's end: over the podium the quiz's face and name and how many questions; on a laptop
	   the podium and the next step stand centred */
	.race-quiz {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 0;
		font-size: 14px;
		font-weight: 600;
		color: var(--on-ground-2);
	}
	.race-quiz b {
		color: var(--on-ground);
	}
	.race-quiz b + span::before {
		content: '·';
		margin-inline: 6px;
	}
	.race-face {
		width: 38px;
		height: 32px;
		margin-right: 8px;
	}
</style>
