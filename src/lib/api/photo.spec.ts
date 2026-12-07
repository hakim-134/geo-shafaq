import { afterEach, expect, it, vi } from 'vitest';
import { uploadPhoto } from './photo';

vi.mock('#lib/config.js', () => ({ apiUrl: () => 'http://localhost' }));
afterEach(() => vi.unstubAllGlobals());

it('sends the cropped JPEG bytes directly in an authenticated PUT', async () => {
	const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
	const me = { user: { photo: '/v1/photos/test.jpg' } };
	const fetch = vi.fn(async (request: Request) => {
		expect(request.method).toBe('PUT');
		expect(new URL(request.url).pathname).toBe('/v1/me/photo');
		expect(request.credentials).toBe('include');
		expect(request.headers.get('Content-Type')).toBe('image/jpeg');
		expect(await request.arrayBuffer()).toEqual(await jpeg.arrayBuffer());
		return Response.json(me);
	});
	vi.stubGlobal('fetch', fetch);
	expect(await uploadPhoto(jpeg)).toEqual(me);
	expect(fetch).toHaveBeenCalledOnce();
});
