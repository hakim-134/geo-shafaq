<script lang="ts">
	// A duel's round, over the street: the two health bars in the top corners (this phone's own
	// player on the left) and, between them, the round. Once one player has guessed, the round's
	// place is the countdown: "15" in a pill, gold, then red and beating under ten, the same on
	// both phones (the red edges glow only for the one still guessing: RoundView's own). With a
	// time limit in the rules the clock is there from the start, calm until its last 15 s.
	import { t } from '#lib/i18n/index.svelte.js';
	import { fmtClock } from '#lib/format.js';
	import HealthBar, { type BarSide } from './HealthBar.svelte';

	let {
		pair,
		start,
		n,
		left
	}: {
		pair: [BarSide, BarSide];
		start: number;
		n: number;
		left: number | null; // seconds on the clock; null: no clock yet
	} = $props();

	const sec = $derived(left === null ? null : Math.max(Math.ceil(left), 0));
</script>

<div class="duel-hud">
	<HealthBar side={pair[0]} {start} at="left" />
	<div class="mid">
		{#if sec !== null}
			<div
				class="count cap"
				class:warn={sec <= 15 && sec > 10}
				class:low={sec <= 10}
				role="timer"
				aria-label={fmtClock(sec)}
			>
				<span class="d">{sec > 59 ? fmtClock(sec) : sec}</span>
			</div>
		{:else}
			<div class="round cap">
				<b class="d">{n}</b>
				<small>{t('round').toLowerCase()}</small>
			</div>
		{/if}
	</div>
	<HealthBar side={pair[1]} {start} at="right" />
</div>

<style>
	.duel-hud {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
		align-items: start;
		gap: 6px;
		pointer-events: none;
	}
	.mid {
		display: grid;
		justify-items: center;
		padding-top: 3px;
	}
	/* the round: a small capsule, the number over the word */
	.round {
		display: grid;
		justify-items: center;
		min-width: 50px;
		padding: 5px 8px 6px;
		border-radius: var(--r-s);
	}
	.round b {
		font-size: 22px;
		line-height: 1;
		text-shadow: 0 2px 0 var(--cap-lip);
	}
	.round small {
		margin-top: 2px;
		font-size: 11px;
		font-weight: 600;
		line-height: 1;
		color: var(--cap-ink-2);
	}
	/* the clock: a dark pill, gold for the last 15 s, red and beating under ten */
	.count {
		display: grid;
		place-items: center;
		min-width: 54px;
		height: 48px;
		padding: 0 12px;
		border-radius: 999px;
		font-size: 28px;
		line-height: 1;
		text-shadow: 0 2px 0 var(--cap-lip);
		white-space: nowrap;
		animation: count-in 0.4s var(--spring) both;
	}
	.count.warn {
		background: linear-gradient(180deg, var(--gold-hi), var(--gold));
		color: var(--gold-ink);
		text-shadow: 0 1px 0 rgba(255, 255, 255, 0.4);
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.6),
			0 3px 0 var(--gold-lo),
			0 10px 20px rgba(0, 0, 0, 0.25);
	}
	.count.low {
		background: linear-gradient(180deg, #f2384a, #b5101f);
		color: #fff;
		text-shadow: 0 2px 0 rgba(70, 0, 10, 0.6);
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.3),
			0 3px 0 #6e0612,
			0 0 30px var(--red-glow);
		animation: beat 1s var(--spring) infinite;
	}
	@keyframes count-in {
		from {
			transform: scale(0.4);
			opacity: 0;
		}
	}
	@keyframes beat {
		0%,
		45%,
		100% {
			transform: scale(1);
		}
		10% {
			transform: scale(1.1);
		}
		22% {
			transform: scale(1.02);
		}
		32% {
			transform: scale(1.08);
		}
	}
	@media (min-width: 761px) {
		.duel-hud {
			grid-template-columns: minmax(0, 340px) 1fr minmax(0, 340px);
			gap: 12px;
		}
		.round {
			min-width: 60px;
		}
		.round b {
			font-size: 26px;
		}
		.count {
			min-width: 64px;
			height: 54px;
			font-size: 32px;
		}
	}
</style>
