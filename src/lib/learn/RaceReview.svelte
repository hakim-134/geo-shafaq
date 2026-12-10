<script lang="ts" module>
	export type ReviewRacer = {
		player: { id: string; name: string; avatar: string; photo?: string; frame?: string };
		rights: number;
		ms: number;
		picks: string[]; // one per question answered; '' when its clock ran out
		times: number[]; // ms each answer took
	};
</script>

<script lang="ts">
	// A race, question by question (P1111 3.6, the owner 2026-12-07): where each racer went
	// wrong, for friends to talk it over. A milk card of rows in the order asked, each the
	// question's face and its name (the right answer), then every racer's face, best first, with
	// a green ✓ or a red ✗ on it: a row nobody got is all red. A tap opens the question in place:
	// its map as the quiz drew it, the right shape green and each wrong pick red, and under it a
	// line for each racer who missed (what they picked, how long it took). This phone's player,
	// when they missed any, gets a quiet way to learn just those. On the race's page the first
	// question someone missed starts open; on the podium the heading carries the race's share key.
	import Face from '#lib/components/Face.svelte';
	import { getContext } from 'svelte';
	import { publicRaceKey, publicReview, type PublicRace } from './public-review.js';
	import { t, tx } from '#lib/i18n/index.svelte.js';
	import PlaceInParent from '#lib/maps/PlaceInParent.svelte';
	import Atlas from '#lib/maps/Atlas.svelte';
	import MahallaCredit from '#lib/maps/MahallaCredit.svelte'; // KADASTR: the source of its faces.
	import { isWorldArea, loadArea, quizParts, type Area } from '#lib/maps/area.js';
	import { metroFace, metroPickNames, metroRight, reviewScene } from '#lib/maps/metro.js';
	import { loadQuiz } from './load.js';
	import { getQuiz } from './save.js';
	import { raceClock } from './race-clock.js';

	let {
		quiz,
		questions,
		racers,
		you,
		colorOf,
		openMiss = false,
		onshare
	}: {
		quiz: { id: string; kind: 'find' | 'name' };
		questions: string[]; // the asked items' ids, in order
		racers: ReviewRacer[]; // best first
		you?: string; // this phone's player: their "Xatolarimni o‘rganish"
		colorOf: (id: string) => string;
		openMiss?: boolean; // the first question with a ✗ starts open
		onshare?: () => void; // a share key at the heading's right: the race's link
	} = $props();

	// a room hands a new state now and then: the same quiz is not loaded again, the open map
	// stays where the player moved it
	const quizId = $derived(quiz.id);
	const shared = getContext<(() => PublicRace | null) | undefined>(publicRaceKey);
	let data = $state.raw<Awaited<ReturnType<typeof loadQuiz | typeof publicReview>>>();
	let failed = $state(false);
	let attempt = $state(0);
	$effect(() => {
		const id = quizId;
		void attempt;
		failed = false;
		let live = true;
		const race = shared?.();
		const request = race ? publicReview(race) : loadQuiz(id);
		request.then(
			(d) => {
				if (!live) return;
				areas = new Map();
				data = d;
			},
			() => {
				if (live) failed = true;
			}
		);
		return () => {
			live = false;
		};
	});
	const ready = $derived(data?.quiz.card.id === quizId ? data : undefined);

	// Capital names are the one detail the public drawings do not carry. Add them when
	// the quiz catalogue is available; a slow catalogue never holds up the map or marks.
	let catalogue = $state.raw<Awaited<ReturnType<typeof getQuiz>>>();
	$effect(() => {
		const race = shared?.();
		if (race?.quiz.topic !== 'capitals' || !you) return;
		let live = true;
		getQuiz(race.quiz.id)
			.then((q) => {
				if (live) catalogue = q;
			})
			.catch(() => {});
		return () => {
			live = false;
		};
	});
	const fullQuiz = $derived(catalogue?.card.id === quizId ? catalogue : undefined);
	const items = $derived(fullQuiz?.items ?? ready?.quiz.items ?? []);
	const lookup = $derived(Object.fromEntries(items.map((i) => [i.id, i])));
	const byPlace = $derived(Object.fromEntries(items.map((i) => [i.place ?? i.id, i])));
	const byRoute = $derived(
		Object.fromEntries((ready?.buses?.routes ?? []).map((r) => [r.slug, r]))
	);
	// the metro: a pick is judged as the server judges it (a line, a set of taps, taps in order)
	const metro = $derived(ready?.metro);
	function reviewParts(area: Area, data: NonNullable<typeof ready>) {
		if (fullQuiz) return quizParts(area, fullQuiz);
		if (!('publicMap' in data)) return quizParts(area, data.quiz);
		// KADASTR: a public mavze drawing includes plain mahallas outside the quiz.
		if (area.credit && data.quiz.card.topic === 'mavzes') {
			const shapes = area.drawing.shapes;
			return {
				tiles: shapes.filter((s) => s.slug.startsWith('mavze-')),
				ground: shapes.filter((s) => !s.slug.startsWith('mavze-'))
			};
		}
	}
	const flags = $derived(ready?.quiz.card.topic === 'flags');
	const capitals = $derived(ready?.quiz.card.topic === 'capitals');

	// each question with everyone's answer to it; one the race ended before is a miss with no pick
	const rows = $derived(
		questions.map((id, n) => {
			const item = lookup[id];
			const target = item?.place ?? id; // the shape that answers it (a bus: its line)
			const marks = racers.map((r) => {
				const answered = n < r.picks.length;
				const pick = answered ? r.picks[n] : '';
				return {
					r,
					pick,
					right: answered && (metro ? metroRight(id, pick, metro) : pick === target),
					ms: answered ? r.times[n] : undefined
				};
			});
			return { id, n, item, target, marks };
		})
	);
	const mine = $derived(racers.find((r) => r.player.id === you));
	const missed = $derived(
		mine ? rows.filter((q) => !q.marks.find((m) => m.r === mine)?.right).map((q) => q.id) : []
	);
	const learn = $derived(
		`/learn/${encodeURIComponent(quiz.id)}?mode=learn&kind=${ready?.buses ? 'name' : quiz.kind}` +
			`&items=${missed.map(encodeURIComponent).join(',')}`
	);

	let open = $state<number | null>(null);
	// once the quiz is here: the first question someone missed, open
	let opened = false;
	$effect(() => {
		if (!openMiss || opened || !ready) return;
		opened = true;
		open = rows.find((q) => q.marks.some((m) => !m.right))?.n ?? null;
	});

	// a question's map, as the quiz drew it: a place in two steps on its part's own map; each
	// kept, so a room's new state finds the same one
	let areas = new Map<string, Promise<Area>>();
	let tries = $state(0);
	function areaOf(part: string | undefined, base: Area): Promise<Area> {
		void tries; // "Qayta urinish" asks again
		const key = part ?? '';
		let got = areas.get(key);
		if (!got) {
			got = part ? loadArea(part) : Promise.resolve(base);
			got.catch(() => areas.delete(key)); // asked again at the next tap
			areas.set(key, got);
		}
		return got;
	}
	// the wrong picks shown red: the same picks, the same list, so the map doesn't move again
	let shownWrongs: string[] = [];
	function wrongPicks(picks: string[], target: string) {
		const list = [...new Set(picks.filter((p) => p && p !== target))];
		const same = list.length === shownWrongs.length && list.every((p, i) => p === shownWrongs[i]);
		return same ? shownWrongs : (shownWrongs = list);
	}
	// what a racer picked, by its name; a missed first step of two names the part they chose
	function pickName(pick: string, area: Area, base: Area) {
		const name = tx(area.names[pick] ?? base.names[pick] ?? byPlace[pick]?.name) || '—';
		const capital = capitals ? tx(byPlace[pick]?.capital) : '';
		return capital ? `${name} — ${capital}` : name;
	}
