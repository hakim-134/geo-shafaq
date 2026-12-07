// A racer's answers on their way to the server (P1111 3.6): one at a time and in order, as the
// server takes them, while the next question is already on screen. An answer that fails is
// tried again (the ones after it wait: the server takes answers only in order), unless
// `onfail` says it never will go through; then the queue stops.
import type { Schemas } from '#lib/api/client.js';

export type RaceAnswer = Schemas['RoomRaceAnswer'];

export function raceQueue(
	race: string,
	send: (answer: RaceAnswer) => Promise<unknown>,
	onfail: (error: unknown) => boolean, // true: try again
	retryMs = 2000
) {
	const waiting: RaceAnswer[] = [];
	let sending: Promise<void> | undefined;
	let stopped = false;
	async function drain() {
		while (waiting.length && !stopped) {
			try {
				await send(waiting[0]);
				waiting.shift();
			} catch (error) {
				if (stopped) break;
				if (!onfail(error)) stop();
				else await new Promise((r) => setTimeout(r, retryMs));
			}
		}
		sending = undefined;
	}
	function stop() {
		stopped = true;
		waiting.length = 0;
	}
	return {
		/** Sends this answer after the ones before it; returns at once. */
		push(answer: Omit<RaceAnswer, 'race'>) {
			if (stopped) return;
			waiting.push({ ...answer, race });
			sending ??= drain();
		},
		/** Resolves once everything pushed so far has gone (or the queue stopped). */
		settled: () => sending ?? Promise.resolve(),
		stop
	};
}
