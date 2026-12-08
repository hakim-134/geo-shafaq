<script lang="ts">
	// The 5 000 lab (hidden: nothing links here). The owner plays the three ways of the 5 000
	// moment over a round's result, his own or a friend's, and picks one; then this page goes,
	// with the two ways not picked. The place's face comes from the API. Its words are Uzbek only: it is the owner's page.
	import { onMount } from 'svelte';
	import FiveK from '#lib/game/FiveK.svelte';
	import ResultLayout from '#lib/game/ResultLayout.svelte';
	import {
		FIVE_K_MS,
		FIVE_K_WAY,
		type BadgeFrame,
		type FiveKVariant,
		type fiveKNames
	} from '#lib/game/five-k.svelte.js';
	import { flagSvg } from '#lib/map/map.js';
	import { unlockAudio } from '#lib/sfx.svelte.js';
	import { theme, toggleTheme } from '#lib/theme.svelte.js';
	import Star from '#lib/game/five-k/Star.svelte';

	const place = {
		street: { uz: 'Bunyodkor shoh ko‘chasi', ru: 'проспект Бунёдкор', en: 'Bunyodkor Avenue' },
		district: { uz: 'Chilonzor tumani', ru: 'Чиланзарский район', en: 'Chilanzar District' },
		city: { uz: 'Toshkent', ru: 'Ташкент', en: 'Tashkent' },
		slug: 'chilonzor-tumani'
	};
	const friendNames: ReturnType<typeof fiveKNames> = [{ id: 'aziza', name: 'Aziza', avatar: '🦊' }];

	const ways: { id: FiveKVariant; name: string; what: string }[] = [
		{ id: 'shafaq', name: 'Shafaq', what: 'Oltin tong otadi, nurlar taraladi' },
		{ id: 'zarba', name: 'Zarba', what: 'Chaqnaydi, silkinadi, yulduzlar sochiladi' },
		{ id: 'medal', name: 'Medal', what: 'Oltin medal aylanib tushadi, muhr bosiladi' }
	];
	let way = $state<FiveKVariant>(FIVE_K_WAY);
	let friend = $state(false);
	let take = $state(0); // each play is a new take: the moment starts again
	let playing = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function play(w = way) {
		const current = ++take;
		way = w;
		playing = false;
		clearTimeout(timer);
		await unlockAudio();
		if (current !== take) return;
		playing = true;
		timer = setTimeout(() => (playing = false), FIVE_K_MS);
	}

	function selectFriend(value: boolean) {
		friend = value;
		if (take) play();
	}

	// Keep the moment centred on the result badge's disc as the preview resizes.
	let ground = $state<HTMLDivElement>();
	let frame = $state<BadgeFrame>();
	function measure() {
		if (!ground) return;
		const r = ground.getBoundingClientRect();
		const left = r.left + scrollX;
		const top = r.top + scrollY;
		frame = {
			left,
			top,
			width: r.width,
			height: r.height,
			badge: { x: left + r.width / 2, y: top + r.height * 0.46 }
		};
	}
	onMount(() => {
		measure();
		const ro = new ResizeObserver(measure);
		if (ground) ro.observe(ground);
		return () => {
			ro.disconnect();
			take++; // discard any tap still waiting for audio
			clearTimeout(timer);
		};
	});
</script>

<svelte:head><title>5 000 · lab</title></svelte:head>

