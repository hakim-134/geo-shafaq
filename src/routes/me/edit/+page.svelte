<script lang="ts">
	// The player's name and picture: what friends see in a room and on the result table. On top,
	// the face as the top bar shows it (a gold coin, with the frame they wear) and the name under
	// it, changing as they type and pick; then the name, the faces to pick from, one key to save.
	import Face from '#lib/components/Face.svelte';
	import { untrack } from 'svelte';
	import PhotoCropSheet from '#lib/components/PhotoCropSheet.svelte';
	import { photoError } from '#lib/api/photo.js';
	import { goto } from '$app/navigation';
	import SubPage from '#lib/components/SubPage.svelte';
	import { api, call, ApiError } from '#lib/api/client.js';
	import { ensureSession, session, setMe } from '#lib/session.svelte.js';
	import { account, loadConfig, openSignIn } from '#lib/account.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { showToast } from '#lib/toast.svelte.js';

	let name = $state('');
	let avatar = $state('');
	let nameError = $state(false);
	let saving = $state(false);

	let input: HTMLInputElement;
	let file = $state<File>();
	let usePhoto = $state(true);
	const user = $derived(session.me?.user);
	const chosenPhoto = $derived(usePhoto ? user?.photo : undefined);

	loadConfig();
	ensureSession().catch(() => showToast(t('err_network')));
	// Keep edits through a photo upload, and start fresh if sign-in switches accounts.
	const userId = $derived(user?.id);
	$effect(() => {
		if (!userId) return;
		untrack(() => {
			name = user?.name ?? '';
			avatar = user?.avatar ?? '';
			usePhoto = true;
		});
	});

	function pickPhoto() {
		if (!user || saving) return;
		if (user.guest) {
			openSignIn('photo');
		} else if (user.photo && !usePhoto) {
			usePhoto = true;
		} else {
			input.click();
		}
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (saving || file || !user) return;
		saving = true;
		nameError = false;
		try {
			const removePhoto = user.photo && !usePhoto;
			setMe(await call(api().POST('/v1/me/profile', { body: { name: name.trim(), avatar } })));
			if (removePhoto) setMe(await call(api().DELETE('/v1/me/photo')));
			await goto('/me', { state: { profileSaved: true } });
		} catch (err) {
			if (err instanceof ApiError && err.code === 'bad_name') nameError = true;
			else showToast(t(photoError(err)));
		} finally {
			saving = false;
		}
	}
</script>

