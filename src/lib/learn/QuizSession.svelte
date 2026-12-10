<script lang="ts">
	import { onMount, onDestroy, untrack, type Snippet } from 'svelte';
	import type { Schemas } from '#lib/api/client.js';
	import { t, tx } from '#lib/i18n/index.svelte.js';
	import { fitWords } from '#lib/fit.js';
	import { fmtClock } from '#lib/format.js';
	import { unlockAudio, sfx5k, sfxFanfare, sfxLearned, sfxTick } from '#lib/sfx.svelte.js';
	import { showToast } from '#lib/toast.svelte.js';
	import PlaceInParent, { placeFace } from '#lib/maps/PlaceInParent.svelte';
	import {
		startSession,
		raceSession,
		chosen,
		answer,
		neighbours,
		choiceCount,
		shuffled,
		type Mode,
		type Kind
	} from './engine.js';
	import { bestScore, shades } from './progress.js';
	import {
		WORLD,
		isWorldArea,
		quizParts,
		cadastreTopic,
		loadArea,
		type Area
	} from '#lib/maps/area.js';
	import { saveAnswer } from './save.js';
	import MahallaCredit from '#lib/maps/MahallaCredit.svelte'; // KADASTR: result attribution.
	import Atlas from '#lib/maps/Atlas.svelte';
	import {
		isMetroTopic,
		lineShort,
		metroClock,
		metroFace,
		metroGroups,
		metroKnown,
		metroQuestion,
		metroRight,
		nearestStations,
		questionScene,
		stationInfo,
		type MetroMap
	} from '#lib/maps/metro.js';
	import { busColumns, type BusMap } from '#lib/maps/buses.js';

	let {
		quiz,
		base,
		metro,
		buses,
		mode,
		kind,
		size,
		onrestart,
		race,
		below,
		only
	}: {
		quiz: Schemas['Quiz'];
		base: Area;
		metro?: MetroMap;
		buses?: BusMap; // Tashkent's buses: the line is drawn, the player picks its number
		mode: Mode;
		kind: Kind;
		size: number;
		onrestart?: (mode: Mode, size: number, replay?: boolean) => void;
		// A room's race (P1111 3.6): Sinov's look and clocks on the room's questions, in their
		// order; each answer handed to the room as it is given, no end screen, ☰ in place of ×.
		race?: {
			questions: string[];
			answered: number; // already answered: a reload resumes at the next
			rights: number;
			onanswer: (n: number, pick: string, right: boolean) => void; // n counts from 1
			ondone: (rights: number) => void; // after the last answer's verdict
			onmenu: () => void;
		};
		below?: Snippet; // under the question pill: a race's other racers
		only?: string[]; // O‘rganish on these places alone (a race's "Xatolarimni o‘rganish")
	} = $props();
	// just the chosen places, O‘rganish's way: no clock, what's missed comes back
	const picked = $derived(mode === 'learn' && only ? chosen(quiz.items, only) : undefined);
	const levelSize = $derived(
		race
			? race.questions.length
			: picked
				? picked.length
				: quiz.card.levels.includes(size)
					? size
					: quiz.card.levels[quiz.card.level]
	);
	const two = $derived(quiz.card.steps === 2);
	const flags = $derived(quiz.card.topic === 'flags');
	const capitals = $derived(quiz.card.topic === 'capitals');
	const byRoute = $derived(Object.fromEntries((buses?.routes ?? []).map((r) => [r.slug, r])));
	let headHeight = $state(0); // KADASTR: allow for a wrapped hint and the source below it.
	const limit = $derived(
		isMetroTopic(quiz.card.topic)
			? metroClock(quiz.card.topic)
			: (kind === 'name' ? 10 : two ? 25 : 15) * 1000
	);
	// back to the card as it was set: its place, quiz, find or name, and level
	const back = $derived(
		`/learn?at=${encodeURIComponent(base.slug)}&quiz=${quiz.card.id}` +
			(buses || metro ? '' : `&kind=${kind}`) +
			`&size=${levelSize}`
	);
	const lookup = $derived(Object.fromEntries(quiz.items.map((i) => [i.id, i])));
	let session = $state.raw(
		untrack(() =>
			race
				? raceSession(race.questions, race.answered, race.rights)
				: startSession(
						picked ?? quiz.items,
						levelSize,
						mode,
						Math.random,
						metroGroups(
							metro,
							quiz.items.map((i) => i.id)
						)
					)
		)
	);
	let items = $state.raw(untrack(() => quiz.items));
	let item = $state.raw<Schemas['QuizItem']>();
	let area = $state.raw(untrack(() => base)),
		innerArea: Area;
	// KADASTR: every level shares the full card’s tiles and ground, in the current drawing.
	const parts = $derived(quizParts(area, quiz));
	const byPlace = $derived(Object.fromEntries(quiz.items.map((i) => [i.place ?? i.id, i])));
	let partStep = $state(false),
		missedPart = $state(false);
	type Phase = 'loading' | 'error' | 'ask' | 'partMiss' | 'right' | 'wrong' | 'cheer' | 'end';
	let phase = $state<Phase>('loading');
	let selected = $state(''),
		timedOut = $state(false),
		choices = $state<string[]>([]);
	// the metro's questions of several taps (Qo‘shnilar, Tartib): the right taps so far; the
	// wrong tap that ended a metro question; Tartib's wrong name while it shakes
	let taps = $state.raw<string[]>([]),
		miss = $state(''),
		shake = $state('');
	let question = $state(0),
		count = $state(0),
		remaining = $state(0),
		started = 0;
	let returned = $state.raw<Schemas['QuizCard']>();
	let timer: ReturnType<typeof setTimeout>,
		shakeTimer: ReturnType<typeof setTimeout>,
		clock: ReturnType<typeof setInterval>,
		live = true;
	// Includes answers from before a reload and stays on the question through its verdict.
	export function questionNumber() {
		return count;
	}
	const target = $derived((partStep ? item?.part : (item?.place ?? item?.id)) ?? '');
	const atRoot = $derived(two && area.slug === base.slug);
	// While a quiz is played every shape is milk, and gold is only what was answered right in
	// this session (O‘rganish, on the map), so the map fills as the player goes. "Name it" keeps
	// the asked place the only gold; Sinov turns nothing gold.
	let won = $state.raw<string[]>([]);
	const gold: Record<string, number> = $derived(
		mode === 'learn' && kind === 'find'
			? shades(
					quiz.items.map((i) => ({ ...i, known: won.includes(i.id) })),
					atRoot
				)
			: {}
	);
	const correction = $derived(phase === 'partMiss' || phase === 'wrong');
	// a bus: the asked line; after the answer, right or wrong, its stops and "Davom etish"
	const route = $derived(item && byRoute[item.id]);
	// the metro: steps 1, 2 and 6 ask about one station; 3, 4 and 5 draw their own scene
	const metroAsk = $derived(metro && item ? metroQuestion(metro, item.id) : undefined);
	const multi = $derived(metroAsk?.kind === 'station' ? undefined : metroAsk);
	const side = $derived(multi?.kind === 'side' ? multi : undefined);
	const order = $derived(multi?.kind === 'order' ? multi : undefined);
	const station = $derived(multi ? undefined : stationInfo(metro, target));
	const byStation = $derived(
		Object.fromEntries((metro?.lines ?? []).flatMap((l) => l.stations.map((s) => [s.slug, s])))
	);
	const byLine = $derived(
		Object.fromEntries((metro?.lines ?? []).map((line) => [line.slug, line]))
	);
	const askLine = $derived(quiz.card.topic === 'metro-lines');
	const solution = $derived(askLine ? station?.line.slug : target);
	let controlsHeight = $state(0);
	const answered = $derived((!!metro || !!route) && (phase === 'right' || phase === 'wrong'));
	const playing = $derived(!!item && phase !== 'cheer' && phase !== 'loading' && phase !== 'error');
	const low = $derived(mode === 'test' && phase === 'ask' && remaining < 5000);
	const allKnown = $derived(items.every((i) => i.known));
	const previous = $derived(quiz.card.bests.find((b) => b.size === levelSize));
	// a record only beats an earlier best: a first Sinov has nothing to beat
	const newBest = $derived(
		!!previous &&
			(session.rights > previous.rights ||
				(session.rights === previous.rights && session.ms < previous.ms))
	);
	const newLevels = $derived(
		quiz.card.levels.filter(
			(n) =>
				items.slice(0, n).every((i) => i.known) && !quiz.items.slice(0, n).every((i) => i.known)
		)
	);
	const nextLevel = $derived(
		newLevels.length ? quiz.card.levels.find((n) => n > Math.max(...newLevels)) : undefined
	);
	const known = $derived(returned?.known ?? items.filter((i) => i.known).length);
	const best = $derived(returned?.bests.find((b) => b.size === levelSize) ?? previous);
	const knownStations = $derived(metro ? metroKnown(metro, items) : []);
	const placeName = (slug: string) =>
		tx(area.names[slug] ?? byPlace[slug]?.name ?? byStation[slug]?.name);
	const scene = $derived(
		metro && multi && phase !== 'loading'
			? questionScene(metro, multi, {
					phase: phase === 'right' ? 'right' : phase === 'wrong' && !shake ? 'wrong' : 'ask',
					picked: selected,
					taps,
					miss
				})
			: undefined
	);
	const prompt = $derived.by(() => {
		if (multi) {
			switch (multi.kind) {
				case 'meet':
					return answered
						? `${tx(multi.pair[0].name)} ↔ ${tx(multi.pair[1].name)}`
						: t('metroMeetQuestion', {
								a: tx(lineShort(multi.lines[0])),
								b: tx(lineShort(multi.lines[1]))
							});
				case 'pair':
					return answered
						? `${tx(multi.station.name)} ↔ ${tx(multi.pair.name)}`
						: t('metroPairQuestion', { name: tx(multi.station.name) });
				case 'side':
					return answered
						? `${tx(multi.station.name)} · ${tx(multi.line.name)}`
						: t('metroSideQuestion', { name: tx(multi.station.name) });
				case 'order':
					return answered
						? tx(item?.name)
						: t('metroOrderQuestion', { name: tx(multi.stations[0].name) });
			}
		}
		if (station) {
			const name = tx(station.station.name);
			if (answered) return `${name} · ${tx(station.line.name)}`;
			if (askLine) return t('metroLineQuestion', { name });
			return kind === 'find' ? t('metroFindQuestion', { name }) : t('metro-names');
		}
		if (route) return answered ? t('busNumber', { n: route.number }) : t('busWhich');
		return kind === 'name'
			? t(flags ? 'nameFlag' : capitals ? 'nameCapital' : 'quizWhere')
			: tx(capitals ? item?.capital : item?.name);
	});
	const stepHint = $derived(
		base.slug === WORLD
			? partStep
				? 'firstContinent'
				: 'thenCountry'
			: partStep
				? 'quizFirst'
				: 'quizThen'
	);
	const caption = $derived(
		correction && timedOut
			? t('timeUp')
			: correction && (miss || selected) && (kind === 'find' || isWorldArea(base.slug))
				? t('quizThat', { name: placeName(miss || selected) })
				: ''
	);

	onMount(() => {
		void next();
	});
	onDestroy(() => {
		live = false;
		clearTimeout(timer);
		clearTimeout(shakeTimer);
		clearInterval(clock);
	});
	async function next() {
		clearTimeout(timer);
		clearTimeout(shakeTimer);
		clearInterval(clock);
		selected = '';
		taps = [];
		miss = '';
		shake = '';
		timedOut = false;
		missedPart = false;
		if (!session.queue.length && race) {
			race.ondone(session.rights);
			return;
		}
		if (!session.queue.length) {
			area = base;
			item = undefined;
			partStep = false;
			// the whole set known, and not before: the big gold map holds a moment first
			if (allKnown && !quiz.items.every((i) => i.known)) {
				phase = 'cheer';
				sfx5k();
				timer = setTimeout(() => (phase = 'end'), 1500);
				return;
			}
			phase = 'end';
			if (newLevels.length) sfxFanfare();
			return;
		}
		phase = 'loading';
		const asked = lookup[session.queue[0]];
		try {
			innerArea = asked.part ? await loadArea(asked.part) : base;
			if (!live) return;
			partStep = two && kind === 'find';
			item = asked;
			area = partStep ? base : innerArea;
			count = (mode === 'test' ? session.attempts : session.rights) + 1;
			const n = choiceCount(session.attempts, levelSize);
			const slug = asked.place ?? asked.id;
			const metroAsked = metroQuestion(metro, asked.id);
			if (kind === 'find') choices = [];
			else if (metroAsked?.kind === 'order') {
				// the first dot is given and named: it says where the line starts
				const line = metroAsked.stations.map((s) => s.slug);
				taps = [line[0]];
				choices = scrambled(line.slice(1));
			} else if (metro && askLine) choices = metro.lines.map((line) => line.slug);
			else if (metro) choices = shuffled(nearestStations(metro, slug, n));
			else {
				// A bus uses its midpoint. KADASTR: choose only from this set's tiles.
				const tiles = buses?.routes ?? parts?.tiles ?? innerArea.drawing.shapes;
				choices = shuffled(neighbours(tiles, slug, n)).map((s) => s.slug);
			}
			question++;
			phase = 'ask';
			remaining = limit;
			started = performance.now();
			if (mode === 'test') clock = setInterval(checkClock, 80);
		} catch {
			if (live) phase = 'error';
		}
	}
	function checkClock() {
		if (mode !== 'test' || phase !== 'ask') return;
		remaining = Math.max(0, limit - (performance.now() - started));
		if (!remaining) {
			timedOut = true;
			selected = '';
			finish(false);
		}
	}
	function enterPart() {
		partStep = false;
		area = innerArea;
		selected = '';
		phase = 'ask';
	}
	function pick(slug: string) {
		if (phase !== 'ask') return;
		unlockAudio();
		checkClock();
		if (phase === 'ask') selected = slug;
	}
	function submit(slug: string) {
		if (phase !== 'ask' || !slug) return;
		unlockAudio();
		checkClock();
		if (phase !== 'ask') return;
		selected = slug;
		if (partStep) {
			if (slug === target) {
				enterPart();
				return;
			}
			if (mode === 'learn') {
				missedPart = true;
				phase = 'partMiss';
				return;
			}
		}
		if (metro && item) {
			const right = metroRight(item.id, slug, metro);
			if (!right) miss = slug;
			finish(right);
		} else finish(slug === solution);
	}
	// Tartib's names, shuffled: never already in order, either way round
	function scrambled(line: string[]) {
		const back = [...line].reverse().join();
		let out = shuffled(line);
		for (let i = 0; i < 8 && (out.join() === line.join() || out.join() === back); i++)
			out = shuffled(line);
		return out;
	}
	// A question of several taps answers with each tap: a right one is kept, the first wrong one
	// ends it, and when all are in it is right. One pick for the race when it ends. Tartib while
	// learning goes on after a wrong name (it shakes, the question counts as missed), so the
	// line always fills.
	function multiTap(slug: string, expected: string[], joiner: string, total: number) {
		if (phase !== 'ask' || !item || !metro) return;
		unlockAudio();
		checkClock();
		if (phase !== 'ask') return;
		const pick = [...taps, slug].join(joiner);
		if (!expected.includes(slug)) {
			miss = slug;
			if (order && mode === 'learn') {
				missedPart = true;
				return;
			}
			finish(false, pick);
			return;
		}
		taps = [...taps, slug];
		if (taps.length === total) finish(metroRight(item.id, pick, metro), pick);
		else sfxTick(taps.length / total);
	}
	// Qo‘shnilar: a tap on a dot; the asked station itself or one already found does nothing
	function tapSide(slug: string) {
		if (!side || slug === side.station.slug || taps.includes(slug)) return;
		const all = side.neighbours.map((s) => s.slug);
		multiTap(slug, all, '+', all.length);
	}
	// Tartib: a name under the map; the first one an end of the stretch, then each next one
	function tapOrder(slug: string) {
		if (!order || taps.includes(slug)) return;
		const line = order.stations.map((s) => s.slug);
		const along = taps[0] === line.at(-1) ? [...line].reverse() : line;
		multiTap(slug, taps.length ? [along[taps.length]] : [line[0], line.at(-1)!], '>', line.length);
		if (miss === slug) {
			shake = slug;
			shakeTimer = setTimeout(() => (shake = ''), 600);
		}
	}
	function finish(stepRight: boolean, pick = selected) {
		if (!item || phase !== 'ask') return;
		clearInterval(clock);
		const right = stepRight && !missedPart;
		session = answer(
			session,
			right,
			mode === 'test' ? Math.min(limit, performance.now() - started) : 0
		);
		items = items.map((i) => (i.id === item!.id ? { ...i, known: right } : i));
		if (right) won = [...won, item.id];
		else if (!metro && !buses && !race) void placeFace(item.place ?? item.id).catch(() => {}); // its face on the end card, ready in time
		const last = !session.queue.length;
		race?.onanswer(session.attempts, timedOut ? '' : pick, right);
		const test =
			last && mode === 'test' && !race
				? { size: levelSize, rights: session.rights, ms: session.ms }
				: undefined;
		void saveAnswer(quiz.card.id, { item: item.id, right }, test).then(
			(card) => {
				if (live && last) returned = card;
			},
			() => {
				if (live) showToast(t('err_network'));
			}
		);
		// a two-step place found after a wrong part shows where it is (the map); Tartib's line filled
		// after a wrong name is still a miss: its verdict is the ✗, as the result lists it
		phase = (order ? right : stepRight) ? 'right' : 'wrong';
		if (right) sfxLearned();
		if (partStep && mode === 'test') {
			timer = setTimeout(() => {
				partStep = false;
				area = innerArea;
				selected = '';
				timer = setTimeout(next, 650);
			}, 650);
		} else if (!metro && !buses && (stepRight || mode === 'test')) {
			// a bus waits for "Davom etish": its stops are the useful part
			timer = setTimeout(next, stepRight ? (kind === 'name' ? 400 : 600) : 1200);
		} else if (race)
			// a race's reveal a moment, then on: a bus's stops; the metro's stations, named
			timer = setTimeout(next, metro ? 2200 : 1500);
	}