</script>

<section class="review">
	<header class="title">
		<h2 class="section-title">{t('raceQuestionsTitle')}</h2>
		{#if onshare}<button
				class="chip share"
				onclick={onshare}
				aria-label={t('share')}
				title={t('share')}
				><svg viewBox="0 0 24 24" class="icon" aria-hidden="true"
					><path
						d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5"
					/></svg
				></button
			>{/if}
	</header>
	{#if ready}
		{@const base = ready.base}
		<div class="panel-list questions">
			{#each rows as q (q.n)}
				{@const line = byRoute[q.id]}
				<div class="q" class:open={open === q.n}>
					<button
						class="head"
						aria-expanded={open === q.n}
						onclick={() => (open = open === q.n ? null : q.n)}
					>
						{#if ready.buses}<b class="face number d">{line?.number ?? tx(q.item?.name)}</b>
						{:else if flags && q.item?.flag}<img
								class="face flag"
								src="/flags/{q.item.flag}.svg"
								alt=""
							/>
						{:else if metro}<span class="face"
								><PlaceInParent
									parent={base.slug}
									{metro}
									metroScene={metroFace(metro, q.id)}
									on="panel"
								/></span
							>
						{:else if q.item}<span class="face"
								><PlaceInParent place={q.target} on="panel" trim={!isWorldArea(base.slug)} /></span
							>{/if}
						<span class="about">
							<span class="name">
								{#if line}<b>{tx(line.from)} — {tx(line.to)}</b>
								{:else}<b class="d">{tx(q.item?.name) || '—'}</b>
									{#if capitals && q.item?.capital}<small>{tx(q.item.capital)}</small>{/if}{/if}
							</span>
							<span class="marks">
								{#each q.marks as m (m.r.player.id)}
									<Face
										player={m.r.player}
										class={m.right ? 'coin right' : 'coin'}
										title={m.r.player.name}
										role="img"
										aria-label="{m.r.player.name} {m.right ? '✓' : '✗'}"
										><i aria-hidden="true">{m.right ? '✓' : '✗'}</i></Face
									>
								{/each}
							</span>
						</span>
					</button>
					{#if open === q.n}
						{@const wrong = q.marks.filter((m) => !m.right)}
						{@const picks = wrongPicks(
							wrong.map((m) => m.pick),
							q.target
						)}
						{@const part = q.item?.part}
						{@const parentPicks = part
							? picks.filter((p) => base.drawing.shapes.some((s) => s.slug === p))
							: []}
						<div class="detail">
							{#if part && parentPicks.length}
								<div class="map">
									<Atlas
										area={base}
										parts={reviewParts(base, ready)}
										pill={false}
										zoomKey={false}
										wideMap={false}
										foot={12}
										correct={part}
										wrongs={parentPicks}
									/>
								</div>
							{/if}
							{#await areaOf(part, base)}
								<div class="map"></div>
							{:then area}
								<div class="map">
									{#if metro}<Atlas
											area={base}
											{metro}
											metroScene={reviewScene(
												metro,
												q.id,
												wrong.map((m) => m.pick)
											)}
											pill={false}
											zoomKey={false}
											wideMap={false}
											foot={12}
										/>{:else}<Atlas
											{area}
											parts={reviewParts(area, ready)}
											pill={false}
											zoomKey={false}
											wideMap={false}
											foot={12}
											correct={line ? '' : q.target}
											wrongs={line ? [] : picks.filter((p) => !parentPicks.includes(p))}
											reviewRoutes={line ? picks.flatMap((p) => byRoute[p] ?? []) : undefined}
											names={!!line}
											route={line}
										/>{/if}
								</div>
								{#if wrong.length}
									<ul class="misses">
										{#each wrong as m (m.r.player.id)}
											{@const flag =
												flags && m.pick.startsWith('country-')
													? m.pick.slice('country-'.length)
													: undefined}
											<li>
												<Face
													player={m.r.player}
													class="ring"
													ring={colorOf(m.r.player.id)}
													aria-hidden="true"><em class="pc"></em></Face
												>
												<span class="who">{m.r.player.name}</span>
												{#if !m.pick}<span class="pick late">{t('raceTimeUp')}</span>
												{:else if metro}{@const said = metroPickNames(metro, m.pick)}<span
														class="pick"
														>→ {#each said.taps as name, i (i)}{#if i}{said.joiner}{/if}<span
																class:last={i === said.taps.length - 1 && said.taps.length > 1}
																>{tx(name) || '—'}</span
															>{/each}</span
													>
												{:else if line}<span class="pick"
														>→ <b class="d">{byRoute[m.pick]?.number ?? '—'}</b></span
													>
												{:else}<span class="pick"
														>→ {#if flag}<img
																class="flag"
																src="/flags/{flag}.svg"
																alt=""
															/>{/if}{pickName(m.pick, area, base)}</span
													>{/if}
												{#if m.ms != null}<span class="time">⏱ {raceClock(m.ms)}</span>{/if}
											</li>
										{/each}
									</ul>
								{/if}
							{:catch}
								<p class="again">
									{t('err_network')}
									<button class="btn btn-ghost" onclick={() => tries++}>{t('retry')}</button>
								</p>
							{/await}
						</div>
					{/if}
				</div>
			{/each}
		</div>
		{#if missed.length}<a class="btn btn-chip learn" href={learn}>{t('raceLearnMissed')}</a>{/if}
		<!-- KADASTR: the mahallas' faces and maps carry their source under them. -->
		{#if base.credit}<MahallaCredit />{/if}
	{:else if failed}
		<p class="wait">
			{t('err_network')}
			<button class="btn btn-chip" onclick={() => attempt++}>{t('retry')}</button>
		</p>
	{:else}
		<p class="wait"><span class="spinner"></span>{t('waitABit')}</p>
	{/if}
</section>

<style>
	.review {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	/* the heading, and on the podium the race's share key at its right */
	.title {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.share {
		width: 44px;
		height: 44px;
		flex: none;
		display: grid;
		place-items: center;
		border-radius: 50%;
		transition: transform 0.1s var(--out);
	}
	.share:hover {
		background: color-mix(in srgb, var(--chip-bg), #fff 10%);
	}
	.share:active {
		transform: scale(0.92);
	}
	.wait {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 52px;
		color: var(--on-ground-2);
		font-weight: 600;
	}
	/* a question: a row that opens in place */
	.q {
		display: block;
		min-height: 0;
		padding: 0;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: 64px;
		padding: 10px 14px 10px 12px;
		border: none;
		background: none;
		color: var(--ink);
		text-align: left;
		transition: background 0.15s;
	}
	.head:hover {
		background: var(--panel-2);
	}
	.open {
		background: color-mix(in srgb, var(--gold) 18%, var(--panel));
		box-shadow: inset 4px 0 0 var(--gold);
	}
	.open .head:hover {
		background: none;
	}
	/* by night a gold tint goes olive: the panel's lighter step, the gold bar says it */
	:global(:root[data-theme='dark']) .open {
		background: var(--panel-2);
	}
	/* the question's face: the place in its parent, a flag, a bus's number */
	.face {
		width: 44px;
		height: 40px;
		flex: none;
	}
	.flag {
		display: block;
		aspect-ratio: 4 / 3;
		border-radius: 4px;
		border: 1px solid var(--seam);
		object-fit: cover;
	}
	.face.flag {
		height: 33px;
	}
	.number {
		display: grid;
		place-items: center;
		font-size: 22px;
		color: var(--ink);
	}
	/* the name, and the faces under it once they don't fit beside it */
	.about {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
	}
	.name {
		flex: 1 1 120px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
	}
	.name b {
		max-width: 100%;
		font-size: 16px;
		line-height: 1.15;
		overflow-wrap: break-word;
	}
	.name b.d {
		transform-origin: 0 75%;
	}
	.name small {
		font-size: 13px;
		font-weight: 600;
		color: var(--ink-3);
	}
	.marks {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 5px;
		margin-left: auto;
	}
	/* a racer's face, small, ringed and marked: green ✓ got it, red ✗ missed */
	.marks :global(.coin) {
		--mark: var(--red);
		position: relative;
		width: 28px;
		height: 28px;
		font-size: 16px;
		background: var(--panel-2);
		box-shadow: 0 0 0 2px var(--mark);
	}
	.marks :global(.coin.right) {
		--mark: var(--key);
	}
	.marks i {
		position: absolute;
		right: -5px;
		bottom: -5px;
		width: 15px;
		height: 15px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--mark);
		box-shadow: 0 0 0 1.5px var(--panel);
		color: var(--cap-ink);
		font: 900 9px/1 var(--f-text);
		font-style: normal;
	}
	/* opened: the question's map on the ground, as the quiz drew it, and who missed it */
	.detail {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 0 14px 14px 16px;
	}
	.map {
		height: clamp(190px, 32dvh, 280px);
		border-radius: var(--r-s);
		overflow: hidden;
		background:
			radial-gradient(120% 70% at 50% 20%, var(--ground-glow), transparent 65%),
			linear-gradient(180deg, var(--ground-top), var(--ground-bot));
	}
	.misses {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.misses li {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 15px;
		font-weight: 600;
		color: var(--ink);
	}
	.misses :global(.avatar) {
		width: 30px;
		height: 30px;
		font-size: 17px;
		background: var(--panel-2);
	}
	/* friends talk it over by name: "Ali → Latviya" */
	.who {
		flex: 0 1 auto;
		min-width: 0;
		max-width: 40%;
		font-weight: 800;
		overflow-wrap: break-word;
	}
	.pick {
		flex: 1;
		min-width: 0;
		overflow-wrap: break-word;
	}
	.pick .flag {
		display: inline-block;
		height: 15px;
		margin-inline-end: 5px;
		vertical-align: -2px;
	}
	.pick b {
		font-size: 18px;
	}
	/* a question of several taps ends at its first wrong one: the last tap, in red */
	.pick .last {
		color: var(--fg-danger);
	}
	.late {
		color: var(--ink-3);
	}
	.time {
		flex: none;
		color: var(--ink-3);
		font-size: 13px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.again {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		color: var(--ink-2);
	}
	.learn {
		align-self: center;
	}
</style>