<SubPage title={t('editNameAvatar')} back={{ href: '/me', label: t('profile') }}>
	{#snippet footer()}
		<button
			class="btn btn-primary save"
			type="submit"
			form="profile-edit"
			disabled={!user || saving || !!file || name.trim().length < 2}
		>
			<span class="lbl">{t('save')}</span>
		</button>
	{/snippet}
	<form id="profile-edit" onsubmit={save}>
		<div class="preview">
			{#key avatar}
				<Face
					class="face"
					player={{ avatar, photo: chosenPhoto }}
					frame={session.me?.user.prefs?.frame}
				/>
			{/key}
			<b class="d float">{name || '…'}</b>
		</div>

		<label class="field-label" for="name">{t('nameLabel')}</label>
		<input
			id="name"
			class="field"
			class:bad={nameError}
			bind:value={name}
			disabled={saving}
			maxlength="24"
			autocomplete="nickname"
			spellcheck="false"
		/>
		<p class="field-note" class:bad={nameError}>{nameError ? t('badName') : t('nameHelp')}</p>

		<div class="field-label pick-label">{t('avatarLabel')}</div>
		<input
			type="file"
			accept="image/*"
			hidden
			bind:this={input}
			onchange={() => {
				file = input.files?.[0];
				input.value = '';
			}}
		/>
		<div class="avatars panel" role="radiogroup" aria-label={t('avatarLabel')}>
			<button
				class="photo-tile"
				type="button"
				role="radio"
				aria-checked={!!chosenPhoto}
				aria-label={t('photo')}
				title={t('photo')}
				disabled={saving || !user}
				onclick={pickPhoto}
			>
				{#if user?.photo}
					<Face player={user} />
				{:else}
					<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"
						><path d="M3 7h4l2-3h6l2 3h4v13H3z" /><circle cx="12" cy="13" r="4" /></svg
					>
					<span class="photo-label">{t('photo')}</span>
					{#if user?.guest}<small aria-hidden="true">🔒</small>{/if}
				{/if}
			</button>
			{#each account.config?.avatars ?? [] as a (a)}
				<button
					type="button"
					role="radio"
					aria-checked={!chosenPhoto && avatar === a}
					disabled={saving}
					onclick={() => {
						avatar = a;
						usePhoto = false;
					}}>{a}</button
				>
			{/each}
		</div>
		{#if user?.photo && !usePhoto}<p class="field-note">{t('removePhotoNote')}</p>{/if}
	</form>
</SubPage>

{#if file}
	<PhotoCropSheet
		{file}
		onclose={() => (file = undefined)}
		onsaved={() => {
			usePhoto = true;
			file = undefined;
		}}
	/>
{/if}

<style>
	/* the face as friends will see it: the top bar's gold coin, big, the name floating under it */
	.preview {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 14px;
		margin: 0 0 26px;
		text-align: center;
	}
	.preview :global(.face) {
		width: 104px;
		height: 104px;
		font-size: 56px;
		background: linear-gradient(180deg, var(--gold-hi), var(--gold));
		box-shadow:
			inset 0 3px 0 rgba(255, 255, 255, 0.6),
			0 6px 0 var(--gold-lo),
			0 16px 26px rgba(0, 0, 0, 0.28);
		animation: pop-in 0.3s var(--spring);
	}
	.preview b {
		max-width: 100%;
		font-size: 30px;
		line-height: 1.15;
		color: var(--on-ground);
		overflow-wrap: anywhere;
	}
	.field.bad {
		box-shadow:
			inset 0 0 0 2.5px var(--red),
			0 3px 0 var(--panel-lip);
	}
	.field-note.bad {
		color: var(--red-on-ground);
		font-weight: 700;
	}
	.pick-label {
		margin-top: 22px;
	}
	/* the faces to pick from: milk tiles on a milk card; the chosen one is a gold coin */
	.avatars {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(52px, 1fr));
		gap: 10px;
		padding: 14px;
	}
	.avatars button {
		aspect-ratio: 1;
		border: none;
		border-radius: 50%;
		background: var(--panel-2);
		font-size: 28px;
		line-height: 1;
		box-shadow: 0 3px 0 var(--panel-lip);
		transition: transform 0.1s var(--out);
	}
	.photo-tile {
		position: relative;
		display: grid;
		place-items: center;
		padding: 0;
		color: var(--ink);
	}
	.photo-tile:has(.photo-label) {
		align-content: center;
	}
	.photo-label {
		font-size: 11px;
		font-weight: 700;
	}
	.photo-tile :global(.avatar) {
		width: 100%;
		height: 100%;
	}
	.photo-tile .icon {
		width: 26px;
		height: 26px;
	}
	.photo-tile small {
		position: absolute;
		right: 0;
		bottom: 0;
		font-size: 14px;
	}
	.avatars button:active {
		transform: translateY(2px) scale(0.95);
	}
	.avatars button[aria-checked='true'] {
		background: linear-gradient(180deg, var(--gold-hi), var(--gold));
		box-shadow:
			inset 0 2px 0 rgba(255, 255, 255, 0.6),
			0 3px 0 var(--gold-lo),
			0 0 0 3px color-mix(in srgb, var(--gold) 45%, transparent);
		animation: boing 0.4s var(--out);
	}
	.save {
		width: 100%;
	}
</style>
