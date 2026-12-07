<script lang="ts">
	// A duel's lobby: in place of the row of faces, two seats facing each other with a gold "VS"
	// between them: the host (👑) on the left, the friend on the right. While the host is alone
	// the friend's seat is the invite (a tap shares the room's link), the room's number plate
	// and its QR key small under it; once the friend sits there, they go. A duel is for two:
	// with more in the room a kind line says so under the seats.
	import type { RoomPlayer } from '#lib/api/client.js';
	import Face from '#lib/components/Face.svelte';
	import RoomPlate from '#lib/components/RoomPlate.svelte';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { Snippet } from 'svelte';

	interface Props {
		host?: RoomPlayer;
		friend?: RoomPlayer;
		you: string;
		crowded: boolean; // more than two in the room
		colorOf: (id: string) => string;
		onseat: (p: RoomPlayer) => void; // a tap on a face: the own one renames, the host's tools…
		oninvite: () => void;
		inviteIcon: Snippet;
		code: string;
		copied?: boolean; // a laptop copied the link: the seat says so
		onqr: () => void;
	}
	let {
		host,
		friend,
		you,
		crowded,
		colorOf,
		onseat,
		oninvite,
		inviteIcon,
		code,
		copied = false,
		onqr
	}: Props = $props();
</script>

<section class="duel-seats" aria-label={t('duel')}>
	<div class="seats">
		{#snippet seat(p: RoomPlayer | undefined, crown: boolean)}
			{#if p}
				<button
					class="seat"
					class:off={!p.online}
					class:me={p.id === you}
					onclick={() => onseat(p)}
					aria-label={p.id === you ? t('changeName') : p.name}
				>
					<Face player={p} class="ring" ring={colorOf(p.id)}
						><em class="pc"></em>{#if crown}<span class="crown" aria-hidden="true">👑</span
							>{/if}</Face
					>
					<!-- a guest's own name takes a pencil: a tap renames -->
					<span class="name"
						>{p.name}{#if p.guest && p.id === you}&nbsp;<svg
								class="icon pencil"
								viewBox="0 0 24 24"
								aria-hidden="true"><path d="m4 16-1 5 5-1L20 8l-4-4zM14 6l4 4" /></svg
							>{/if}</span
					>
				</button>
			{:else}
				<div class="free">
					<button class="seat empty" onclick={oninvite} aria-label={t('inviteTitle')}>
						<span class="avatar hole">{@render inviteIcon()}</span>
						<span class="name">{copied ? t('linkCopied') : t('duelFriendSeat')}</span>
					</button>
					<div class="plate-row">
						<RoomPlate {code} />
						<button class="icon-btn qr" onclick={onqr} aria-label={t('qrCode')}>
							<svg viewBox="0 0 24 24" class="icon" aria-hidden="true">
								<rect x="3.5" y="3.5" width="7" height="7" rx="1" />
								<rect x="13.5" y="3.5" width="7" height="7" rx="1" />
								<rect x="3.5" y="13.5" width="7" height="7" rx="1" />
								<path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM18 14h2.5M14 18v2.5" />
							</svg>
						</button>
					</div>
				</div>
			{/if}
		{/snippet}
		{@render seat(host, true)}
		<span class="vs d float" aria-hidden="true">VS</span>
		{@render seat(friend, false)}
	</div>
	{#if crowded}<p class="crowded">{t('err_duel_two')}</p>{/if}
</section>

<style>
	.duel-seats {
		display: grid;
		gap: 4px;
		padding-top: 8px;
	}
	/* the faces on one line, VS level with them; the free seat's plate hangs under it */
	.seats {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
		align-items: start;
		gap: 10px;
	}
	.seat {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		min-width: 0;
		padding: 4px 0;
		border: none;
		background: none;
		color: var(--on-ground);
		animation: pop-in 0.45s var(--spring) both;
	}
	.seat.off {
		opacity: 0.5;
	}
	/* a face: a big milk disc with a lip, as the lobby's faces */
	.seat :global(.avatar) {
		width: 62px;
		height: 62px;
		font-size: 34px;
		background: var(--tile-a);
		box-shadow:
			0 4px 0 color-mix(in srgb, var(--tile-b) 70%, var(--stack)),
			0 10px 18px var(--shade);
		transition:
			transform 0.1s var(--out),
			box-shadow 0.1s var(--out);
	}
	.seat:active :global(.avatar) {
		transform: translateY(3px);
		box-shadow:
			0 1px 0 color-mix(in srgb, var(--tile-b) 70%, var(--stack)),
			0 4px 8px var(--shade);
	}
	.crown {
		position: absolute;
		top: -12px;
		right: -6px;
		font-size: 19px;
		transform: rotate(18deg);
		filter: drop-shadow(0 2px 0 var(--stack-2));
	}
	/* the friend's seat while it is free: the invite's dashed circle */
	.seat .hole {
		border: 2.5px dashed var(--chip-line);
		background: var(--chip-bg);
		box-shadow: none;
		color: var(--on-ground-2);
	}
	.seat .hole :global(.icon) {
		width: 28px;
		height: 28px;
	}
	.seat.empty:hover .hole {
		border-color: var(--on-ground);
		color: var(--on-ground);
	}
	.name {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 14px;
		font-weight: 700;
		text-shadow: 0 1px 0 var(--stack-2);
	}
	.me .name {
		color: var(--gold-text);
	}
	.pencil {
		width: 13px;
		height: 13px;
		vertical-align: middle;
	}
	.empty .name {
		color: var(--on-ground-2);
		font-weight: 600;
	}
	.vs {
		margin-top: 18px;
		font-size: 34px;
		line-height: 1;
		color: var(--gold-text);
		animation: vs-in 0.5s var(--spring) 0.15s both;
	}
	@keyframes vs-in {
		from {
			transform: var(--lean) scale(0.3);
			opacity: 0;
		}
		to {
			transform: var(--lean) scale(1);
		}
	}
	/* the free seat: the invite, and the room's plate with its QR key, small, under it */
	.free {
		display: grid;
		justify-items: center;
		gap: 2px;
		min-width: 0;
	}
	.plate-row {
		display: flex;
		align-items: center;
		gap: 5px;
	}
	.plate-row :global(.plate) {
		zoom: 0.64;
	}
	.qr {
		width: 32px;
		height: 32px;
		border-radius: 10px;
	}
	.qr .icon {
		width: 18px;
		height: 18px;
	}
	.crowded {
		text-align: center;
		font-size: 13px;
		font-weight: 600;
		color: var(--on-ground-2);
	}
	@media (max-height: 700px) and (max-width: 960px) {
		.duel-seats {
			padding-top: 2px;
		}
		.seat :global(.avatar) {
			width: 50px;
			height: 50px;
			font-size: 28px;
		}
		.vs {
			margin-top: 15px;
			font-size: 28px;
		}
	}
</style>
