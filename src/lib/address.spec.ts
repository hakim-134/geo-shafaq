import { describe, expect, it } from 'vitest';
import { gameAddress, roomAddress } from './address.js';

const room = { code: 'DCXVD', map: { slug: 'tashkent-streets' }, results: [] };
const duel = { start: 6000, sides: [] };
const quiz = { id: 'uz-regions', kind: 'find', size: 5 } as const;

describe('game addresses', () => {
	it('uses the whole map, including mixes, and the displayed round or final', () => {
		expect(gameAddress('123', 'mix-abc', 2)).toBe('/game/123?mode=game&place=mix-abc#round-2');
		expect(gameAddress('123', 'tashkent-streets', 'result')).toBe(
			'/game/123?mode=game&place=tashkent-streets#result'
		);
	});

	it('omits the hash until the first round is known and encodes each value', () => {
		expect(gameAddress('a/b', 'a&b', undefined)).toBe('/game/a%2Fb?mode=game&place=a%26b');
	});
});

describe('room addresses', () => {
	it('describes the lobby and keeps a duel with friends on the room path', () => {
		expect(roomAddress({ ...room, phase: 'lobby' })).toBe(
			'/room/DCXVD?mode=game&place=tashkent-streets#lobby'
		);
		expect(roomAddress({ ...room, duel, phase: 'playing', round: { n: 3 } })).toBe(
			'/room/DCXVD?mode=duel&place=tashkent-streets#round-3'
		);
	});

	it('keeps the scored round on the reveal and moves to result at the final', () => {
		const stranger = {
			...room,
			stranger: {},
			duel,
			map: { slug: 'uzbekistan' },
			results: [{ n: 3 }]
		};
		expect(roomAddress({ ...stranger, phase: 'result' })).toBe(
			'/duel/DCXVD?mode=duel&place=uzbekistan#round-3'
		);
		expect(roomAddress({ ...stranger, phase: 'final' })).toBe(
			'/duel/DCXVD?mode=duel&place=uzbekistan#result'
		);
	});

	it('uses the quiz card and the individual question, then the waiting board and podium', () => {
		const race = { ...room, quiz };
		expect(roomAddress({ ...race, phase: 'lobby' })).toBe(
			'/room/DCXVD?mode=race&quiz=uz-regions&kind=find#lobby'
		);
		expect(roomAddress({ ...race, quiz: { ...quiz, kind: 'name' }, phase: 'playing' }, 4)).toBe(
			'/room/DCXVD?mode=race&quiz=uz-regions&kind=name#round-4'
		);
		expect(roomAddress({ ...race, phase: 'playing' }, 'result')).toBe(
			'/room/DCXVD?mode=race&quiz=uz-regions&kind=find#result'
		);
		expect(roomAddress({ ...race, phase: 'final' }, 4)).toBe(
			'/room/DCXVD?mode=race&quiz=uz-regions&kind=find#result'
		);
	});
});
