<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { onDestroy, untrack } from 'svelte';
	import GameBar from '#lib/components/GameBar.svelte';
	import { api, call, type Schemas } from '#lib/api/client.js';
	import { ensureSession, session } from '#lib/session.svelte.js';
	import { t, tx } from '#lib/i18n/index.svelte.js';
	import { load, save } from '#lib/storage.js';
	import { COUNTRY } from '#lib/maps/picks.js';
	import Atlas from '#lib/maps/Atlas.svelte';
	import { getQuiz } from '#lib/learn/save.js';
	import { shades, bestScore } from '#lib/learn/progress.js';
	import { quizName } from '#lib/learn/name.js';
	import { CITY, quizParts, cadastreTopic, loadArea, type Area } from '#lib/maps/area.js';
	import {
		isMetroTopic,
		metroKind,
		metroKnown,
		metroMap,
		metroTopics,
		openingStep,
		stationInfo,
		type MetroMap
	} from '#lib/maps/metro.js';
	import PlaceInParent from '#lib/maps/PlaceInParent.svelte';
	import { busMap, type BusMap } from '#lib/maps/buses.js';

	let topic = $state(load('learn_topic', 'regions') === 'districts' ? 'districts' : 'regions');
	const topics = ['countries', 'flags', 'capitals'] as const;
	type WorldTopic = (typeof topics)[number];
	const savedTopic = load('learn_world_topic', 'countries');
	let worldTopic = $state<WorldTopic>(topics.find((topic) => topic === savedTopic) ?? 'countries');
	let kind = $state(load('learn_kind', 'find') === 'name' ? 'name' : 'find');
	const savedCity = load('learn_city_topic', 'districts');
	let cityTopic = $state(savedCity === 'buses' || savedCity === 'metro' ? savedCity : 'districts');
	let metroChoice = $state('');
	let catalog = $state.raw<Schemas['QuizCard'][]>([]);
	let area = $state.raw<Area>(),
		quiz = $state.raw<Schemas['Quiz']>(),
		buses = $state.raw<BusMap>(),
		metro = $state.raw<MetroMap>();
	let size = $state(0),
		retry = $state(0),
		failed = $state(false),
		catalogError = $state(false);
	let peek = $state(''),
		timer: ReturnType<typeof setTimeout>;
	onDestroy(() => clearTimeout(timer));
	const at = $derived(page.url.searchParams.get('at'));
	// KADASTR: a district's mahalla card and, where it has one, its mavze card.
	let mahallaChoice = $state(load('learn_mahalla_quiz', ''));
	const mahallaCards = $derived(catalog.filter((c) => c.topic === 'mahallas'));
	const enter = $derived(mahallaCards.map((c) => c.area));
	const sets = $derived([
		...mahallaCards.filter((c) => c.area === at),
		...catalog.filter((c) => c.area === at && c.topic === 'mavzes')
	]);
	const busCard = $derived(catalog.find((c) => c.area === at && c.topic === 'buses'));
	const metroCards = $derived(
		metroTopics.flatMap((topic) => catalog.filter((c) => c.area === at && c.topic === topic))
	);
	const cityTopics = $derived([
		'districts',
		...(busCard ? ['buses' as const] : []),
		...(metroCards.length ? ['metro' as const] : [])
	] as const);
	const metroCard = $derived(
		metroCards.find((c) => c.id === metroChoice) ?? openingStep(metroCards)
	);
	const card = $derived(
		catalog.find((c) => c.area === at && c.topic === worldTopic) ??
			sets.find((c) => c.id === mahallaChoice) ??
			sets[0] ??
			(cityTopic === 'metro' ? metroCard : cityTopic === 'buses' ? busCard : undefined) ??
			catalog.find((c) => c.area === at && c.topic === 'districts') ??
			catalog.find((c) => c.id === 'uz-' + topic)
	);
	$effect(() => {
		void session.version;
		void retry;
		let live = true;
		catalog = [];
		catalogError = false;
		ensureSession()
			.then(() => call(api().GET('/v1/learn')))
			.then(
				(list) => {
					if (live) catalog = list.quizzes;
				},
				() => {
					if (live) catalogError = true;
				}
			);
		return () => {
			live = false;
		};
	});
	$effect(() => {
		const c = card;
		if (!c) {
			quiz = undefined;
			return;
		}
		let live = true;
		failed = false;
		// KADASTR: each district card loads its own drawing.
		Promise.all([
			loadArea(c.area, true, cadastreTopic(c.topic)),
			getQuiz(c.id),
			c.topic === 'buses' ? busMap(c.area) : undefined,
			isMetroTopic(c.topic) ? metroMap(c.area) : undefined
		]).then(
			([a, q, b, m]) => {
				if (live) {
					peek = '';
					area = a;
					quiz = q;
					buses = b;
					metro = m;
					// a shared link's level, when the link is for this card
					const linked = untrack(() => page.url.searchParams);
					const asked = Number(linked.get('size'));
					size =
						linked.get('quiz') === q.card.id && q.card.levels.includes(asked)
							? asked
							: q.card.levels[q.card.level];
				}
			},
			() => {
				if (live) failed = true;
			}
		);
		return () => {
			live = false;
		};
	});
	// The link carries the card as it is set (the owner, 2026-12-07: "easy to share"): its quiz
	// (the switch: Viloyatlar | Barcha tumanlar, Tumanlar | Avtobuslar, Mahallalar | Mavzelar,
	// Davlatlar | Bayroqlar | Poytaxtlar), find or name, and the level. A link opened here sets
	// the switches once; every change after it writes the link again (its own writes are not
	// read back, so a quick tap is never undone by a write still on its way).
	let written = '';
	$effect(() => {
		if (page.url.search === written) return;
		const linked = page.url.searchParams;
		const c = catalog.find((c) => c.id === linked.get('quiz'));
		const k = linked.get('kind');
		if (k === 'find' || k === 'name') kind = k;
		if (!c || c.area !== (at ?? COUNTRY)) return;
		if (c.id === 'uz-regions' || c.id === 'uz-districts')
			topic = c.id === 'uz-regions' ? 'regions' : 'districts';
		else if (c.topic === 'countries' || c.topic === 'flags' || c.topic === 'capitals')
			worldTopic = c.topic;
		else if (isMetroTopic(c.topic)) {
			cityTopic = 'metro';
			metroChoice = c.id;
			const n = Number(linked.get('size'));
			if (c.levels.includes(n) && untrack(() => quiz?.card.id) === c.id) size = n;
		} else if (c.topic === 'buses') cityTopic = 'buses';
		else if (c.topic === 'districts' && c.area === CITY) cityTopic = 'districts';
		else if (c.topic === 'mahallas' || c.topic === 'mavzes') mahallaChoice = c.id; // KADASTR
	});
	$effect(() => {
		const q = quiz;
		if (!q || q.card.id !== card?.id || !size) return;
		const next = new URL(page.url.href);
		for (const key of ['quiz', 'kind', 'size']) next.searchParams.delete(key);
		next.searchParams.set('quiz', q.card.id);
		if (q.card.topic !== 'buses' && !isMetroTopic(q.card.topic))
			next.searchParams.set('kind', kind);
		next.searchParams.set('size', String(size));
		if (next.search === page.url.search) return;
		written = next.search;
		void goto(next, { replace: true, reset: false });
	});
	// KADASTR: use the same tiles and camera here as in the quiz.
	const parts = $derived(area && quiz ? quizParts(area, quiz) : undefined);
	const activeWorldTopic = $derived(topics.find((topic) => topic === quiz?.card.topic));
	const best = $derived(quiz?.card.bests.find((b) => b.size === size));
	const step = $derived(quiz ? quiz.card.levels.indexOf(size) : -1);
	const stepKnown = $derived(!!quiz && quiz.items.slice(0, size).every((i) => i.known));
	const stepIndex = $derived(metroCards.findIndex((c) => c.id === quiz?.card.id));
	function explore(slug?: string) {
		if (slug === CITY) metroChoice = '';
		const url = new URL(page.url.href);
		if (slug && slug !== COUNTRY) url.searchParams.set('at', slug);
		else url.searchParams.delete('at');
		void goto(url, { replace: true, reset: false });
	}
	function tap(slug: string) {
		clearTimeout(timer);
		peek = slug;
		if (!peek || station) return;
		// KADASTR: allow time to read both names.
		timer = setTimeout(() => (peek = ''), captionHint ? 4000 : 2000);
	}
	// The world: on "Bayroqlar" a tapped country shows its flag, on "Poytaxtlar" its capital.
	const peeked = $derived(quiz?.items.find((i) => (i.place ?? i.id) === peek));
	const captionFlag = $derived(quiz?.card.topic === 'flags' ? peeked?.flag : undefined);
	const captionHint = $derived(
		quiz?.card.topic === 'capitals' && peeked?.capital
			? t('quizCapital', { name: tx(peeked.capital) })
			: tx(area?.hints?.[peek]) // KADASTR: the tapped shape’s bridge.
	);
	const station = $derived(stationInfo(metro, peek));
	const transfer = $derived(
		metro?.meetings.find((pair) => pair.includes(peek))?.find((slug) => slug !== peek)
	);
	const pairedStation = $derived(transfer ? stationInfo(metro, transfer)?.station : undefined);
	// KADASTR: a city district still awaiting borders shows its usual name bubble with the notice.
	const caption = $derived(
		station
			? `${tx(station.station.name)} · ${tx(station.line.name)}${pairedStation ? ` ↔ ${tx(pairedStation.name)}` : ''}`
			: metro
				? ''
				: area?.slug === CITY && peek && !enter.includes(peek)
					? t('mahallasSoon', { place: tx(area.names[peek]) })
					: tx(area?.names[peek])
	);
	const bus = $derived(quiz?.card.topic === 'buses');
	const url = (mode: string) =>
		`/learn/${quiz?.card.id}?mode=${mode}${metro ? '' : '&kind=' + (bus ? 'name' : kind)}&size=${size}`;
	// "Do‘stlar bilan" (P1111 3.6): the Do‘stlar tab opens the room on this quiz, as it is set here;
	// a bus and each metro step are asked one way
	const friendsKind = $derived(
		quiz && isMetroTopic(quiz.card.topic) ? metroKind(quiz.card.topic) : bus ? 'name' : kind
	);
	const friends = $derived(`/friends?quiz=${quiz?.card.id}&size=${size}&kind=${friendsKind}`);
