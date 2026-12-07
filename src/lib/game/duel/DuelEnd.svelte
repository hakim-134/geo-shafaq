<script lang="ts">
	// The end of a duel, in place of the podium. The winner's face large: on the winner's phone
	// "G‘ALABA!" in gold with confetti; on the other phone the same face with "Bu safar Ali",
	// never a red "you lost". A draw: both faces, "Durang". Under the words the two health bars
	// as the duel left them (the round's own bars), then the duel round by round: score · hit ·
	// score, the hit pointing at whom it hit; a tap on a round shows it alone on the map.
	import type { Snippet } from 'svelte';
	import type { RoomPlayer, Schemas } from '#lib/api/client.js';
	import Face from '#lib/components/Face.svelte';
	import Confetti from '../Confetti.svelte';
	import { fmtNum } from '#lib/format.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { sfxFanfare, sfxStep } from '#lib/sfx.svelte.js';
	import HealthBar, { type BarSide } from './HealthBar.svelte';
	import { fmtMultiplier, showMultiplier, type DuelRow } from './duel.js';

	type EndSide = BarSide & { rating?: Schemas['DuelRating'] };

	interface Props {
		pair: readonly [EndSide, EndSide]; // this phone's own player first
		outcome: 'win' | 'other' | 'draw';
		winner?: RoomPlayer;
		opponent?: string;
		rows: DuelRow[];
		start: number; // the health each began with
		map?: Snippet; // a phone keeps the map in reach above the rounds
		pick?: number | null; // the round shown alone on the map (its index)
	}
	let {
		pair,
		outcome,
		winner,
		opponent,
		rows,
		start,
		map,
		pick = $bindable(null)
	}: Props = $props();

	let party = $state(false);
	$effect(() => {
		const timers = [
			setTimeout(
				() => (outcome === 'win' ? sfxFanfare() : sfxStep(outcome === 'draw' ? 1 : 0)),
				350
			)
		];
		if (outcome === 'win') timers.push(setTimeout(() => (party = true), 500));
		return () => timers.forEach(clearTimeout);
	});
</script>

