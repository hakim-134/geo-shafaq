<script lang="ts">
	// A duel's round result, as a band over the map: the two health bars where they stood over
	// the street, the round between them, and under each bar its player's score. The scores
	// count up from nothing, hold a beat, then the higher flies into the lower and becomes the
	// hit, "−1 234" (and "×1.5" springs up beside it when the winner's multiplier is above 1);
	// the hit flies up into the loser's bar, the bar slides down and its number springs. A tie:
	// both scores meet in the middle and burst, nobody is hurt. With reduced motion it shows how
	// it ends. Afterwards the scores stay, and the hit waits in the middle, pointing at whom it hit.
	// The one hit feels it: on their phone the screen's edges glow red once (the low clock's
	// glow) and the piece their bar lost flashes red before it drains; the winner's phone, none.
	import { onMount, untrack } from 'svelte';
	import { fmtNum } from '#lib/format.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { sfxCost, sfxGuess, sfxPin, sfxTick, vibrate } from '#lib/sfx.svelte.js';
	import HealthBar, { type BarSide } from './HealthBar.svelte';
	import { fmtMultiplier, showMultiplier, type DuelHit } from './duel.js';

	interface Props {
		pair: [BarSide, BarSide]; // as they are after the round, this phone's own player first
		before: [number, number]; // their health before it
		scores: [number, number];
		hit: DuelHit;
		loser: 0 | 1 | null; // which side the hit lands on; null: a tie
		n: number;
		start: number;
	}
	let { pair, before, scores, hit, loser, n, start }: Props = $props();

	type Phase = 'wait' | 'count' | 'clash' | 'hit' | 'fly' | 'done';
	const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
	let phase = $state<Phase>(still ? 'done' : 'wait');
	let landed = $state(still); // the bars show the health after the round
	let shown = $state<[number, number]>(untrack(() => (still ? [scores[0], scores[1]] : [0, 0])));
	let dx = $state(0); // from the left score to the right one, px

	const tie = $derived(loser === null);
	const winner = $derived(loser === null ? null : loser === 0 ? 1 : 0);
	// the multipliers before the round: the winner's was the hit's, a tie had both 0.5 lower
	const multBefore = (i: 0 | 1) =>
		loser === null
			? Math.max(1, pair[i].multiplier - 0.5)
			: i === winner
				? hit.multiplier
				: pair[i].multiplier;
	const bars = $derived<[BarSide, BarSide]>(
		landed
			? pair
			: [
					{ ...pair[0], health: before[0], multiplier: multBefore(0) },
					{ ...pair[1], health: before[1], multiplier: multBefore(1) }
				]
	);

	let cells: HTMLElement[] = $state([]);
	function measure() {
		const [a, b] = cells.map((c) => c?.getBoundingClientRect());
		if (a && b) dx = b.left + b.width / 2 - (a.left + a.width / 2);
	}

	onMount(() => {
		if (still) return;
		const timers: ReturnType<typeof setTimeout>[] = [];
		const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
		let raf = 0;
		at(250, () => {
			phase = 'count';
			const from = performance.now();
			let lastTick = 0;
			raf = requestAnimationFrame(function step(now) {
				const k = Math.min((now - from) / 750, 1);
				const e = 1 - Math.pow(1 - k, 3);
				shown = [Math.floor(scores[0] * e), Math.floor(scores[1] * e)];
				if (now - lastTick > 75 && k < 1 && (scores[0] || scores[1])) {
					lastTick = now;
					sfxTick(k);
				}
				if (k < 1) raf = requestAnimationFrame(step);
			});
		});
		at(1550, () => {
			measure();
			phase = 'clash';
			sfxGuess();
		});
		if (loser === null) {
			at(1930, () => {
				phase = 'hit';
				landed = true; // nobody is hurt, but both multipliers go up with the burst
				sfxPin();
			});
			at(2600, () => (phase = 'done'));
		} else {
			at(1930, () => {
				phase = 'hit';
				sfxPin();
			});
			at(2500, () => (phase = 'fly'));
			at(2900, () => {
				landed = true;
				sfxCost();
				if (pair[loser].you) vibrate(70);
			});
			at(3300, () => (phase = 'done'));
		}
		return () => {
			timers.forEach(clearTimeout);
			cancelAnimationFrame(raf);
		};
	});

	// where each score goes when they clash: the winner's into the loser's, or both to the middle
	function shift(i: 0 | 1): number {
		if (phase !== 'clash') return 0;
		if (tie) return i === 0 ? dx / 2 : -dx / 2;
		return i === winner ? (i === 0 ? dx : -dx) : 0;
	}
	const merged = $derived(phase === 'hit' || phase === 'fly');
	// the hit landed on this phone's own player
	const mine = $derived(landed && loser !== null && pair[loser].you);
