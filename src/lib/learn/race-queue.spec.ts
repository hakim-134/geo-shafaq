import { describe, it, expect } from 'vitest';
import { raceQueue, type RaceAnswer } from './race-queue';

// a server that answers when told to
function server() {
	const calls: { answer: RaceAnswer; ok: () => void; fail: (e: unknown) => void }[] = [];
	const send = (answer: RaceAnswer) =>
		new Promise<void>((ok, fail) => calls.push({ answer, ok, fail }));
	return { calls, send };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('the race queue', () => {
	it('sends answers one at a time, in order, without holding up the next push', async () => {
		const s = server();
		const q = raceQueue('first-race', s.send, () => true);
		q.push({ n: 1, pick: 'a' });
		q.push({ n: 2, pick: '' });
		q.push({ n: 3, pick: 'c' });
		await tick();
		expect(s.calls.map((c) => c.answer.n)).toEqual([1]);
		s.calls[0].ok();
		await tick();
		expect(s.calls.map((c) => c.answer.n)).toEqual([1, 2]);
		s.calls[1].ok();
		await tick();
		s.calls[2].ok();
		await q.settled();
		expect(s.calls.map((c) => c.answer)).toEqual([
			{ race: 'first-race', n: 1, pick: 'a' },
			{ race: 'first-race', n: 2, pick: '' },
			{ race: 'first-race', n: 3, pick: 'c' }
		]);
	});

	it('tries a failed answer again before the ones after it', async () => {
		const s = server();
		const q = raceQueue('first-race', s.send, () => true, 0);
		q.push({ n: 1, pick: 'a' });
		q.push({ n: 2, pick: 'b' });
		await tick();
		s.calls[0].fail(new Error('network'));
		await tick();
		await tick();
		expect(s.calls.map((c) => c.answer)).toEqual([
			{ race: 'first-race', n: 1, pick: 'a' },
			{ race: 'first-race', n: 1, pick: 'a' }
		]);
		s.calls[1].ok();
		await tick();
		s.calls[2].ok();
		await q.settled();
		expect(s.calls.map((c) => c.answer.n)).toEqual([1, 1, 2]);
	});

	it('stops when an answer can never go through', async () => {
		const s = server();
		const failed: unknown[] = [];
		const q = raceQueue('first-race', s.send, (e) => (failed.push(e), false));
		q.push({ n: 1, pick: 'a' });
		q.push({ n: 2, pick: 'b' });
		await tick();
		s.calls[0].fail('wrong_phase');
		await q.settled();
		q.push({ n: 3, pick: 'c' });
		await tick();
		expect(failed).toEqual(['wrong_phase']);
		expect(s.calls.map((c) => c.answer.n)).toEqual([1]);
	});
});
