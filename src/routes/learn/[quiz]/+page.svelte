<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { t } from '#lib/i18n/index.svelte.js';
	import { loadQuiz } from '#lib/learn/load.js';
	import { isMetroTopic, metroKind } from '#lib/maps/metro.js';
	import QuizSession from '#lib/learn/QuizSession.svelte';
	import type { Mode } from '#lib/learn/engine.js';
	let run = $state(0);
	const slug = $derived(page.params.quiz!);
	const mode = $derived(page.url.searchParams.get('mode') === 'test' ? 'test' : 'learn');
	const kind = $derived(page.url.searchParams.get('kind') === 'name' ? 'name' : 'find');
	const request = $derived.by(() => {
		void run;
		void page.url.search;
		return loadQuiz(slug);
	});
	function restart(metro: boolean, nextMode: Mode, size: number, replay = false) {
		const query = new URLSearchParams({ mode: nextMode });
		if (!metro) query.set('kind', kind);
		query.set('size', String(size));
		const items = page.url.searchParams.get('items');
		if (items && replay) query.set('items', items);
		const url = `/learn/${slug}?${query}`;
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
			kind={isMetroTopic(data.quiz.card.topic)
				? metroKind(data.quiz.card.topic)
				: data.buses
					? 'name'
					: kind}
			{mode}
			size={Number(page.url.searchParams.get('size'))}
			only={page.url.searchParams.get('items')?.split(',')}
			onrestart={(...args) => restart(!!data.metro, ...args)}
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
