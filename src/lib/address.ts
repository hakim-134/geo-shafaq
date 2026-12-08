import type { RoomState } from './api/client.js';

type Position = number | 'lobby' | 'result' | undefined;

function address(path: string, query: Record<string, string>, position: Position) {
	const hash = typeof position === 'number' ? 'round-' + position : position;
	return path + '?' + new URLSearchParams(query) + (hash ? '#' + hash : '');
}

export function gameAddress(id: string, place: string, position: number | 'result' | undefined) {
	return address('/game/' + encodeURIComponent(id), { mode: 'game', place }, position);
}

type Room = Pick<RoomState, 'code' | 'phase' | 'stranger' | 'duel' | 'quiz'> & {
	map: { slug: string };
	round?: { n: number };
	results: { n: number }[];
};

export function roomAddress(room: Room, question?: number | 'result') {
	const path = (room.stranger ? '/duel/' : '/room/') + encodeURIComponent(room.code);
	let position: Position;
	switch (room.phase) {
		case 'lobby':
			position = 'lobby';
			break;
		case 'final':
			position = 'result';
			break;
		case 'playing':
			position = room.quiz ? question : room.round?.n;
			break;
		case 'result':
			position = room.results.at(-1)?.n ?? room.round?.n;
			break;
	}
	if (room.quiz) {
		return address(path, { mode: 'race', quiz: room.quiz.id, kind: room.quiz.kind }, position);
	}
	return address(path, { mode: room.duel ? 'duel' : 'game', place: room.map.slug }, position);
}
