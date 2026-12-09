<script lang="ts">
	// A room's lobby with a quiz (P1111 3.6), where the street lobby has its picker: the quiz's
	// map, plain and zoomable as O‘rganish draws it, in the picker's pixels (the room places
	// .quiz-map, .quiz-card or .quiz-facts, and .quiz-streets in its grid). Under it the quiz's
	// card: its face and name, how many questions (‹ › through its levels), find it or name it.
	// The host changes them; a friend reads them as one quiet line. The host can go back to
	// streets: the room's map and rules wait there as they were.
	import type { QuizData } from './load.js';
	import Atlas from '#lib/maps/Atlas.svelte';
	import PlaceInParent from '#lib/maps/PlaceInParent.svelte';
	import { isWorldArea, quizParts } from '#lib/maps/area.js';
	import { api, call, ApiError, type Schemas } from '#lib/api/client.js';
	import type { RoomLink } from '#lib/room.svelte.js';
	import { t, type Key } from '#lib/i18n/index.svelte.js';
	import { showToast } from '#lib/toast.svelte.js';

	let {
		link,
		data,
		failed = false,
		onretry,
		name,
		host,
		busy = false,
		changing = $bindable(false)
	}: {
		link: RoomLink; // its state has the quiz
		data?: QuizData; // the quiz and its drawing; absent while it loads
		failed?: boolean;
		onretry?: () => void;
		name: string; // as O‘rganish names it
		host: boolean;
		busy?: boolean;
		changing?: boolean;
	} = $props();

	const locked = $derived(busy || changing);
	const quiz = $derived(link.state?.quiz);
	const card = $derived(data?.quiz.card);
	// a bus and each metro step are asked one way only: the server sets it
	const oneWay = $derived(card?.topic === 'buses' || !!data?.metro);
	const levels = $derived(card?.levels ?? []);
	const step = $derived(quiz ? levels.indexOf(quiz.size) : -1);
	const first = $derived(step <= 0);
	const last = $derived(step < 0 || step >= levels.length - 1);
	// KADASTR: the same tiles and camera as O‘rganish and the quiz.
	const parts = $derived(data ? quizParts(data.base, data.quiz) : undefined);

	async function set(next?: Schemas['RoomQuiz']) {
		const code = link.state?.code;
		if (!host || locked || !code) return;
		changing = true;
		try {
			await link.act(() =>
				call(
					api().POST('/v1/rooms/{code}/quiz', {
						params: { path: { code } },
						body: next ? { quiz: next } : {}
					})
				)
			);
		} catch (e) {
			const keys: Record<string, Key> = { network: 'err_network', not_host: 'err_not_host' };
			showToast(t((e instanceof ApiError && keys[e.code]) || 'err_other'));
		} finally {
			changing = false;
		}
	}

	// the name on one line: smaller letters before it wraps
	function fit(el: HTMLElement, _text: string) {
		function run() {
			if (!el.isConnected || !el.parentElement) return;
			el.style.fontSize = '';
			let size = parseFloat(getComputedStyle(el).fontSize);
			while (el.offsetWidth > el.parentElement.clientWidth - 4 && size > 13) {
				size -= 0.5;
				el.style.fontSize = `${size}px`;
			}
		}
		run();
		void document.fonts.ready.then(run);
		return { update: run };
	}
</script>

