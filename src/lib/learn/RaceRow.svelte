<script lang="ts">
	// One past quiz race with friends (P1111 3.6), a row of a milk list (`<div class="panel-list">`)
	// in GameRow's style: the quiz's face and its name as O‘rganish names it, when ("bugun 14:32")
	// and the other racers' faces, small and overlapping (four, then "+2"), so two races at one
	// quiz look different at a glance; at the right the right answers big over the place small.
	// It opens the race.
	import Face from '#lib/components/Face.svelte';
	import type { Schemas } from '#lib/api/client.js';
	import PlaceInParent from '#lib/maps/PlaceInParent.svelte';
	import { isWorldArea } from '#lib/maps/area.js';
	import { quizName } from '#lib/learn/name.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { fmtDay, fmtTime } from '#lib/format.js';

	// day: say which day (off under a day's heading)
	let { race, day = true }: { race: Schemas['RaceListItem']; day?: boolean } = $props();
	const when = $derived((day ? fmtDay(race.startedAt) + ' ' : '') + fmtTime(race.startedAt));
	const others = $derived(race.others.slice(0, 4));
	const more = $derived(race.players - 1 - others.length);
</script>

<a class="race-row" href={`/race/${race.id}`}>
	<span class="face">
		<PlaceInParent
			place={race.quiz.area.slug}
			trim={!isWorldArea(race.quiz.area.slug)}
			on="panel"
		/>
	</span>
	<span class="what">
		<b class="name d">{quizName(race.quiz, race.quiz.area)}</b>
		<span class="meta">
			<span class="when">{when}</span>
			{#if others.length}
				<span class="others">
					{#each others as u (u.id)}<Face
							player={u}
							title={u.name}
							role="img"
							aria-label={u.name}
						/>{/each}{#if more > 0}<span class="more">+{more}</span>{/if}
				</span>
			{/if}
		</span>
	</span>
	<span class="score">
		<b class="d">✓ {race.rights}<span class="of">/{race.quiz.size}</span></b>
		<!-- the place only among others: alone in a room it says nothing -->
		{#if race.players > 1}
			<span class="place" class:top={race.place === 1}>{t('racePlace', { n: race.place })}</span>
		{/if}
	</span>
</a>

<style>
	.race-row {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 68px;
		padding: 10px 16px;
		color: var(--ink);
		text-decoration: none;
	}
	.face {
		width: 42px;
		height: 42px;
		flex: none;
	}
	.what {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 3px;
	}
	.name {
		max-width: 100%;
		font-size: 16.5px;
		line-height: 1.15;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meta {
		display: flex;
		align-items: center;
		gap: 8px;
		max-width: 100%;
	}
	.when {
		font-size: 13px;
		font-weight: 600;
		color: var(--ink-3);
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	/* the other racers: small faces overlapping, each cut out of the panel by a thin ring */
	.others {
		display: flex;
		align-items: center;
		min-width: 0;
	}
	.others :global(.avatar) {
		width: 24px;
		height: 24px;
		font-size: 14px;
		box-shadow: 0 0 0 2px var(--panel);
	}
	.others :global(.avatar) + :global(.avatar) {
		margin-left: -6px;
	}
	.more {
		margin-left: 5px;
		font-size: 12.5px;
		font-weight: 800;
		color: var(--ink-3);
		font-variant-numeric: tabular-nums;
	}
	.score {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 4px;
		flex: none;
	}
	.score b {
		font-size: 19px;
		line-height: 1;
		white-space: nowrap;
	}
	.of {
		font-size: 14px;
		color: var(--ink-3);
	}
	.place {
		font-size: 13px;
		font-weight: 700;
		color: var(--ink-3);
		white-space: nowrap;
	}
	/* the first place in the panel's gold */
	.place.top {
		color: var(--gold-on-panel);
	}
</style>