</script>

{#if mine && !still}<div class="hurt-edges" aria-hidden="true"></div>{/if}
<div class="band">
	<div class="grid">
		<HealthBar side={bars[0]} {start} at="left" hurt={mine && loser === 0} />
		<div class="round cap">
			<b class="d">{n}</b>
			<small>{t('round').toLowerCase()}</small>
		</div>
		<HealthBar side={bars[1]} {start} at="right" hurt={mine && loser === 1} />

		{#each [0, 1] as const as i (i)}
			<div class="cell" style:grid-column={i === 0 ? 1 : 3} bind:this={cells[i]}>
				<b
					class="score d float"
					class:won={phase !== 'wait' && phase !== 'count' && winner === i}
					class:moving={phase === 'clash'}
					class:hidden={merged || phase === 'wait'}
					style:--x={`${shift(i)}px`}>{fmtNum(shown[i])}</b
				>
				{#if loser === i && merged}
					<span class="hit" class:fly={phase === 'fly'}>
						<b class="d">−{fmtNum(hit.hit)}</b>
						{#if showMultiplier(hit.multiplier)}<span class="mult d"
								>{fmtMultiplier(hit.multiplier)}</span
							>{/if}
					</span>
				{/if}
			</div>
		{/each}

		<!-- the middle: a tie's burst, then what the round did -->
		<div class="mid-note">
			{#if tie && merged}
				<i class="burst" aria-hidden="true"></i>
				<span class="tie d float">{t('duelTie')}</span>
			{:else if phase === 'done' && tie}
				<span class="tie quiet d">{t('duelTie')}</span>
			{:else if phase === 'done' && loser !== null}
				<span class="done-hit" class:to-right={loser === 1}>
					{#if loser === 0}<svg viewBox="0 0 24 24" aria-hidden="true"
							><path d="m15 6-6 6 6 6" /></svg
						>{/if}
					<b class="d">−{fmtNum(hit.hit)}</b>
					{#if loser === 1}<svg viewBox="0 0 24 24" aria-hidden="true"
							><path d="m9 6 6 6-6 6" /></svg
						>{/if}
				</span>
			{/if}
		</div>
	</div>
</div>

<style>
	/* the hit on this phone's own player: the screen's edges glow red once, as in a round's
	   last seconds (RoundView's low-time glow), over the whole result and through every tap */
	.hurt-edges {
		position: fixed;
		inset: 0;
		z-index: 3000;
		pointer-events: none;
		background: radial-gradient(
			ellipse at center,
			transparent 64%,
			color-mix(in srgb, var(--red) 22%, transparent) 86%,
			color-mix(in srgb, var(--red) 55%, transparent) 100%
		);
		box-shadow:
			inset 0 0 90px 18px var(--red-glow),
			inset 0 0 0 3px color-mix(in srgb, var(--red) 55%, transparent);
		opacity: 0;
		animation: hurt-pulse 1.5s ease-out both;
	}
	/* as strong as the clock's last seconds: a heartbeat, two quick beats, held a moment, gone */
	@keyframes hurt-pulse {
		0% {
			opacity: 0;
		}
		10% {
			opacity: 1;
		}
		22% {
			opacity: 0.7;
		}
		34%,
		68% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
	/* the band: the ground, the bars where they stood over the street */
	.band {
		padding: max(10px, env(safe-area-inset-top)) 10px 8px;
		background:
			radial-gradient(120% 140% at 50% 0%, var(--ground-glow), transparent 70%),
			linear-gradient(180deg, var(--ground-top), var(--ground-bot));
		color: var(--on-ground);
		box-shadow: 0 8px 18px var(--shade);
	}
	.grid {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
		grid-template-rows: auto 42px;
		align-items: start;
		column-gap: 6px;
		row-gap: 2px;
	}
	.round {
		display: grid;
		justify-items: center;
		align-self: start;
		min-width: 50px;
		margin-top: 3px;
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
	/* a score under its bar */
	.cell {
		grid-row: 2;
		position: relative;
		display: grid;
		place-items: center;
		height: 42px;
	}
	.score {
		font-size: 30px;
		line-height: 1;
		color: var(--on-ground);
		--x: 0px;
		transform: var(--lean) translateX(var(--x));
		transition:
			opacity 0.25s,
			color 0.2s;
	}
	.score.won {
		color: var(--gold-text);
	}
	.score.moving {
		transition:
			transform 0.38s cubic-bezier(0.55, 0, 0.9, 0.4),
			color 0.2s;
	}
	.score.hidden {
		opacity: 0;
		transition: none;
	}
	/* the hit: a red tile that pops where the scores met, then flies up into the bar */
	.hit {
		position: absolute;
		left: 50%;
		top: 50%;
		translate: -50% -50%;
		padding: 3px 12px 4px;
		border-radius: 12px;
		background: linear-gradient(180deg, #f2384a, #b5101f);
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.3),
			0 3px 0 #6e0612,
			0 0 24px var(--red-glow);
		color: #fff;
		white-space: nowrap;
		/* no fill after it: the flight's own transform then takes over */
		animation: hit-in 0.45s var(--spring);
	}
	.hit b {
		font-size: 26px;
		line-height: 1.1;
		text-shadow: 0 2px 0 rgba(70, 0, 10, 0.6);
	}
	.hit.fly {
		transition:
			transform 0.4s cubic-bezier(0.55, 0, 0.9, 0.4),
			opacity 0.4s ease-in;
		transform: translateY(-48px) scale(0.45);
		opacity: 0;
	}
	@keyframes hit-in {
		from {
			transform: scale(0.3);
			opacity: 0;
		}
		60% {
			transform: scale(1.18);
			opacity: 1;
		}
	}
	.mult {
		position: absolute;
		top: -14px;
		right: -16px;
		padding: 2px 7px;
		border-radius: 9px;
		background: linear-gradient(180deg, var(--gold-hi), var(--gold));
		box-shadow:
			0 2px 0 var(--gold-lo),
			0 0 0 2px var(--ring-deep);
		color: var(--gold-ink);
		font-size: 14px;
		line-height: 1.1;
		animation: mult-up 0.5s var(--spring) 0.12s both;
	}
	@keyframes mult-up {
		from {
			transform: var(--lean) translateY(10px) scale(0.2);
			opacity: 0;
		}
		to {
			transform: var(--lean) translateY(0) scale(1);
		}
	}
	/* the middle of the scores' row: a tie's burst and word, then the hit pointing at the hurt */
	.mid-note {
		grid-row: 2;
		grid-column: 1 / -1;
		position: absolute;
		left: 50%;
		top: 50%;
		translate: -50% -50%;
		display: grid;
		place-items: center;
		pointer-events: none;
	}
	.burst {
		position: absolute;
		width: 60px;
		height: 60px;
		border-radius: 50%;
		border: 4px solid var(--gold-hi);
		box-shadow: 0 0 22px var(--gold);
		animation: burst 0.6s var(--out) both;
	}
	@keyframes burst {
		from {
			transform: scale(0.2);
			opacity: 1;
		}
		to {
			transform: scale(2.2);
			opacity: 0;
		}
	}
	.tie {
		font-size: 24px;
		color: var(--gold-text);
		animation: tie-in 0.45s var(--spring) both;
	}
	.tie.quiet {
		font-size: 17px;
		color: var(--on-ground-2);
		animation: fade 0.3s ease both;
	}
	@keyframes tie-in {
		from {
			transform: var(--lean) scale(0.3);
			opacity: 0;
		}
		to {
			transform: var(--lean) scale(1);
		}
	}
	.done-hit {
		display: inline-flex;
		align-items: center;
		gap: 1px;
		padding: 2px 8px;
		border-radius: 10px;
		background: linear-gradient(180deg, #f2384a, #b5101f);
		box-shadow: 0 2px 0 #6e0612;
		color: #fff;
		white-space: nowrap;
		animation: fade 0.3s ease both;
	}
	.done-hit b {
		font-size: 15px;
	}
	.done-hit svg {
		width: 15px;
		height: 15px;
		fill: none;
		stroke: currentColor;
		stroke-width: 3;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}
	@media (min-width: 761px) {
		.band {
			padding: 14px 18px 10px;
		}
		.grid {
			grid-template-columns: minmax(0, 340px) 1fr minmax(0, 340px);
			column-gap: 12px;
			grid-template-rows: auto 50px;
		}
		.round {
			justify-self: center;
			min-width: 60px;
		}
		.round b {
			font-size: 26px;
		}
		.cell {
			height: 50px;
		}
		.score {
			font-size: 36px;
		}
		.hit b {
			font-size: 30px;
		}
		.done-hit b {
			font-size: 17px;
		}
	}
</style>