<div class="quiz-map">
	{#if data}
		<Atlas area={data.base} {parts} learn browse routes={data.buses?.routes} metro={data.metro} />
	{:else if failed}
		<p class="failed">
			{t('err_network')}
			<button class="chip" onclick={onretry}>{t('retry')}</button>
		</p>
	{:else}
		<span class="spinner" aria-hidden="true"></span>
	{/if}
</div>

{#if quiz && card}
	{#snippet face(on: 'ground' | 'panel')}
		<span class="face" aria-hidden="true"
			>{#if data?.metro}<PlaceInParent
					parent={card.area}
					metro={data.metro}
					{on}
				/>{:else}<PlaceInParent place={card.area} trim={!isWorldArea(card.area)} {on} />{/if}</span
		>
	{/snippet}
	{#if host}
		<section class="quiz-card panel">
			{@render face('panel')}
			<h2 class="name"><span class="d" use:fit={name}>{name}</span></h2>
			<div class="level" role="group" aria-label={t('quizLevel')}>
				<button
					class="icon-btn"
					class:end={first}
					aria-label={t('quizLevelDown')}
					disabled={locked || first}
					onclick={() => set({ ...quiz, size: levels[step - 1] })}>‹</button
				>
				<span>{t('raceQuestions', { n: quiz.size })}</span>
				<button
					class="icon-btn"
					class:end={last}
					aria-label={t('quizLevelUp')}
					disabled={locked || last}
					onclick={() => set({ ...quiz, size: levels[step + 1] })}>›</button
				>
			</div>
			<!-- a bus and a metro step are asked one way only -->
			{#if !oneWay}
				<div class="segmented">
					{#each ['find', 'name'] as const as kind (kind)}<button
							aria-pressed={quiz.kind === kind}
							disabled={locked}
							onclick={() => quiz.kind !== kind && set({ ...quiz, kind })}
							>{t(kind === 'find' ? 'quizFind' : 'quizName')}</button
						>{/each}
				</div>
			{/if}
		</section>
		<button class="link-btn quiz-streets" disabled={locked} onclick={() => set()}
			>{t('raceStreets')}</button
		>
	{:else}
		<p class="quiz-facts">
			{@render face('ground')}
			<b>{name}</b>
			<span>{t('raceQuestions', { n: quiz.size })}</span>
			{#if !oneWay}<span>{t(quiz.kind === 'find' ? 'quizFind' : 'quizName')}</span>{/if}
		</p>
	{/if}
{/if}

<style>
	/* the picker's place: the map takes the room left */
	.quiz-map {
		display: grid;
		grid-template-rows: minmax(0, 1fr);
		min-height: 0;
		min-width: 0;
	}
	.quiz-map > .spinner,
	.failed {
		place-self: center;
	}
	.failed {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		gap: 8px;
		padding: 16px;
		text-align: center;
	}
	.failed .chip {
		min-height: 36px;
		padding: 0 14px;
		border-radius: var(--r-s);
	}

	/* the host's card: the face, the name over "‹ 10 ta savol ›", find it or name it */
	.quiz-card {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: 2px 12px;
		margin-top: 6px;
		padding: 10px 12px;
	}
	.face {
		grid-row: 1 / 3;
		display: block;
		width: 58px;
		height: 50px;
	}
	.name {
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		font-size: 21px;
		line-height: 1.2;
	}
	.level {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		max-width: 220px;
	}
	.level span {
		font-weight: 650;
		color: var(--ink-2);
		white-space: nowrap;
	}
	.level button {
		width: 32px;
		height: 32px;
		font-size: 21px;
		line-height: 1;
		padding-bottom: 3px;
	}
	/* the first level's ‹ and the last's ›: still there, so the two read as a pair, dimmed */
	.level .end {
		opacity: 0.35;
	}
	.segmented {
		grid-column: 1 / -1;
		margin-top: 6px;
	}
	.segmented button {
		min-height: 32px;
	}
	.quiz-streets {
		justify-self: center;
		min-height: 38px;
		font-size: 14px;
		color: var(--on-ground-2);
	}

	/* a friend's: one quiet line of facts */
	.quiz-facts {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		gap: 2px 0;
		min-height: 40px;
		margin-top: 6px;
		color: var(--on-ground-2);
		font-weight: 600;
	}
	.quiz-facts .face {
		width: 34px;
		height: 30px;
		margin-right: 8px;
	}
	.quiz-facts b {
		color: var(--on-ground);
	}
	.quiz-facts > :not(.face) + :not(.face)::before {
		content: '·';
		margin-inline: 6px;
	}

	@media (max-width: 960px) {
		.quiz-map {
			margin-inline: -10px;
		}
	}
	@media (max-height: 700px) and (max-width: 960px) {
		.quiz-card {
			margin-top: 2px;
			padding: 8px 10px;
		}
		.face {
			width: 48px;
			height: 42px;
		}
		.segmented {
			margin-top: 4px;
		}
		.segmented button {
			min-height: 30px;
		}
		.quiz-streets {
			min-height: 32px;
		}
	}
	@media (max-height: 559px) {
		.quiz-map {
			grid-template-rows: minmax(200px, 1fr);
			min-height: min-content;
		}
	}
	@media (min-width: 961px) {
		.quiz-card {
			margin-top: 14px;
		}
		.quiz-streets,
		.quiz-facts {
			justify-self: start;
			justify-content: flex-start;
		}
	}
</style>
