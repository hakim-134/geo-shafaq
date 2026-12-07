<script lang="ts">
	import { goto } from '$app/navigation';
	import { openSignIn } from '#lib/account.svelte.js';
	import Sheet from '#lib/components/Sheet.svelte';
	import { fmtNum } from '#lib/format.js';
	import { t, tx } from '#lib/i18n/index.svelte.js';
	import { COUNTRY, type NewPick } from '#lib/maps/picks.js';
	import PlaceInParent from '#lib/maps/PlaceInParent.svelte';
	import { unlockAudio } from '#lib/sfx.svelte.js';
	import { session } from '#lib/session.svelte.js';
	import { searchUrl } from './match.js';

	let { pick, disabled }: { pick?: NewPick; disabled: boolean } = $props();
	let sheet = $state<'choose' | 'fair' | null>(null);
	const place = $derived(pick?.place ? pick : undefined);

	function rated() {
		sheet = null;
		if (session.me?.user.guest) openSignIn('rated');
		else goto(searchUrl({ kind: 'rated' }));
	}
</script>

<button
	class="btn btn-chip stranger"
	{disabled}
	onclick={() => {
		unlockAudio();
		sheet = 'choose';
	}}
>
	<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"
		><path d="M14 2 4 14h7l-1 8 10-13h-7z" /></svg
	>
	{t('strangerDuel')}
</button>

<Sheet open={sheet === 'choose'} onclose={() => (sheet = null)} title={t('strangerDuel')}>
	<div class="choices">
		<button class="btn btn-ghost" onclick={rated}>
			<span class="map"><PlaceInParent parent={COUNTRY} on="panel" /></span>
			<span
				><strong>{t('ratedDuel')}</strong><small
					>{t('wholeCountry')} · {session.me?.user.guest
						? '🔒 ' + t('ratedLocked')
						: t('rating') + ' ' + fmtNum(session.me?.user.rating?.value ?? 1000)}</small
				></span
			>
		</button>
		<a class="btn btn-ghost" href={searchUrl({ kind: 'fun', place: place?.map })}>
			<span class="map"
				><PlaceInParent
					place={place?.face ?? place?.place}
					parent={place ? undefined : COUNTRY}
					on="panel"
				/></span
			>
			<span
				><strong>{t('funDuel')}</strong><small
					>{tx(place?.name) || t('wholeCountry')} · {t('unrated')}</small
				></span
			>
		</a>
		<button class="link-btn" onclick={() => (sheet = 'fair')}>{t('fairPlay')}</button>
	</div>
</Sheet>
<Sheet open={sheet === 'fair'} onclose={() => (sheet = 'choose')} title={t('fairPlay')}>
	<div class="fair">
		{#each ['fairAccounts', 'fairReport', 'fairSpeed', 'fairLimits'] as const as key (key)}<p>
				{t(key)}
			</p>{/each}
	</div>
</Sheet>

<style>
	.stranger {
		display: flex;
		margin: 8px auto 0;
		min-height: 42px;
		height: auto;
		font-size: 14px;
	}
	.choices,
	.fair {
		display: grid;
		gap: 12px;
	}
	.choices .btn {
		justify-content: flex-start;
		gap: 14px;
		text-align: start;
		height: auto;
		min-height: 74px;
		white-space: normal;
		text-transform: none;
	}
	.map {
		width: 60px;
		height: 48px;
		flex: none;
	}
	.choices small {
		display: block;
		font: 500 14px/1.4 var(--f-text);
		color: var(--ink-2);
	}
	.link-btn {
		justify-self: center;
		min-height: 44px;
	}
</style>
