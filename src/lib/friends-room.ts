// The solo picker can play a zoomed-in place before it is added to the saved list.
import { api, call, send, ApiError, type Schemas } from '#lib/api/client.js';
import {
	forgetRoom,
	isCurrentRoom,
	readCurrentRoom,
	rememberRoom,
	rememberRoomRounds
} from '#lib/current-room.js';
import { loadChoice, rulesFor, testProviders } from '#lib/rules.js';
import { ensureSession, session } from '#lib/session.svelte.js';

let zoomedMap: string | undefined;
export function setFriendsMap(map: string | undefined) {
	zoomedMap = map;
}

export function takeFriendsMap() {
	const map = zoomedMap;
	zoomedMap = undefined;
	return map ?? loadChoice().map;
}

type RoomQuiz = Schemas['RoomQuiz'];

/** "Do‘stlar bilan" on an O‘rganish card (P1111 3.6): /friends?quiz=…&size=…&kind=… */
export function quizFromUrl(params: Pick<URLSearchParams, 'get'>): RoomQuiz | undefined {
	const id = params.get('quiz'),
		size = Number(params.get('size'));
	if (!id || !Number.isInteger(size) || size <= 0) return undefined;
	return { id, size, kind: params.get('kind') === 'name' ? 'name' : 'find' };
}

// If leaving fails, Retry finishes the same switch, including when the leave's reply was lost.
let replacement:
	{ version: number; key: string; old: string; finish: () => Promise<string> } | undefined;
let opening: { version: number; key: string; room: Promise<string> } | undefined;

// With a quiz, the host's own room between games takes it (the friends in it stay); any other
// room is left for a new one that races at it. Without one, the room keeps what it has.
export function openFriendsRoom(map: string, quiz?: RoomQuiz) {
	const version = session.version;
	const key = quiz ? `${map} ${quiz.id} ${quiz.size} ${quiz.kind}` : map;
	if (opening?.version === version && opening.key === key) return opening.room;

	const room = (async () => {
		const me = await ensureSession();
		if (me.user.banned) throw new ApiError('banned', 403);
		const code = readCurrentRoom();
		if (
			replacement?.version === version &&
			replacement.key === key &&
			(replacement.old === code || code === null)
		) {
			return replacement.finish();
		}
		let old: string | undefined;
		if (code) {
			const state = await call(api().GET('/v1/rooms/{code}', { params: { path: { code } } })).catch(
				(e) => {
					if (e instanceof ApiError && (e.code === 'no_room' || e.status === 404)) return null;
					throw e;
				}
			);
			if (state && isCurrentRoom(code, state)) {
				if (!quiz) return code;
				if (state.host === state.you && (state.phase === 'lobby' || state.phase === 'final')) {
					await call(
						api().POST('/v1/rooms/{code}/quiz', { params: { path: { code } }, body: { quiz } })
					);
					return code;
				}
				old = code;
			} else forgetRoom(code);
		}
		const choice = loadChoice();
		const state = await call(
			api().POST('/v1/rooms', {
				body: { map, rules: rulesFor(choice, testProviders()), quiz }
			})
		);

		async function finish() {
			// A room opened by an invite while this request was in flight takes precedence.
			if (old && session.version === version && readCurrentRoom() === old) {
				try {
					await send(api().POST('/v1/rooms/{code}/leave', { params: { path: { code: old } } }));
				} catch (e) {
					if (!(e instanceof ApiError && (e.code === 'no_room' || e.code === 'not_in_room')))
						throw e;
				}
				forgetRoom(old);
			}
			if (replacement?.finish === finish) replacement = undefined;
			if (session.version === version && !readCurrentRoom()) {
				rememberRoomRounds(state.code, state.you, choice.rounds);
				rememberRoom(state.code);
			}
			return state.code;
		}
		if (old) replacement = { version, key, old, finish };
		return finish();
	})();
	opening = { version, key, room };
	room.then(clear, clear);
	return room;

	function clear() {
		if (opening?.room === room) opening = undefined;
	}
}
