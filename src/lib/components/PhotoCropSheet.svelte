<script lang="ts">
	import { onMount } from 'svelte';
	import { on } from 'svelte/events';
	import Sheet from './Sheet.svelte';
	import { photoCrop, type Point } from './photo-crop.js';
	import { uploadPhoto, photoError } from '#lib/api/photo.js';
	import { setMe } from '#lib/session.svelte.js';
	import { t, type Key } from '#lib/i18n/index.svelte.js';

	let { file, onclose, onsaved }: { file: File; onclose: () => void; onsaved: () => void } =
		$props();
	let image = $state.raw<ImageBitmap>();
	let crop = $state.raw<ReturnType<typeof photoCrop>>();
	let canvas = $state<HTMLCanvasElement>();
	let error = $state<Key>();
	let sending = $state(false);

	onMount(() => {
		let closed = false;
		async function read() {
			try {
				let bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
				const { width, height } = bitmap;
				if (!closed && Math.max(width, height) > 2048) {
					bitmap.close();
					// The oriented long side determines the other side's proportional resize.
					bitmap = await createImageBitmap(file, {
						imageOrientation: 'from-image',
						...(width >= height ? { resizeWidth: 2048 } : { resizeHeight: 2048 }),
						resizeQuality: 'high'
					});
				}
				if (closed) {
					bitmap.close();
					return;
				}
				image = bitmap;
				crop = photoCrop(bitmap.width, bitmap.height);
			} catch {
				if (!closed) error = 'err_bad_photo';
			}
		}
		void read();
		return () => {
			closed = true;
			image?.close();
		};
	});

	$effect(() => {
		const ctx = canvas?.getContext('2d', { alpha: false });
		if (!ctx || !crop || !image) return;
		ctx.fillStyle = 'white';
		ctx.fillRect(0, 0, 512, 512);
		ctx.drawImage(image, crop.x, crop.y, crop.size, crop.size, 0, 0, 512, 512);
	});

	function move(from: Point, to: Point, zoom: number) {
		if (!image || !crop || sending) return;
		const anchor = { x: crop.x + from.x * crop.size, y: crop.y + from.y * crop.size };
		crop = photoCrop(image.width, image.height, crop.size / zoom, anchor, to);
	}

	function gestures(node: HTMLCanvasElement) {
		const points = new Map<number, Point>();
		function point(e: MouseEvent) {
			const rect = node.getBoundingClientRect();
			return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
		}
		function fingers() {
			const [a, b = a] = points.values();
			return {
				center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
				distance: Math.hypot(a.x - b.x, a.y - b.y)
			};
		}
		const release = (e: PointerEvent) => {
			points.delete(e.pointerId);
			if (node.hasPointerCapture(e.pointerId)) node.releasePointerCapture(e.pointerId);
		};
		const stopHint = () => node.getAnimations().forEach((animation) => animation.cancel());
		const off = [
			on(window, 'pointerdown', stopHint, { capture: true, once: true }),
			// The canvas owns the touch sequence, including any synthesized tap after lifting.
			on(node, 'touchstart', (e) => e.preventDefault(), { passive: false }),
			on(node, 'pointerdown', (e) => {
				if (e.button !== 0 || points.size >= 2) return;
				points.set(e.pointerId, point(e));
				node.setPointerCapture(e.pointerId);
			}),
			on(node, 'pointermove', (e) => {
				if (!points.has(e.pointerId)) return;
				const before = fingers();
				points.set(e.pointerId, point(e));
				const after = fingers();
				move(
					before.center,
					after.center,
					before.distance && after.distance ? after.distance / before.distance : 1
				);
			}),
			on(node, 'pointerup', release),
			on(node, 'pointercancel', release),
			on(node, 'lostpointercapture', (e) => points.delete(e.pointerId)),
			on(
				node,
				'wheel',
				(e) => {
					e.preventDefault();
					stopHint();
					const at = point(e);
					move(at, at, Math.exp(-e.deltaY * 0.002));
				},
				{ passive: false }
			)
		];
		return { destroy: () => off.forEach((remove) => remove()) };
	}

	// A tap after panning can arrive without a compatibility click. Activate on a fresh
	// stationary touch on the key, consuming its click so it can't fall through the sheet.
	let tapStart: Touch | undefined;
	function finishTap(e: TouchEvent & { currentTarget: HTMLButtonElement }) {
		const start = tapStart;
		tapStart = undefined;
		const end = e.changedTouches[0];
		if (!start || e.touches.length || end.identifier !== start.identifier) return;
		if (Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY) > 10) return;
		if (!e.currentTarget.contains(document.elementFromPoint(end.clientX, end.clientY))) return;
		e.preventDefault();
		e.currentTarget.click();
	}

	async function save() {
		if (!canvas || !image || sending) return;
		sending = true;
		error = undefined;
		try {
			const jpeg = await new Promise<Blob | null>((resolve) =>
				canvas!.toBlob(resolve, 'image/jpeg', 0.9)
			);
			if (!jpeg) {
				error = 'err_bad_photo';
				return;
			}
			setMe(await uploadPhoto(jpeg));
			onsaved();
		} catch (e) {
			error = photoError(e);
		} finally {
			sending = false;
		}
	}
</script>

<Sheet
	open
	onclose={() => {
		if (!sending) onclose();
	}}
	title={t('photo')}
>
	{#if image}
		<div class="window">
			<canvas bind:this={canvas} width="512" height="512" use:gestures></canvas>
		</div>
	{:else if !error}
		<span class="spinner"></span>
	{/if}
	{#if error}<p role="alert">{t(error)}</p>{/if}
	<button
		class="btn done"
		disabled={!image || sending}
		ontouchstart={(e) => (tapStart = e.touches.length === 1 ? e.touches[0] : undefined)}
		ontouchcancel={() => (tapStart = undefined)}
		ontouchend={finishTap}
		onclick={save}
	>
		{#if sending}<span class="spinner"></span>{/if}<span class="lbl">{t('ready')}</span>
	</button>
</Sheet>

<style>
	.window {
		position: relative;
		width: min(100%, 53dvh);
		margin: 0 auto;
		overflow: hidden;
		border-radius: var(--r-s);
	}
	canvas {
		display: block;
		width: 100%;
		height: auto;
		aspect-ratio: 1;
		touch-action: none;
		cursor: grab;
	}
	@media (prefers-reduced-motion: no-preference) {
		canvas {
			animation: crop-hint 0.8s ease-out;
		}
	}
	@keyframes crop-hint {
		0%,
		100% {
			transform: none;
		}
		50% {
			transform: translateX(max(-20px, -5%)) scale(1.1);
		}
	}
	canvas:active {
		cursor: grabbing;
	}
	.window::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: 50%;
		box-shadow: 0 0 0 100vmax var(--shade);
		pointer-events: none;
	}
	p {
		color: var(--fg-danger);
		margin-top: 12px;
	}
	.done {
		width: 100%;
		margin-top: 16px;
		--b-a: var(--gold-hi);
		--b-b: var(--gold);
		--b-c: var(--gold);
		--b-ink: var(--gold-ink);
		--b-lip: var(--gold-lo);
	}
</style>
