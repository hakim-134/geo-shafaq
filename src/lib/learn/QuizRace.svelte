<script lang="ts">
	// A room's race at its quiz (P1111 3.6), from the host's "Boshlash" to the room's podium:
	// 3, 2, 1, "Ketdik!" over the quiz's map, then the quiz as a Sinov on the room's questions,
	// the other racers' faces under the question filling up as they go. Done, my result and
	// everyone's progress until the last one finishes; a player who came after the start
	// watches the same progress. The server judges and keeps the time.
	import Face from '#lib/components/Face.svelte';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { flip } from 'svelte/animate';
	import { api, call, ApiError } from '#lib/api/client.js';
	import type { RoomLink } from '#lib/room.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { beep, unlockAudio } from '#lib/sfx.svelte.js';
	import { showToast } from '#lib/toast.svelte.js';
	import Atlas from '#lib/maps/Atlas.svelte';
	import { loadArea, quizParts } from '#lib/maps/area.js';
	import { isMetroTopic, metroKind } from '#lib/maps/metro.js';
	import type { QuizData } from './load.js';
	import MahallaCredit from '#lib/maps/MahallaCredit.svelte'; // KADASTR: race map attribution.
	import { raceClock } from './race-clock.js';
	import { raceQueue } from './race-queue.js';
	import QuizSession from './QuizSession.svelte';

	let {
		link,
		data,
		failed,
		onretry,
		colorOf,
		onmenu
	}: {
		link: RoomLink; // the room; link.state has phase 'playing', quiz and race set
		data?: QuizData;
		failed: boolean;
		onretry: () => void;
		colorOf: (id: string) => string; // a player's colour, as the room draws it
		onmenu: () => void; // opens the room's menu sheet (Xonadan chiqish)
	} = $props();

	const st = $derived(link.state);
	const race = $derived(st?.race);
	const questions = $derived(race?.questions ?? []);
	const runs = $derived(race?.runs ?? []);
	const mine = $derived(runs.find((r) => r.player === st?.you));
	const byId = $derived(Object.fromEntries((st?.players ?? []).map((p) => [p.id, p])));
	// the others under the question, in the room's order, so a face stays where it was
	const others = $derived(
		(st?.players ?? []).flatMap((p) => {
			const run = p.id !== st?.you && runs.find((r) => r.player === p.id);
			return run ? [{ p, run }] : [];
		})
	);
	// one row always fits a 360 px phone: the question's column there is 232 px (a laptop has
	// the room for bigger faces)
	const fit = $derived(
		Math.min(28, Math.floor((232 - 4 * (others.length - 1)) / Math.max(1, others.length)))
	);
	const done = (run: { answered: number }) => (run.answered / (questions.length || 1)) * 100;

	// ---------- the quiz ----------
	const parts = $derived(data && quizParts(data.base, data.quiz));
	let boardHeight = $state(0);

	// ---------- 3, 2, 1, Ketdik! ----------
	// timed from the server's startsInMs as each state brings it; a state arrives after it was
	// sent, so this phone never starts before the server does
	const startsIn = untrack(() => link.state?.race?.startsInMs ?? 0);
	let goAt = performance.now() + startsIn;
	let beat = $state(Math.ceil(startsIn / 1000));
	let started = $state(startsIn <= 0);
	let go = $state(false);
	// Two-step questions also need the first item's district or continent drawing.
	// Start its cached map requests during the countdown, once the questions are known.
	const firstPart = $derived(
		!started && mine && data?.quiz.card.steps === 2
			? data.quiz.items.find((item) => item.id === questions[mine.answered])?.part
			: undefined
	);
	$effect(() => {
		if (firstPart) loadArea(firstPart).catch(() => {}); // QuizSession retries when the question opens.
	});
	$effect(() => {
		const ms = link.state?.race?.startsInMs;
		if (ms != null && !untrack(() => started)) goAt = performance.now() + ms;
	});
	onMount(() => {
		unlockAudio();
		if (!mine) started = true; // came after the start: no countdown
		if (started) return;
		beep(587, 0.13);
		let goTimer: ReturnType<typeof setTimeout> | undefined;
		const tick = setInterval(() => {
			const left = goAt - performance.now();
			const b = Math.max(0, Math.ceil(left / 1000));
			if (b < beat) {
				if (b) beep(587, 0.13);
				else beep(1175, 0.45);
			}
			beat = b;
			if (left > 0) return;
			clearInterval(tick);
			started = go = true;
			goTimer = setTimeout(() => (go = false), 900);
		}, 40);
		return () => {
			clearInterval(tick);
			clearTimeout(goTimer);
		};
	});

	// ---------- my answers ----------
	// a page reloaded after the last answer finds the run done
	let finished = $state(untrack(() => !!mine?.done));
	let quizSession = $state<ReturnType<typeof QuizSession>>();
	export function position() {
		if (!mine || finished) return 'result' as const;
		return quizSession?.questionNumber() || mine.answered + 1;
	}
	let rights = $state(0);
	const raceId = untrack(() => link.state!.race!.id);
	const roomCode = untrack(() => link.state!.code);
	const sameRacePlaying = () => link.state?.phase === 'playing' && link.state.race?.id === raceId;
	const queue = raceQueue(
		raceId,
		async (body) => {
			try {
				await link.act(() =>
					call(
						api().POST('/v1/rooms/{code}/answers', {
							params: { path: { code: roomCode } },
							body
						})
					)
				);
			} catch (e) {
				// The socket may still show the old race. Check which race rejected the answer
				// before retrying a wrong_phase from the server's countdown.
				if (e instanceof ApiError && e.code === 'wrong_phase' && sameRacePlaying())
					await link.load();
				throw e;
			}
		},
		(e) => {
			const code = e instanceof ApiError ? e.code : '';
			// no racer of it, or out of order: it never will go through
			if (code === 'no_room' || code === 'not_in_room' || code === 'bad_input') return false;
			// over (the podium is coming), or still counting down on the server: again while it's on
			if (code === 'wrong_phase') return sameRacePlaying();
			showToast(t('err_network'));
			return true;
		},
		700
	);
	onDestroy(() => queue.stop());
	// my result: the server's once it has my last answer
	const result = $derived(
		mine?.done ? { rights: mine.rights, ms: mine.ms } : { rights, ms: undefined }
	);
