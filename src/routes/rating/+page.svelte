<script lang="ts">
	import { goto } from '$app/navigation';
	import { loadConfig, account } from '#lib/account.svelte.js';
	import { api, call, type Schemas } from '#lib/api/client.js';
	import SubPage from '#lib/components/SubPage.svelte';
	import Face from '#lib/components/Face.svelte';
	import { fmtNum } from '#lib/format.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { ensureSession, session } from '#lib/session.svelte.js';

	let ratings = $state<Schemas['Ratings']>();
	let failed = $state(false);
	let attempt = $state(0);
	const pinned = $derived(
		ratings?.you && !ratings.top.some((row) => row.user.id === ratings?.you?.user.id)
			? ratings.you
			: undefined
	);

	$effect(() => {
		void session.version;
		void attempt;
		const controller = new AbortController();
		const { signal } = controller;
		ratings = undefined;
		failed = false;
		async function load() {
			try {
				const config = await loadConfig();
				if (signal.aborted) return;
				if (!config) {
					failed = true;
					return;
				}
				if (!config.strangers) {
					void goto('/me', { replaceState: true });
					return;
				}
				await ensureSession();
				const board = await call(api().GET('/v1/ratings', { signal }));
				if (!signal.aborted) ratings = board;
			} catch {
				if (!signal.aborted) failed = true;
			}
		}
		void load();
		return () => controller.abort();
	});
</script>

{#snippet row(entry: Schemas['RatingRow'])}
	<a
		class="rating-row"
		class:mine={entry.user.id === session.me?.user.id}
		href={'/u/' + entry.user.id}
	>
		<span class="rank d">{fmtNum(entry.rank)}</span>
		<Face player={entry.user} />
		<span class="name">{entry.user.name}</span>
		<b class="value d">{fmtNum(entry.rating.value)}</b>
	</a>
{/snippet}
{#snippet own()}
	{#if pinned}<div class="panel-list">{@render row(pinned)}</div>{/if}
{/snippet}
<SubPage
	title={account.config?.strangers ? t('ratingBest') : ''}
	back={{ href: '/me', label: t('profile') }}
	footer={pinned ? own : undefined}
>
	{#if failed}<div class="empty-state">
			<p>{t('err_network')}</p>
			<button class="btn btn-chip" onclick={() => attempt++}>{t('retry')}</button>
		</div>
	{:else if !ratings}<span class="spinner"></span>
	{:else if ratings.top.length}
		<div class="panel-list">
			{#each ratings.top as entry (entry.user.id)}{@render row(entry)}{/each}
		</div>
	{:else}<p class="empty-state">{t('ratingEmpty')}</p>{/if}
</SubPage>

<style>
	.rating-row :global(.avatar) {
		width: 40px;
		height: 40px;
		font-size: 24px;
	}
	.rank {
		min-width: 2ch;
		color: var(--ink-3);
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
		font-weight: 700;
	}
	.mine {
		box-shadow: inset 4px 0 var(--gold);
		background: var(--panel-2);
	}
	/* the face keeps its round ground on the highlighted row, a shade deeper */
	.mine :global(.avatar) {
		background: color-mix(in srgb, var(--panel-2) 88%, var(--ink));
	}
	.value {
		font-size: 19px;
		color: var(--gold-on-panel);
	}
</style>
