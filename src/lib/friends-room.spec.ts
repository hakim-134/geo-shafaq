import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openFriendsRoom } from './friends-room';
import { readCurrentRoom, rememberRoom } from './current-room';

vi.mock('#lib/config.js', () => ({ apiUrl: () => 'http://localhost' }));
vi.mock('#lib/session.svelte.js', () => ({
	ensureSession: async () => ({ user: { banned: false } }),
	session: { version: 0 }
}));

const request = vi.fn<typeof fetch>();
const old = 'ABC23';
const next = 'DEF45';
const open = () => openFriendsRoom('map', { id: 'quiz', kind: 'find', size: 3 });
const paths = () => request.mock.calls.map(([input]) => new URL((input as Request).url).pathname);

describe('replacing a friends room', () => {
	beforeEach(() => {
		const values = new Map<string, string>();
		vi.stubGlobal('window', {
			localStorage: {
				getItem: (key: string) => values.get(key) ?? null,
				setItem: (key: string, value: string) => values.set(key, value),
				removeItem: (key: string) => values.delete(key)
			},
			dispatchEvent: vi.fn()
		});
		vi.stubGlobal('fetch', request);
		rememberRoom(old);
		request
			.mockReset()
			.mockResolvedValueOnce(
				Response.json({ code: old, joined: true, host: 'friend', you: 'me', phase: 'playing' })
			);
	});
	afterEach(() => vi.unstubAllGlobals());

	it('keeps the current room and reports a failed creation without leaving', async () => {
		request.mockResolvedValueOnce(Response.json({ code: 'too_many_rooms' }, { status: 429 }));
		await expect(open()).rejects.toMatchObject({ code: 'too_many_rooms' });
		expect(paths()).toEqual([`/v1/rooms/${old}`, '/v1/rooms']);
		expect(readCurrentRoom()).toBe(old);
	});

	it('retries an unconfirmed leave using the room already created', async () => {
		request
			.mockResolvedValueOnce(Response.json({ code: next, you: 'me' }))
			.mockRejectedValueOnce(new Error('lost reply'));
		await expect(open()).rejects.toMatchObject({ code: 'network' });
		expect(readCurrentRoom()).toBe(old);

		request.mockResolvedValueOnce(Response.json({ code: 'not_in_room' }, { status: 403 }));
		await expect(open()).resolves.toBe(next);
		expect(paths()).toEqual([
			`/v1/rooms/${old}`,
			'/v1/rooms',
			`/v1/rooms/${old}/leave`,
			`/v1/rooms/${old}/leave`
		]);
		expect(readCurrentRoom()).toBe(next);
	});
});
