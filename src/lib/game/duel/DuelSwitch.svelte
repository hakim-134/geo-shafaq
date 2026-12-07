<script lang="ts">
	// The host's one switch in the lobby: "Duel", and one quiet line under it saying what it is.
	// On: the room plays one against one until someone's health runs out. The server decides; the
	// switch shows what it says (a refusal puts it back).
	import { t } from '#lib/i18n/index.svelte.js';

	let {
		on,
		disabled = false,
		onchange
	}: { on: boolean; disabled?: boolean; onchange: (on: boolean) => void } = $props();
</script>

<label class="duel-switch" class:on>
	<span class="tile" aria-hidden="true">
		<svg viewBox="0 0 24 24"><path d="M13.5 2.5 5 13.5h6l-1 8 8.5-11h-6z" /></svg>
	</span>
	<span class="words">
		<b class="d">{t('duel')}</b>
		<small>{t('duelLine')}</small>
	</span>
	<input
		type="checkbox"
		class="toggle"
		checked={on}
		{disabled}
		onchange={(e) => {
			const want = e.currentTarget.checked;
			e.currentTarget.checked = on;
			onchange(want);
		}}
	/>
</label>

<style>
	.duel-switch {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 48px;
		padding: 4px 6px 4px 4px;
		border-radius: var(--r-s);
		color: var(--on-ground);
		cursor: pointer;
	}
	.duel-switch:hover {
		background: var(--chip-bg);
	}
	/* a small raised gold tile with a bolt: the duel's sign */
	.tile {
		width: 36px;
		height: 36px;
		flex: none;
		display: grid;
		place-items: center;
		border-radius: 11px;
		background: var(--chip-bg);
		box-shadow: inset 0 0 0 1.5px var(--chip-line);
		color: var(--on-ground-2);
		transition: background 0.2s;
	}
	.on .tile {
		background: linear-gradient(180deg, var(--gold-hi), var(--gold));
		box-shadow:
			inset 0 1.5px 0 rgba(255, 255, 255, 0.55),
			0 2px 0 var(--gold-lo);
		color: var(--gold-ink);
	}
	.tile svg {
		width: 20px;
		height: 20px;
		fill: currentColor;
		stroke: none;
	}
	.words {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 1px;
	}
	.words b {
		font-size: 17px;
		line-height: 1.1;
	}
	.words small {
		font-size: 13px;
		font-weight: 600;
		line-height: 1.2;
		color: var(--on-ground-3);
	}
	@media (max-height: 700px) and (max-width: 960px) {
		.duel-switch {
			min-height: 40px;
			padding-block: 2px;
		}
		.tile {
			width: 30px;
			height: 30px;
		}
	}
</style>
