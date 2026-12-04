<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { t } from '#lib/i18n/index.svelte.js';
	import { getQuiz } from '#lib/learn/save.js';
	import { cadastreTopic, loadArea } from '#lib/maps/area.js';
	import { busMap } from '#lib/maps/buses.js';
	import QuizSession from '#lib/learn/QuizSession.svelte';
	import type { Mode } from '#lib/learn/engine.js';
	let run = $state(0);
	const slug = $derived(page.params.quiz!);
	const mode = $derived(page.url.searchParams.get('mode') === 'test' ? 'test' : 'learn');
	const kind = $derived(page.url.searchParams.get('kind') === 'name' ? 'name' : 'find');
	async function load(slug: string) {
		const quiz = await getQuiz(slug);
		const buses = quiz.card.topic === 'buses';
		// KADASTR: each district quiz uses its topic’s drawing.
		const [base, lines] = await Promise.all([
			loadArea(quiz.card.area, false, cadastreTopic(quiz.card.topic)),
			buses ? busMap(quiz.card.area) : undefined
		]);
		return { quiz, base, buses: lines };
	}
	const request = $derived.by(() => {
		void run;
		void page.url.search;
		return load(slug);
	});
	function restart(nextMode: Mode, size: number) {
		const url = `/learn/${slug}?mode=${nextMode}&kind=${kind}&size=${size}`;
		if (url === page.url.pathname + page.url.search) run++;
		else void goto(url, { replace: true });
	}
</script>

<svelte:head><title>{t('tabLearn')} · GeoShafaq</title></svelte:head>
{#key request}
	{#await request}<div class="opening">
			<p>{t('waitABit')}</p>
			<a class="btn btn-chip" href="/learn">{t('quizMap')}</a>
		</div>
	{:then data}
		<QuizSession
			{...data}
			kind={data.buses ? 'name' : kind}
			{mode}
			size={Number(page.url.searchParams.get('size'))}
			onrestart={restart}
		/>
	{:catch}<div class="opening">
			<p>{t('err_network')}</p>
			<button class="btn btn-chip" onclick={() => run++}>{t('retry')}</button><a href="/learn"
				>{t('quizMap')}</a
			>
		</div>{/await}
{/key}

<style>
	.opening {
		min-height: 100dvh;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 12px;
	}
</style>