{#snippet profile(player: RoomPlayer | undefined, child: Snippet)}
	{#if player && player.id === opponent}
		<a href={'/u/' + player.id} aria-label={player.name}>{@render child()}</a>
	{:else}
		{@render child()}
	{/if}
{/snippet}

<div class="duel-end">
	<div class="hero">
		{#if outcome === 'draw'}
			<div class="faces two">
				{#each pair as s, i (i)}{#snippet face()}<Face
							player={s.player}
							fallback="?"
							class="ring"
							ring={s.ring}><em class="pc"></em></Face
						>{/snippet}{@render profile(s.player, face)}{/each}
			</div>
			<h1 class="d float">{t('duelDraw')}</h1>
		{:else}
			<div class="faces">
				{#snippet face()}
					<Face
						player={winner}
						fallback="?"
						class="ring"
						ring={pair.find((s) => s.player?.id === winner?.id)?.ring}
						><em class="pc"></em><span class="crown" aria-hidden="true">👑</span></Face
					>
				{/snippet}{@render profile(winner, face)}
			</div>
			{#if outcome === 'win'}
				<h1 class="d float victory">{t('duelVictory')}</h1>
			{:else}
				<h1 class="d float">{t('duelThisTime', { name: winner?.name ?? '' })}</h1>
			{/if}
		{/if}
		<div class="bars">
			{#each pair as side, i (i)}
				{@const rating = side.rating}
				<div class="bar-column">
					{#snippet bar()}<HealthBar {side} {start} at={i === 0 ? 'left' : 'right'} />{/snippet}
					{@render profile(side.player, bar)}
					{#if rating}
						{@const change = rating.after - rating.before}
						<!-- the rated duel's prize, named: "Reyting 1 016 +16"; a loss stays quiet, never red -->
						<p class="rating-change" class:gain={change > 0}>
							<span>{t('rating')}</span>
							<b class="d">{fmtNum(rating.after)}</b>
							{#if change}<em class="d">{change < 0 ? '−' : '+'}{fmtNum(Math.abs(change))}</em>{/if}
						</p>
					{/if}
				</div>
			{/each}
		</div>
	</div>

	{@render map?.()}
	<section class="rounds">
		<h2 class="section-title">{t('rounds')}</h2>
		<div class="panel-list list">
			<div class="head">
				<span></span>
				{#each pair as s, i (i)}
					{#if i === 1}<span></span>{/if}
					<span class="who" class:you={s.you}
						>{#snippet face()}<Face player={s.player} fallback="?" class="ring" ring={s.ring}
								><em class="pc"></em></Face
							>{/snippet}{@render profile(s.player, face)}<span>{s.player?.name ?? ''}</span></span
					>
				{/each}
			</div>
			{#each rows as r, i (r.n)}
				<button
					class="row"
					aria-pressed={pick === i}
					onclick={() => (pick = pick === i ? null : i)}
					style:animation-delay={`${700 + i * 70}ms`}
				>
					<span class="n d">{r.n}</span>
					{#each [0, 1] as const as k (k)}
						{#if k === 1}
							<span class="hit">
								{#if r.loser === null}
									<span class="even">=</span>
								{:else}
									<span class="chip-hit">
										{#if r.loser === 0}<svg viewBox="0 0 24 24" aria-hidden="true"
												><path d="m15 6-6 6 6 6" /></svg
											>{/if}<b class="d">−{fmtNum(r.hit)}</b>{#if r.loser === 1}<svg
												viewBox="0 0 24 24"
												aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg
											>{/if}
									</span>
									{#if showMultiplier(r.multiplier)}<small class="d"
											>{fmtMultiplier(r.multiplier)}</small
										>{/if}
								{/if}
							</span>
						{/if}
						<span class="side" class:won={r.loser !== null && r.loser !== k}>
							<b class="d">{fmtNum(r.scores[k])}</b>
						</span>
					{/each}
				</button>
			{/each}
		</div>
	</section>
</div>

{#if party}<Confetti />{/if}

<style>
	a {
		display: block;
		color: inherit;
		text-decoration: none;
	}
	.bar-column {
		min-width: 0;
	}
	.rating-change {
		display: flex;
		justify-content: center;
		align-items: baseline;
		gap: 6px;
		margin-top: 6px;
		font-size: 14px;
		color: var(--on-ground-2);
	}
	.rating-change b {
		font-size: 18px;
		color: var(--on-ground);
	}
	.rating-change em {
		font-style: normal;
		font-size: 15px;
		color: var(--on-ground-3);
	}
	.rating-change.gain em {
		color: var(--gold-text);
	}
	.duel-end {
		display: flex;
		flex-direction: column;
		gap: 22px;
	}
	/* the winner's face, large, rising; the words under it floating on the ground */
	.hero {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
		padding-top: 18px;
		text-align: center;
	}
	.faces {
		display: flex;
		gap: 18px;
		animation: face-in 0.6s var(--spring) 0.1s both;
	}
	.faces :global(.avatar) {
		width: 116px;
		height: 116px;
		font-size: 64px;
		background: var(--tile-a);
		box-shadow:
			0 0 0 5px var(--gold),
			0 6px 0 5px var(--gold-lo),
			0 18px 36px var(--shade);
	}
	.faces.two :global(.avatar) {
		width: 92px;
		height: 92px;
		font-size: 50px;
		box-shadow:
			0 5px 0 color-mix(in srgb, var(--tile-b) 70%, var(--stack)),
			0 14px 28px var(--shade);
	}
	.crown {
		position: absolute;
		top: -34px;
		left: 50%;
		translate: -50% 0;
		font-size: 36px;
		filter: drop-shadow(0 3px 0 var(--stack-2));
		animation: crown-in 0.5s var(--spring) 0.6s both;
	}
	@keyframes face-in {
		from {
			transform: translateY(40px) scale(0.6);
			opacity: 0;
		}
	}
	@keyframes crown-in {
		from {
			transform: translateY(-20px) scale(0.4);
			opacity: 0;
		}
	}
	h1 {
		max-width: 100%;
		font-size: 32px;
		line-height: 1.15;
		color: var(--on-ground);
		overflow-wrap: break-word;
		animation: title-in 0.5s var(--spring) 0.35s both;
	}
	h1.victory {
		font-size: 46px;
		color: var(--gold-text);
	}
	@keyframes title-in {
		from {
			transform: var(--lean) scale(0.4);
			opacity: 0;
		}
		60% {
			transform: var(--lean) scale(1.1);
			opacity: 1;
		}
		to {
			transform: var(--lean) scale(1);
		}
	}
	/* the health as the duel left it: the round's own two bars, side by side */
	.bars {
		align-self: stretch;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
		margin-top: 4px;
		text-align: left;
		animation: fade 0.4s ease 0.5s both;
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}

	/* the duel round by round: a milk card of rows, the two players' faces over their columns */
	.rounds {
		display: flex;
		flex-direction: column;
		gap: 12px;
		animation: fade 0.4s ease 0.6s both;
	}
	.list > * {
		display: grid;
		grid-template-columns: 26px minmax(0, 1fr) 92px minmax(0, 1fr);
		align-items: center;
		gap: 8px;
		padding: 8px 12px;
	}
	.head {
		min-height: 0;
		padding-block: 10px 8px;
		background: var(--panel-2);
	}
	.who {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		min-width: 0;
		font-size: 13px;
		font-weight: 700;
		color: var(--ink-2);
	}
	.who > span {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.who.you > span {
		color: var(--gold-on-panel);
	}
	.who :global(.avatar) {
		width: 32px;
		height: 32px;
		font-size: 18px;
		background: var(--panel);
	}
	.row {
		min-height: 56px;
		border: none;
		background: none;
		color: var(--ink);
		text-align: center;
		animation: rise 0.4s var(--out) both;
		transition: background 0.15s;
	}
	.row[aria-pressed='true'] {
		background: color-mix(in srgb, var(--gold) 18%, var(--panel));
		box-shadow: inset 4px 0 0 var(--gold);
	}
	:global(:root[data-theme='dark']) .row[aria-pressed='true'] {
		background: var(--panel-2);
	}
	/* the round's number: a gold coin like its badge on the map */
	.n {
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background: linear-gradient(180deg, var(--gold-hi), var(--gold));
		box-shadow:
			inset 0 1.5px 0 rgba(255, 255, 255, 0.55),
			0 2px 0 var(--gold-lo);
		color: var(--gold-ink);
		font-size: 14px;
		line-height: 26px;
		text-align: center;
	}
	.side {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		min-width: 0;
	}
	.side b {
		font-size: 18px;
		color: var(--ink);
	}
	.side.won b {
		color: var(--gold-on-panel);
	}
	.hit {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
	}
	.chip-hit {
		display: inline-flex;
		align-items: center;
		padding: 2px 7px;
		border-radius: 9px;
		background: linear-gradient(180deg, #f2384a, #b5101f);
		box-shadow: 0 2px 0 #6e0612;
		color: #fff;
		white-space: nowrap;
	}
	.chip-hit b {
		font-size: 14px;
	}
	.chip-hit svg {
		width: 13px;
		height: 13px;
		fill: none;
		stroke: currentColor;
		stroke-width: 3;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.hit small {
		font-size: 12px;
		color: var(--gold-on-panel);
	}
	.even {
		font-size: 20px;
		font-weight: 800;
		color: var(--ink-3);
	}
	/* On short phones the face and title share a line so the full map clears the keys. */
	@media (max-width: 760px) and (max-height: 800px) {
		.hero {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			gap: 10px 16px;
			padding-top: 10px;
		}
		.faces :global(.avatar),
		.faces.two :global(.avatar) {
			width: 64px;
			height: 64px;
			font-size: 36px;
		}
		h1,
		h1.victory {
			font-size: 28px;
		}
		.bars {
			grid-column: 1 / -1;
		}
	}
	@media (min-width: 761px) {
		h1 {
			font-size: 40px;
		}
		h1.victory {
			font-size: 56px;
		}
		.faces :global(.avatar) {
			width: 132px;
			height: 132px;
			font-size: 72px;
		}
	}
</style>