</script>

{#snippet menuKey()}
	<button class="cap menu" onclick={onmenu} aria-label={t('menu')}>
		<svg viewBox="0 0 24 24" class="icon"><path d="M4.5 7h15M4.5 12h15M4.5 17h15" /></svg>
	</button>
{/snippet}

<!-- the others under the question: a face ringed by its progress, its rights beneath -->
{#snippet racers()}
	{#if others.length}
		<ul class="racers" style:--fit="{fit}px">
			{#each others as { p, run } (run.player)}
				<li class:gone={p.left} title={p.name}>
					<span class="coin" style:--ring={colorOf(run.player)}>
						<svg viewBox="0 0 36 36" aria-hidden="true">
							<circle cx="18" cy="18" r="16" pathLength="100" />
							<circle
								class="arc"
								cx="18"
								cy="18"
								r="16"
								pathLength="100"
								style:stroke-dasharray="{done(run)} 100"
							/>
						</svg>
						<Face player={p} />
						{#if run.done}<i>🏁</i>{/if}
					</span>
					<small class="d">✓{run.rights}</small>
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

{#if race}
	{#if started && !finished && mine && data}
		<QuizSession
			bind:this={quizSession}
			quiz={data.quiz}
			base={data.base}
			buses={data.buses}
			metro={data.metro}
			mode="test"
			kind={isMetroTopic(data.quiz.card.topic)
				? metroKind(data.quiz.card.topic)
				: data.buses
					? 'name'
					: (st?.quiz?.kind ?? 'find')}
			size={questions.length}
			race={{
				questions,
				answered: mine.answered,
				rights: mine.rights,
				onanswer: (n, pick) => queue.push({ n, pick }),
				ondone: (n) => {
					rights = n;
					finished = true;
				},
				onmenu
			}}
			below={racers}
		/>
	{:else}
		<main class="ground">
			{#if data}
				<Atlas
					area={data.base}
					{parts}
					metro={data.metro}
					names={!!data.buses}
					foot={boardHeight ? boardHeight + 24 : 24}
				/>
			{/if}
			<!-- KADASTR: above the board, opposite the menu. -->
			{#if data?.base.credit}<div class="credit"><MahallaCredit /></div>{/if}
			{@render menuKey()}
			{#if mine && !started}
				<div class="count" aria-live="assertive">
					{#key beat}<b class="d float beat">{beat}</b>{/key}
					<span class="cap questions">{t('raceQuestions', { n: questions.length })}</span>
				</div>
			{:else if mine && failed}
				<div class="count">
					<p class="cap questions">
						{t('err_network')}
						<button class="chip" onclick={onretry}>{t('retry')}</button>
					</p>
				</div>
			{:else if mine && !finished}
				<div class="count"><p class="cap questions">{t('waitABit')}</p></div>
			{:else}
				<!-- done, or came after the start: everyone's progress, live -->
				<section class="panel board" bind:clientHeight={boardHeight}>
					{#if mine}
						<h1 class="d">{t('raceRights', { n: result.rights, m: questions.length })}</h1>
						<p class="d time" class:hidden={result.ms == null}>
							⏱ {raceClock(result.ms ?? 0)}
						</p>
						<p class="wait"><span class="spinner"></span>{t('raceWaiting')}</p>
					{:else}<p class="wait">{t('raceLate')}</p>{/if}
					<ol class="rows">
						{#each runs as run (run.player)}
							{@const p = byId[run.player]}
							<li
								animate:flip={{ duration: 350 }}
								class:me={run.player === st?.you}
								class:gone={p?.left}
							>
								<Face player={p} />
								<span class="who">
									<span class="name">{p?.name ?? '—'}</span>
									<span class="bar"
										><i style:width="{done(run)}%" style:background={colorOf(run.player)}></i></span
									>
								</span>
								<b class="d">✓ {run.rights}</b>
								<span class="flag">{run.done ? '🏁' : ''}</span>
							</li>
						{/each}
					</ol>
				</section>
			{/if}
		</main>
	{/if}
	{#if go && mine}<div class="go" aria-live="polite"><b class="d float">{t('raceGo')}</b></div>{/if}
{/if}

<style>
	.ground {
		position: relative;
		height: 100dvh;
		width: 100%;
		overflow: hidden;
	}
	/* KADASTR: keep the source in the free corner on countdown and waiting screens. */
	.credit {
		position: absolute;
		top: max(12px, env(safe-area-inset-top));
		right: max(12px, env(safe-area-inset-right));
		max-width: calc(100% - 80px - env(safe-area-inset-right));
		text-align: right;
	}
	.menu {
		position: absolute;
		top: max(12px, env(safe-area-inset-top));
		left: 12px;
		display: grid;
		place-items: center;
		min-width: 42px;
		min-height: 40px;
		padding: 4px 9px;
		border: none;
		border-radius: 999px;
	}

	/* 3, 2, 1: big leaning numbers popping in over the map */
	.count {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 18px;
		pointer-events: none;
	}
	.count > :global(*) {
		pointer-events: auto;
	}
	.beat {
		font-size: clamp(110px, 32vw, 170px);
		line-height: 1;
		color: var(--on-ground);
		animation: beat 0.9s var(--spring) both;
	}
	.questions {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 16px;
		border-radius: 999px;
		font-weight: 750;
	}
	.questions .chip {
		padding: 4px 12px;
		border-radius: 999px;
	}
	@keyframes beat {
		0% {
			transform: var(--lean) scale(1.9);
			opacity: 0;
		}
		35% {
			transform: var(--lean) scale(0.94);
			opacity: 1;
		}
		70% {
			transform: var(--lean) scale(1);
			opacity: 1;
		}
		100% {
			transform: var(--lean) scale(0.86);
			opacity: 0.25;
		}
	}
	/* Ketdik! over the first question, gone in a moment */
	.go {
		position: fixed;
		inset: 0;
		display: grid;
		place-items: center;
		pointer-events: none;
		z-index: 5;
	}
	.go b {
		font-size: clamp(56px, 17vw, 96px);
		color: var(--gold-text);
		animation: go 0.9s var(--out) both;
	}
	@keyframes go {
		0% {
			transform: var(--lean) scale(0.5);
			opacity: 0;
		}
		25% {
			transform: var(--lean) scale(1.08);
			opacity: 1;
		}
		60% {
			transform: var(--lean) scale(1);
			opacity: 1;
		}
		100% {
			transform: var(--lean) scale(1.3);
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.beat,
		.go b {
			animation: none;
		}
	}

	/* the others under the question */
	.racers {
		--coin: var(--fit);
		list-style: none;
		display: flex;
		justify-content: center;
		gap: 4px;
		width: 100%;
		pointer-events: none;
	}
	.racers li {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		width: var(--coin);
		transition: opacity 0.3s;
	}
	.racers li.gone {
		opacity: 0.45;
	}
	.coin {
		position: relative;
		display: grid;
		place-items: center;
		width: var(--coin);
		height: var(--coin);
		border-radius: 50%;
		background: var(--cap-bg);
	}
	.coin svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		transform: rotate(-90deg);
		fill: none;
		stroke-width: 4;
	}
	.coin circle {
		stroke: var(--cap-line);
	}
	.coin .arc {
		stroke: var(--ring);
		transition: stroke-dasharray 0.45s var(--out);
	}
	.coin :global(.avatar) {
		width: calc(var(--coin) - 8px);
		height: calc(var(--coin) - 8px);
		font-size: calc(var(--coin) * 0.46);
	}
	.coin i {
		position: absolute;
		top: -6px;
		right: -6px;
		font-size: calc(var(--coin) * 0.45);
		font-style: normal;
		line-height: 1;
	}
	.racers small {
		padding: 1px 5px;
		border-radius: 6px;
		background: var(--cap-bg);
		color: var(--cap-ink);
		font-size: 10px;
		line-height: 1.2;
		white-space: nowrap;
	}
	@media (min-width: 961px) {
		.racers {
			--coin: 40px;
		}
		.racers small {
			font-size: 14px;
		}
	}

	/* done, or late: my result and everyone's progress, over the map */
	.board {
		position: absolute;
		left: 0;
		right: 0;
		bottom: max(12px, env(safe-area-inset-bottom));
		margin-inline: auto;
		width: min(460px, calc(100% - 24px));
		max-height: calc(100dvh - 120px);
		display: flex;
		flex-direction: column;
		gap: 8px;
		text-align: center;
		color: var(--ink);
		animation: pop-in 0.4s var(--out) both;
	}
	.board h1 {
		font-size: 32px;
		align-self: center;
	}
	.time {
		align-self: center;
		font-size: 20px;
		color: var(--ink-2);
	}
	.time.hidden {
		visibility: hidden;
	}
	.wait {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		color: var(--ink-2);
		font-weight: 650;
	}
	.rows {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-height: 0;
		overflow-y: auto;
		text-align: start;
	}
	.rows li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 7px 10px 7px 8px;
		border-radius: var(--r-s);
		background: var(--panel-2);
		font-size: 15px;
	}
	.rows li.me {
		box-shadow: inset 0 0 0 2px var(--link);
	}
	.rows li.gone {
		opacity: 0.5;
	}
	.rows :global(.avatar) {
		width: 30px;
		height: 30px;
		font-size: 17px;
		background: var(--panel);
	}
	.who {
		flex: 1;
		min-width: 0;
		display: grid;
		gap: 4px;
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 700;
	}
	.bar {
		height: 6px;
		border-radius: 3px;
		background: var(--panel-line);
		overflow: hidden;
	}
	.bar i {
		display: block;
		height: 100%;
		border-radius: 3px;
		transition: width 0.45s var(--out);
	}
	.rows b {
		min-width: 40px;
		text-align: right;
		font-size: 17px;
	}
	.flag {
		width: 20px;
		text-align: center;
	}
</style>
