import { api, ApiError, call } from './client.js';
import type { Key } from '#lib/i18n/index.svelte.js';

export function uploadPhoto(jpeg: Blob) {
	return call(
		api().PUT('/v1/me/photo', {
			// @ts-expect-error The generated binary request body is typed as a string.
			body: jpeg,
			bodySerializer: (body) => body,
			headers: { 'Content-Type': 'image/jpeg' }
		})
	);
}

export function photoError(error: unknown): Key {
	if (error instanceof ApiError) {
		switch (error.code) {
			case 'guest_photo':
			case 'bad_photo':
			case 'too_big':
			case 'photo_blocked':
			case 'rate_limited':
			case 'network':
				return `err_${error.code}`;
		}
	}
	return 'err_other';
}