<ResultLayout legend={false}>
	{#snippet map()}
		<div class="ground" bind:this={ground}>
			<img
				class="flag"
				src={flagSvg()}
				alt=""
				width="44"
				height="52"
				style:left="calc(50% - 20px)"
				style:top="calc(46% - 19px)"
			/>
		</div>
		{#if playing && frame}
			{#key take}
				<FiveK
					{place}
					{frame}
					variant={way}
					{friend}
					names={friend ? friendNames : undefined}
					colorOf={() => 'var(--pick-2)'}
				/>
			{/key}
		{/if}
	{/snippet}

	<div class="lab">
		<div class="head">
			<div>
				<span class="kick-tag">5 000</span>
				<h1 class="d">Qaysi biri yoqadi?</h1>
			</div>
			<button class="icon-btn" onclick={toggleTheme} aria-label="Kun / tun">
				{theme.value === 'dark' ? '☀' : '☾'}
			</button>
		</div>
		<div class="tiles">
			{#each ways as w (w.id)}
				<button class="tile" aria-pressed={way === w.id} onclick={() => play(w.id)}>
					<span class="pic {w.id}" aria-hidden="true">
						{#if w.id === 'shafaq'}
							<i class="sky"></i><i class="sun"></i>
						{:else if w.id === 'zarba'}
							<i class="boom"></i><span class="spark"><Star /></span>
						{:else}
							<span class="medal"><Star /><i></i></span>
						{/if}
					</span>
					<b class="d">{w.name}</b>
					<span class="what">{w.what}</span>
					{#if w.id === FIVE_K_WAY}<span class="now">o‘yinda</span>{/if}
				</button>
			{/each}
		</div>
		<div class="segmented" role="group" aria-label="Kimning 5 000 i">
			<button aria-pressed={!friend} onclick={() => selectFriend(false)}>O‘zim</button>
			<button aria-pressed={friend} onclick={() => selectFriend(true)}>Do‘stim</button>
		</div>
	</div>

	{#snippet actions()}
		<button class="btn btn-primary" onclick={() => play()}
			><span class="lbl">Yana bir bor</span></button
		>
	{/snippet}
</ResultLayout>

<style>
	.ground {
		background:
			radial-gradient(120% 70% at 60% 45%, var(--ground-glow), transparent 60%),
			linear-gradient(180deg, var(--ground-top), var(--ground-bot));
	}
	.flag {
		position: absolute;
		filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.25));
	}
	.lab {
		display: grid;
		gap: 14px;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.head h1 {
		display: block;
		margin-top: 6px;
		font-size: 26px;
		color: var(--ink);
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
	}
	.tile {
		position: relative;
		display: grid;
		justify-items: center;
		align-content: start;
		gap: 4px;
		padding: 10px 6px 12px;
		border: none;
		border-radius: var(--r-m);
		background: var(--panel-2);
		color: var(--ink);
		box-shadow:
			inset 0 0 0 2px var(--panel-line),
			0 3px 0 var(--panel-lip);
		text-align: center;
		transition: transform 0.1s;
	}
	.tile:active {
		transform: scale(0.96);
	}
	.tile[aria-pressed='true'] {
		background: var(--panel);
		box-shadow:
			inset 0 0 0 3px var(--gold),
			0 3px 0 var(--gold-lo);
	}
	.tile b {
		font-size: 19px;
	}
	.what {
		font-size: 12px;
		line-height: 1.25;
		color: var(--ink-2);
	}
	.now {
		position: absolute;
		top: -8px;
		right: 6px;
		padding: 1px 7px;
		border-radius: 7px;
		background: var(--key);
		color: #fff;
		font-size: 11px;
		font-weight: 800;
	}
	/* each tile's little picture of its way */
	.pic {
		position: relative;
		width: 56px;
		height: 44px;
		display: grid;
		place-items: center;
	}
	.pic > * {
		grid-area: 1 / 1;
	}
	.shafaq .sky {
		width: 56px;
		height: 44px;
		border-radius: 10px;
		background: radial-gradient(
			120% 90% at 50% 115%,
			var(--gold-hi),
			var(--gold) 30%,
			color-mix(in srgb, var(--gold) 60%, var(--red)) 52%,
			transparent 80%
		);
	}
	.shafaq .sun {
		width: 26px;
		height: 13px;
		align-self: end;
		border-radius: 13px 13px 0 0;
		background: #fff;
		box-shadow: 0 0 12px var(--gold-hi);
	}
	.zarba .boom {
		width: 44px;
		height: 44px;
		background: radial-gradient(closest-side, #fff, var(--gold-hi) 40%, transparent);
	}
	.zarba .spark {
		width: 30px;
	}
	.medal {
		width: 42px;
		display: grid;
		place-items: center;
	}
	.medal > :global(*) {
		grid-area: 1 / 1;
	}
	.medal i {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: var(--plaque-b);
		box-shadow: 0 0 0 2px var(--gold-hi);
	}
	.segmented button {
		min-height: 40px;
	}

	@media (max-width: 760px) {
		.head h1 {
			font-size: 22px;
		}
		.lab {
			gap: 12px;
		}
	}
</style>