</script>

{#if phase === 'end'}
	<main class="result" data-result>
		<!-- KADASTR: attribute the result map directly below its borders. -->
		<div>
			<div class="mini">
				{#if metro}<PlaceInParent parent={base.slug} {metro} {knownStations} />
				{:else if buses}<PlaceInParent
						parent={base.slug}
						routes={buses.routes.map((r) => ({
							d: r.d,
							on: items.some((i) => i.id === r.slug && i.known)
						}))}
					/>
				{:else}<PlaceInParent
						parent={base.slug}
						trim={!isWorldArea(base.slug)}
						cadastreMap={cadastreTopic(quiz.card.topic)}
						shades={shades(items, two)}
					/>{/if}
			</div>
			{#if base.credit}<MahallaCredit />{/if}
		</div>
		<section class="panel summary">
			{#if mode === 'learn'}<h1 class="d">{t('quizKnown', { n: known, m: quiz.card.count })}</h1>
			{:else}<h1 class="d">{session.rights} / {levelSize}</h1>
				<p class="d">⏱ {fmtClock(session.ms / 1000)}</p>
				{#if returned && newBest && best?.rights === session.rights && best.ms === session.ms}<strong
						>{t('newBest')}</strong
					>{:else if best}<small>{t('quizBest', { score: bestScore(best) })}</small>{/if}
			{/if}
			{#if mode === 'learn' && allKnown}
				<!-- nothing left to learn here: the one key is the test -->
				<button class="btn btn-primary" onclick={() => onrestart?.('test', levelSize)}
					>{t('quizTest')}</button
				>
			{:else}
				<button
					class="btn btn-primary"
					onclick={() =>
						mode === 'learn' && nextLevel
							? onrestart?.(mode, nextLevel)
							: onrestart?.(mode, levelSize, true)}
					>{mode === 'learn' && nextLevel
						? t('quizNext', { n: nextLevel })
						: t('quizAgain')}</button
				>
				<button
					class="btn btn-ghost"
					onclick={() => onrestart?.(mode === 'learn' ? 'test' : 'learn', levelSize)}
					>{t(mode === 'learn' ? 'quizTest' : 'quizLearn')}</button
				>
			{/if}
		</section>
		{#if session.missed.length}<section class="panel misses">
				<h2>{t('quizMissed')}</h2>
				{#each session.missed as id (id)}{@const missed = lookup[id]}{@const line = byRoute[id]}
					<div>
						{#if line}<span
								><PlaceInParent
									parent={base.slug}
									on="panel"
									routes={[{ d: line.d, on: true }]}
								/></span
							>
							<b class="d number">{line.number}</b>
							{tx(line.from)} — {tx(line.to)}
						{:else}<span
								><PlaceInParent
									place={metro ? undefined : (missed.place ?? id)}
									parent={metro ? base.slug : undefined}
									{metro}
									metroScene={metroFace(metro, id)}
									on="panel"
									trim={!isWorldArea(base.slug)}
								/></span
							>
							{#if flags && missed.flag}<img
									class="flag"
									src="/flags/{missed.flag}.svg"
									alt=""
								/>{/if}
							{tx(missed.name)}{#if capitals}
								— {tx(missed.capital)}{/if}{/if}
					</div>{/each}
			</section>{/if}
		<a href={back}>{t('quizMap')}</a>
	</main>
{:else}
	<main class="play">
		<!-- KADASTR: only the quiz’s own places accept answers. -->
		<Atlas
			{area}
			{parts}
			{metro}
			metroScene={scene}
			metroActive={scene ? '' : answered || kind === 'name' ? target : selected}
			metroReveal={!scene && !!metro && answered}
			greyMetro={askLine && phase === 'ask'}
			knownStations={phase === 'cheer'
				? knownStations
				: kind === 'find' && mode === 'learn'
					? won
					: []}
			colors={phase === 'cheer' ? shades(items, two) : gold}
			asked={kind === 'name' && phase === 'ask' ? target : ''}
			onanswer={kind === 'find' && phase === 'ask' && !side ? submit : undefined}
			onpick={kind === 'find' && phase === 'ask' ? (side ? tapSide : pick) : undefined}
			selected={kind === 'find' && phase === 'ask' ? selected : ''}
			focusCorrection={kind === 'find'}
			wrong={correction ? miss || selected : ''}
			correct={correction ? target : ''}
			right={phase === 'right' && !gold[target] ? target : ''}
			caption={metro && (kind !== 'find' || timedOut) ? '' : caption}
			captionHint={caption && capitals && byPlace[selected]?.capital
				? t('quizCapital', { name: tx(byPlace[selected].capital) })
				: ''}
			captionFlag={caption && flags ? byPlace[selected]?.flag : undefined}
			shine={phase === 'cheer'}
			reset={question}
			headroom={metro || race || base.credit || isWorldArea(base.slug) || buses
				? headHeight + 8
				: 0}
			foot={phase === 'cheer'
				? 24
				: kind === 'find'
					? 86
					: metro
						? controlsHeight + 80
						: buses
							? Math.ceil(choices.length / busColumns(choices.length)) * 68 +
								78 +
								(answered ? 78 : 0)
							: Math.ceil(choices.length / 2) * (flags ? 80 : 64) + 78}
			names={!!buses}
			{route}
			stops={!!route && answered}
			routes={buses && phase === 'cheer' ? buses.routes : []}
			goldRoutes={items.filter((i) => i.known).map((i) => i.id)}
		/>
		<div class="danger" class:on={low} aria-hidden="true"></div>
		{#if race}<button class="cap exit" onclick={race.onmenu} aria-label={t('menu')}>
				<svg viewBox="0 0 24 24" class="icon"><path d="M4.5 7h15M4.5 12h15M4.5 17h15" /></svg>
			</button>
		{:else}<a class="cap exit" href={back} aria-label={t('close')}>×</a>{/if}
		<div class="head" bind:clientHeight={headHeight}>
			{#if playing && item}<div
					class="cap pill"
					class:wrap={!!metro}
					class:verdict={!!metro && answered}
					data-item={item.id}
					data-part={item.part}
					data-question={question}
					aria-live="polite"
				>
					{#if metro && answered}
						<span
							class="verdict-mark"
							class:miss={phase === 'wrong'}
							role="img"
							aria-label={t(phase === 'right' ? 'answerRight' : 'answerWrong')}
							>{phase === 'right' ? '✓' : '✗'}</span
						>
					{/if}
					{#if kind === 'find' && flags && item.flag}
						<img class="flag" src="/flags/{item.flag}.svg" alt={t('flags')} />
					{:else}<b use:fitWords={prompt}>{prompt}</b>{/if}
					<!-- KADASTR: the name linking a mahalla and its mavze is part of the learning question. -->
					{#if metro && answered}
						{#if timedOut}<small>{t('timeUp')}</small>{/if}
					{:else if side}<span
							class="slots"
							data-found={taps.length}
							role="img"
							aria-label="{taps.length}/{side.neighbours.length}"
							>{#each side.neighbours as neighbour, k (neighbour.slug)}<span
									class="slot"
									class:on={k < taps.length}>{k < taps.length ? '✓' : ''}</span
								>{/each}</span
						>
					{:else if two && kind === 'find'}<small>{t(stepHint)}</small>
					{:else if kind === 'find' && (flags || capitals)}<small
							>{t(flags ? 'findFlag' : 'findCapital')}</small
						>
					{:else if phase === 'ask' && mode === 'learn' && item.hint}<small>{tx(item.hint)}</small
						>{/if}
					{#if mode === 'test'}<i class:low style:width="{(remaining / limit) * 100}%"></i>{/if}
				</div>
			{:else if phase !== 'cheer'}<div class="cap pill">
					{phase === 'error' ? t('err_network') : t('waitABit')}
					{#if phase === 'error'}<button class="chip" onclick={next}>{t('retry')}</button>{/if}
				</div>{/if}<!-- in the cheer the map speaks for itself -->
			{@render below?.()}
			<!-- KADASTR: the borders' source, quiet under the question, far from every key. -->
			{#if base.credit}<MahallaCredit />{/if}
		</div>
		{#if playing}
			{#if mode === 'test'}<span class="cap score">✓ {session.rights}</span>{/if}
			<span class="cap count">{count} / {levelSize}</span>
			<div class="controls" bind:clientHeight={controlsHeight} class:naming={kind === 'name'}>
				{#if order}{#if phase === 'ask' || shake}<div class="order">
							{#each choices as id (id)}
								<button
									class="btn"
									class:placed={taps.includes(id)}
									class:no={shake === id}
									data-choice={id}
									disabled={phase !== 'ask'}
									onclick={() => tapOrder(id)}>{placeName(id)}</button
								>
							{/each}
						</div>{/if}
				{:else if kind === 'name'}<div
						class="choices"
						class:numbers={!!buses}
						class:metro-choices={!!metro}
						style:--columns={buses ? busColumns(choices.length) : undefined}
					>
						{#each choices as id (id)}
							<button
								class="btn"
								style:--metro-colour={askLine ? byLine[id]?.colour : undefined}
								class:metro-key={askLine}
								class:faded={!!metro && answered && id !== solution && (askLine || id !== selected)}
								class:yes={!askLine && (correction || phase === 'right') && id === solution}
								class:no={!askLine && correction && selected === id}
								data-choice={id}
								disabled={phase !== 'ask'}
								onclick={() => submit(id)}
							>
								{#if askLine}{tx(byLine[id]?.name)}
									{#if answered && (id === solution || id === selected)}<span class="line-mark"
											>{id === solution ? '✓' : '✗'}</span
										>{/if}{:else if byRoute[id]}<span class="lbl">{byRoute[id].number}</span>
								{:else if flags && byPlace[id]?.flag}<img
										class="flag"
										src="/flags/{byPlace[id].flag}.svg"
										alt={placeName(id)}
									/>
								{:else if capitals}{tx(byPlace[id]?.capital)}
								{:else}{placeName(id)}{/if}</button
							>
						{/each}
					</div>{/if}
				{#if kind === 'find' && phase === 'ask' && selected}<button
						class="btn btn-primary"
						onclick={() => submit(selected)}>{t('quizConfirm')}</button
					>{/if}
				{#if ((answered && !race) || (!buses && mode === 'learn' && correction)) && !shake}<button
						class="btn btn-primary"
						onclick={() => (partStep ? enterPart() : next())}>{t('quizContinue')}</button
					>{/if}
			</div>
		{/if}
	</main>
{/if}

<style>
	.play {
		position: relative;
		height: 100dvh;
		width: 100%;
		overflow: hidden;
	}
	.head,
	.exit,
	.count,
	.score,
	.controls {
		position: absolute;
	}
	.cap {
		border-radius: 999px;
	}
	.exit,
	.score {
		top: max(12px, env(safe-area-inset-top));
	}
	/* the question at the top, between the way out and the score; under it a quiet line
	   (KADASTR: the source of the mahalla borders) */
	.head {
		top: 0;
		padding-top: max(12px, env(safe-area-inset-top));
		left: 64px;
		right: 64px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		text-align: center;
		pointer-events: none;
	}
	.head > :global(*) {
		pointer-events: auto;
	}
	.pill {
		position: relative;
		width: max-content;
		max-width: 100%;
		display: grid;
		gap: 2px;
		overflow: hidden;
		padding: 10px 16px;
	}
	.pill b {
		min-width: 0;
		white-space: nowrap;
		font: 800 clamp(17px, 3.8vw, 24px)/1.15 var(--f-disp);
	}
	.pill.verdict {
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		column-gap: 7px;
		padding-inline-start: 10px;
	}
	/* the metro's questions name two lines or a long station: they wrap rather than cut */
	.wrap b {
		white-space: normal;
		text-wrap: balance;
	}
	.verdict small {
		grid-column: 2;
	}
	.verdict-mark,
	.line-mark {
		display: inline-grid;
		place-items: center;
		border-radius: 50%;
		font-weight: 800;
		line-height: 1;
	}
	.verdict-mark {
		width: 1.3em;
		height: 1.3em;
		background: var(--key-hi);
		color: var(--ring-deep);
		font-size: clamp(17px, 3.8vw, 24px);
	}
	.verdict-mark.miss {
		background: var(--red);
		color: var(--cap-ink);
	}
	.flag {
		display: block;
		aspect-ratio: 4 / 3;
		border-radius: 4px;
		border: 1px solid var(--seam);
	}
	.pill .flag {
		height: 44px;
		margin-inline: auto;
	}
	.choices .flag {
		height: 56px;
		max-width: 100%;
		object-fit: contain;
		margin-inline: auto;
	}
	.misses .flag {
		height: 20px;
	}
	.pill small {
		font-size: 12px;
	}
	.pill i {
		position: absolute;
		bottom: 0;
		left: 0;
		height: 3px;
		background: var(--gold);
	}
	.pill i.low {
		background: var(--red);
	}
	/* under five seconds: the screen's edges glow red and breathe, as a round's clock does */
	.danger {
		position: fixed;
		inset: 0;
		pointer-events: none;
		opacity: 0;
		transition: opacity 0.4s;
	}
	.danger::after {
		content: '';
		position: absolute;
		inset: 0;
		background: radial-gradient(
			ellipse at center,
			transparent 64%,
			color-mix(in srgb, var(--red) 22%, transparent) 86%,
			color-mix(in srgb, var(--red) 55%, transparent) 100%
		);
		box-shadow:
			inset 0 0 90px 18px var(--red-glow),
			inset 0 0 0 3px color-mix(in srgb, var(--red) 55%, transparent);
		animation: breath 1s ease-in-out infinite;
	}
	.danger.on {
		opacity: 1;
	}
	@keyframes breath {
		0%,
		100% {
			opacity: 0.55;
		}
		50% {
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.danger::after {
			animation: none;
		}
	}
	.exit,
	.score,
	.count {
		display: grid;
		place-items: center;
		min-width: 42px;
		min-height: 40px;
		padding: 4px 9px;
		text-decoration: none;
		font-weight: 750;
	}
	.exit {
		left: 12px;
		font-size: 25px;
	}
	button.exit {
		border: none;
	}
	.score {
		right: 12px;
	}
	.count {
		left: 12px;
		bottom: max(12px, env(safe-area-inset-bottom));
	}
	.controls {
		left: 50%;
		bottom: max(12px, env(safe-area-inset-bottom));
		transform: translateX(-50%);
		width: min(460px, calc(100% - 145px));
		display: grid;
		gap: 8px;
	}
	.controls.naming {
		bottom: max(64px, calc(env(safe-area-inset-bottom) + 54px));
		width: min(540px, calc(100% - 24px));
	}
	.choices {
		display: grid;
		grid-template-columns: repeat(var(--columns, 2), minmax(0, 1fr));
		gap: 7px;
	}
	.choices button {
		padding: 8px;
		min-height: 46px;
		height: auto;
		text-transform: none;
		font: 700 clamp(14px, 3.5vw, 18px)/1.15 var(--f-text);
	}
	.choices button:disabled {
		opacity: 1;
	}
	.metro-choices button:disabled {
		--b-ink: var(--ink);
		--b-a: var(--panel-2);
		--b-b: var(--panel-2);
		--b-c: var(--panel-2);
		--b-lip: var(--panel-lip);
	}
	.metro-choices button.faded {
		opacity: 0.45;
	}
	.choices .metro-key:disabled {
		padding-inline: 24px;
	}
	.line-mark {
		position: absolute;
		right: 4px;
		width: 1.2em;
		height: 1.2em;
		color: var(--ring-deep);
		background: var(--cap-ink);
	}
	.choices .metro-key,
	.choices .metro-key:disabled {
		--b-a: color-mix(in srgb, var(--metro-colour) 26%, var(--panel));
		--b-b: color-mix(in srgb, var(--metro-colour) 38%, var(--panel));
		--b-c: color-mix(in srgb, var(--metro-colour) 46%, var(--panel));
		--b-lip: var(--metro-colour);
	}
	/* a bus's number, big and leaning, as it reads on the bus */
	.numbers button {
		min-height: 56px;
		font-size: clamp(26px, 7vw, 32px);
	}
	/* Tartib: the stretch's names, small keys in wrapping rows (up to 17 fit a phone); a placed
	   one keeps its room, so the rows never jump */
	.order {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 2px 6px;
	}
	.order button {
		height: auto;
		min-height: 36px;
		padding: 5px 11px;
		margin-bottom: 4px;
		text-transform: none;
		font: 700 clamp(13px, 3.4vw, 16px)/1.15 var(--f-text);
		letter-spacing: 0;
	}
	.order button.placed {
		visibility: hidden;
	}
	.order button:disabled {
		--b-ink: var(--ink);
		--b-a: var(--panel-2);
		--b-b: var(--panel-2);
		--b-c: var(--panel-2);
		--b-lip: var(--panel-lip);
		opacity: 0.45;
	}
	.order button.no {
		--b-a: var(--red);
		--b-b: var(--red);
		--b-c: var(--red);
		--b-ink: var(--cap-ink);
		opacity: 1;
		animation: shake 0.45s ease-in-out;
	}
	@keyframes shake {
		20%,
		60% {
			transform: translateX(-6px);
		}
		40%,
		80% {
			transform: translateX(6px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.order button.no {
			animation: none;
		}
	}
	/* Qo‘shnilar: a slot for each neighbour under the question, filling green as it is found */
	.slots {
		display: flex;
		justify-content: center;
		gap: 8px;
		margin-top: 4px;
	}
	.slot {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		border: 2.5px solid var(--cap-ink-2);
		color: var(--ring-deep);
		font: 800 13px/1 var(--f-disp);
	}
	.slot.on {
		background: var(--key-hi);
		border-color: var(--key-hi);
		animation: slot-fill 0.35s var(--spring);
	}
	@keyframes slot-fill {
		from {
			transform: scale(0.4);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.slot.on {
			animation: none;
		}
	}
	.choices .yes {
		background: var(--key-hi);
		color: var(--ring-deep);
	}
	.choices .no {
		background: var(--red);
		color: var(--cap-ink);
	}
	.result {
		max-width: 460px;
		margin: auto;
		display: grid;
		padding: 16px;
		gap: 16px;
		text-align: center;
	}
	.mini {
		height: clamp(120px, 26dvh, 220px);
	}
	.summary,
	.misses {
		display: grid;
		padding: 18px;
		gap: 12px;
	}
	.summary h1 {
		font-size: 32px;
	}
	.misses {
		text-align: start;
	}
	.misses div {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.misses .number {
		min-width: 2.2em;
		font-size: 20px;
	}
	.misses span {
		display: block;
		flex: none;
		width: 48px;
		height: 42px;
	}
	.result > a {
		color: var(--on-ground-2);
		padding: 12px;
	}
</style>
