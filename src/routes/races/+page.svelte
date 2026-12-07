<script lang="ts">
	// All the player's quiz races with friends (P1111 3.6), ten to a page, newest first, as the
	// games' history is: a small white heading for each day and that day's races as rows on a milk
	// panel. The page is in the address (?page=2) and the pager under the list says which.
	import { page as here } from '$app/state';
	import SubPage from '#lib/components/SubPage.svelte';
	import Pager from '#lib/components/Pager.svelte';
	import RaceRow from '#lib/learn/RaceRow.svelte';
	import { api, call, type Schemas } from '#lib/api/client.js';
	import { ensureSession, session } from '#lib/session.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { fmtDay } from '#lib/format.js';

	type RaceListItem = Schemas['RaceListItem'];
	const PER_PAGE = 10;

	let races = $state<RaceListItem[]>([]);
	let total = $state(0);
	let loading = $state(true);
	let failed = $state(false);

	const page = $derived(Math.max(1, Number(here.url.searchParams.get('page')) || 1));
	const pages = $derived(Math.max(1, Math.ceil(total / PER_PAGE)));

	let lastVersion: number | undefined;
	let request = 0;
	$effect(() => {
		if (lastVersion !== session.version) {
			lastVersion = session.version;
			races = [];
			total = 0;
		}
		void load(page);
	});

	async function load(p: number) {
		const token = ++request;
		loading = true;
		failed = false;
		try {
			await ensureSession();
			if (token !== request) return;
			const res = await call(
				api().GET('/v1/me/races', { params: { query: { limit: PER_PAGE, page: p } } })
			);
			if (token !== request) return;
			races = res.races;
			total = res.total;
		} catch {
			if (token !== request) return;
			failed = true;
		}
		loading = false;
	}

	// the races of each day together
	const days = $derived.by(() => {
		const out: { day: string; races: RaceListItem[] }[] = [];
		for (const r of races) {
			const day = fmtDay(r.startedAt);
			if (out.at(-1)?.day === day) out.at(-1)!.races.push(r);
			else out.push({ day, races: [r] });
		}
		return out;
	});
</script>

<SubPage title={t('raceHistory')} back={{ href: '/me', label: t('profile') }}>
	<div class="days" class:dim={loading && races.length > 0}>
		{#each days as d (d.day)}
			<section>
				<h2 class="day">{d.day}</h2>
				<div class="panel-list">
					{#each d.races as r (r.id)}<RaceRow race={r} day={false} />{/each}
				</div>
			</section>
		{/each}
	</div>

	{#if failed}
		<div class="empty-state">
			<p>{t('err_network')}</p>
			<button class="btn btn-chip" onclick={() => load(page)}
				><span class="lbl">{t('retry')}</span></button
			>
		</div>
	{:else if loading && !races.length}
		<div class="spin"><span class="spinner"></span></div>
	{:else if !races.length}
		<!-- no races yet: no empty count, only the way to one -->
		<div class="empty-state">
			<a class="btn btn-primary" href="/friends"><span class="lbl">{t('friends')}</span></a>
		</div>
	{/if}

	<div class="pager">
		<Pager {page} {pages} href={(p) => (p === 1 ? '/races' : `/races?page=${p}`)} />
	</div>
</SubPage>

<style>
	.days {
		display: flex;
		flex-direction: column;
		gap: 22px;
		transition: opacity 0.15s;
	}
	.days.dim {
		opacity: 0.5;
	}
	/* the day: small white capitals on the ground over its panel */
	.day {
		margin: 0 0 10px 4px;
		font-family: var(--f-disp);
		font-weight: 900;
		font-size: 13px;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--on-ground-2);
	}
	.spin {
		display: flex;
		justify-content: center;
		padding: 24px;
		color: var(--on-ground-2);
	}
	.pager {
		margin-top: 28px;
	}
</style>