</script>

<svelte:head><title>{t('tabLearn')} · GeoShafaq</title></svelte:head>
<div class="map-page learn">
	<GameBar />
	<main>
		<div class="atlas">
			<!-- KADASTR: enter only districts with mahalla cards. -->
			{#if area}<Atlas
					{area}
					{enter}
					{parts}
					learn
					browse
					onpick={quiz ? tap : undefined}
					onnavigate={quiz ? explore : undefined}
					colors={quiz ? shades(quiz.items, quiz.card.steps === 2) : {}}
					routes={bus ? buses?.routes : undefined}
					goldRoutes={bus ? quiz?.items.filter((i) => i.known).map((i) => i.id) : undefined}
					{metro}
					metroActive={station?.station.slug}
					metroReveal={!!station}
					knownStations={metro ? metroKnown(metro, quiz?.items ?? []) : undefined}
					selected={peek}
					{caption}
					{captionHint}
					{captionFlag}
				/>{/if}
		</div>
		<div class="side">
			{#if failed || catalogError}<p class="cap">
					{t('err_network')} <button class="chip" onclick={() => retry++}>{t('retry')}</button>
				</p>
			{:else if quiz && area}
				<!-- data-fold: the wide map, zoomed in on a phone, keeps the learn and test actions -->
				<section
					class="panel card"
					data-fold
					inert={card?.id !== quiz.card.id}
					aria-busy={card?.id !== quiz.card.id}
				>
					{#if area.slug === COUNTRY}<div class="segmented">
							{#each ['regions', 'districts'] as v}<button
									aria-pressed={topic === v}
									onclick={() => {
										topic = v;
										save('learn_topic', v);
									}}>{t(v === 'regions' ? 'quizRegions' : 'quizAll')}</button
								>{/each}
						</div>
					{:else if activeWorldTopic}
						<div class="segmented">
							{#each topics as topic}
								<button
									aria-pressed={quiz.card.topic === topic}
									onclick={() => {
										worldTopic = topic;
										save('learn_world_topic', topic);
									}}>{t(topic)}</button
								>
							{/each}
						</div>
						<h1 class="d">{quizName(quiz.card, area)}</h1>
					{:else if area.credit}
						<!-- KADASTR: switch between district quizzes in place. -->
						{#if sets.length > 1}
							<div class="segmented">
								{#each sets as c (c.id)}
									<button
										aria-pressed={quiz.card.id === c.id}
										onclick={() => {
											mahallaChoice = c.id;
											save('learn_mahalla_quiz', c.id);
										}}>{t(c.topic === 'mavzes' ? 'mavzes' : 'mahallas')}</button
									>
								{/each}
							</div>
						{/if}
						<h1 class="d">{quizName(quiz.card, area)}</h1>
					{:else}
						{#if area.slug === CITY && cityTopics.length > 1}<div class="segmented">
								{#each cityTopics as v}<button
										aria-pressed={v === 'metro' ? !!metro : quiz.card.topic === v}
										onclick={() => {
											if (v === 'metro' && cityTopic !== v) metroChoice = '';
											cityTopic = v;
											save('learn_city_topic', v);
										}}>{t(v)}</button
									>{/each}
							</div>{/if}
						{#if metro}
							<div class="metro-steps">
								<div class="step-title">
									<button
										class="icon-btn"
										disabled={stepIndex <= 0}
										aria-label={t('prevMetroStep')}
										onclick={() => (metroChoice = metroCards[stepIndex - 1].id)}>‹</button
									>
									<h1 class="d">
										<span class="metro-face"
											><PlaceInParent parent={area.slug} {metro} on="panel" /></span
										>{quizName(quiz.card, area)}
									</h1>
									<button
										class="icon-btn"
										disabled={stepIndex >= metroCards.length - 1}
										aria-label={t('nextMetroStep')}
										onclick={() => (metroChoice = metroCards[stepIndex + 1].id)}>›</button
									>
								</div>
								<div class="step-dots" aria-hidden="true">
									{#each metroCards as c, i (c.id)}<span
											class:passed={c.known === c.count}
											class:current={i === stepIndex}
										></span>{/each}
								</div>
							</div>
						{:else}<h1 class="d">{quizName(quiz.card, area)}</h1>{/if}
					{/if}
					<!-- the quiz with friends: a small key beside what you know, so the card keeps its
					     height and the green keys stay the ones to press -->
					<div class="known">
						<p>
							{t('quizKnown', {
								n: quiz.card.known,
								m: quiz.card.count
							})}{#if quiz.card.known === quiz.card.count}{' '}<small>· {t('quizAllKnown')}</small
								>{/if}
						</p>
						<progress
							aria-label={t('quizKnown', { n: quiz.card.known, m: quiz.card.count })}
							value={quiz.card.known}
							max={quiz.card.count}
						></progress>
						<a class="friends" href={friends}>
							<svg viewBox="0 0 24 24" class="icon" aria-hidden="true">
								<circle cx="9" cy="8" r="3.5" />
								<path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5" />
								<path d="M16 5.5a3 3 0 0 1 0 6M17 14.5c2.4 0 4.1 1.5 4.6 4" />
							</svg>
							{t('quizWithFriends')}
						</a>
					</div>
					<div class="level" role="group" aria-label={t('quizLevel')}>
						<button
							class="icon-btn"
							aria-label={t('quizLevelDown')}
							style:visibility={step > 0 ? 'visible' : 'hidden'}
							onclick={() => (size = quiz!.card.levels[step - 1])}>‹</button
						>
						<span data-level={size}
							>{t('quizStep', { level: step + 1, n: size })}{#if stepKnown}&nbsp;✓{/if}</span
						>
						<button
							class="icon-btn"
							aria-label={t('quizLevelUp')}
							style:visibility={step < quiz.card.levels.length - 1 ? 'visible' : 'hidden'}
							onclick={() => (size = quiz!.card.levels[step + 1])}>›</button
						>
					</div>
					<!-- a bus is asked one way only (the line is drawn, the player picks its number): the
					     row stays as room, so Tashkent's switch and map keep their place -->
					{#if !metro}<div
							class="segmented"
							class:room={bus}
							inert={bus}
							aria-hidden={bus || undefined}
						>
							{#each ['find', 'name'] as v}<button
									aria-pressed={kind === v}
									onclick={() => {
										kind = v;
										save('learn_kind', v);
									}}>{t(v === 'find' ? 'quizFind' : 'quizName')}</button
								>{/each}
						</div>
					{/if}
					<div class="actions" data-fold-keep>
						<a class="btn btn-primary" href={url('learn')}>{t('quizLearn')}</a>
						<div>
							<a class="btn btn-ghost on-panel" href={url('test')}>{t('quizTest')}</a>
							{#if best}<small>{t('quizBest', { score: bestScore(best) })}</small>{/if}
						</div>
					</div>
				</section>
			{:else}<p role="status">{t('waitABit')}</p>{/if}
		</div>
	</main>
</div>

<style>
	.step-title {
		display: grid;
		grid-template-columns: 44px 1fr 44px;
		gap: 4px;
		align-items: center;
		text-align: center;
	}
	.step-title button {
		width: 44px;
		height: 44px;
		font-size: 24px;
	}
	.step-title button:disabled {
		opacity: 0.35;
	}
	.step-dots {
		display: flex;
		justify-content: center;
		gap: 7px;
	}
	.step-dots span {
		width: 8px;
		height: 8px;
		border: 1px solid var(--ink-2);
		border-radius: 50%;
	}
	.step-dots .current {
		background: var(--ink);
		outline: 2px solid var(--ink);
		outline-offset: 2px;
	}
	.step-dots .passed {
		background: var(--gold);
	}
	.metro-face {
		display: inline-block;
		width: 40px;
		height: 36px;
		vertical-align: middle;
		margin-inline-end: 8px;
	}
	.learn {
		max-width: 560px;
		margin: auto;
		padding: 0 16px 16px;
	}
	main {
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
	}
	.atlas {
		min-height: 0;
	}
	@media (max-height: 559px) {
		.atlas {
			min-height: 200px;
		}
		main {
			grid-template-rows: minmax(200px, 1fr) auto;
		}
	}
	.side,
	.card {
		display: grid;
		gap: 12px;
		min-width: 0;
	}
	.card {
		padding: 16px;
	}
	h1 {
		font-size: clamp(21px, 5vw, 30px);
		line-height: 1.15;
	}
	/* what you know over its bar, "Do‘stlar bilan" beside both: the same height as before */
	.known {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: 5px 10px;
	}
	.known p {
		font-weight: 650;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.friends {
		grid-column: 2;
		grid-row: 1 / 3;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		height: 32px;
		padding: 0 11px 0 9px;
		border-radius: 12px;
		background: var(--quiet-bg);
		box-shadow: inset 0 0 0 1.5px var(--quiet-line);
		color: var(--ink-2);
		font-size: 13px;
		font-weight: 700;
		white-space: nowrap;
		text-decoration: none;
		transition: transform 0.1s;
	}
	.friends:hover {
		color: var(--ink);
	}
	.friends:active {
		transform: scale(0.95);
	}
	.friends .icon {
		width: 18px;
		height: 18px;
	}
	progress {
		grid-column: 1;
		width: 100%;
		height: 5px;
		border: 0;
		appearance: none;
		background: var(--panel-2);
		border-radius: 9px;
		overflow: hidden;
		color: var(--gold);
	}
	progress::-webkit-progress-bar {
		background: var(--panel-2);
	}
	progress::-webkit-progress-value {
		background: var(--gold);
	}
	progress::-moz-progress-bar {
		background: var(--gold);
	}
	.actions {
		display: flex;
		gap: 6px;
		align-items: start;
		flex-wrap: wrap;
	}
	/* the level: one quiet line, a step down or up on its sides */
	.level {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-top: -4px;
	}
	.level span {
		font-weight: 650;
		color: var(--ink-2);
		white-space: nowrap;
	}
	.level button {
		width: 36px;
		height: 36px;
		font-size: 22px;
		line-height: 1;
		padding-bottom: 3px;
	}
	.actions > a {
		flex: 1;
	}
	.room {
		visibility: hidden;
	}
	.actions > div {
		display: grid;
		text-align: center;
		gap: 5px;
	}
	small {
		font-size: 12px;
		color: var(--ink-2);
	}
	@media (max-width: 960px) and (max-height: 700px) {
		.learn {
			padding-bottom: 8px;
		}
		.card {
			gap: 6px;
			padding: 10px;
		}
		.level {
			margin: 0;
		}
		.segmented button {
			min-height: 34px;
		}
		.actions .btn {
			height: 44px;
			padding-inline: 12px;
		}
	}
	@media (min-width: 961px) {
		.learn {
			max-width: none;
			padding: 0 40px 16px;
		}
		main {
			grid-template-rows: minmax(min-content, 1fr);
			grid-template-columns: min(36vw, 400px) minmax(0, 1fr);
			gap: 28px;
			align-items: center;
		}
		.atlas {
			grid-column: 2;
			grid-row: 1;
			align-self: stretch;
		}
		.side {
			grid-column: 1;
			grid-row: 1;
		}
	}
</style>
