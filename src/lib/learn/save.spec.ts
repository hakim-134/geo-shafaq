import { describe, expect, it, vi } from 'vitest';
import { saveAnswer } from './save';
import type { Schemas } from '#lib/api/client.js';

const post = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/client.js', () => ({
	api: () => ({ POST: post }),
	call: (value: Promise<unknown>) => value
}));
vi.mock('#lib/session.svelte.js', () => ({ ensureSession: vi.fn() }));

describe('saving quiz answers', () => {
	it('retries the same answer before sending queued answers and the finished test together', async () => {
		vi.useFakeTimers();
		try {
			let fail!: (reason: Error) => void;
			post
				.mockReturnValueOnce(
					new Promise((_, reject) => {
						fail = reject;
					})
				)
				.mockResolvedValueOnce({ known: 1 })
				.mockResolvedValueOnce({ known: 2 });
			const test = { size: 3, rights: 2, ms: 1250 };
			const answers = [true, false, true].map((right, index) => ({
				item: 'place-' + index,
				right
			}));
			const saves = answers.map((a, i) => saveAnswer('quiz', a, i === 2 ? test : undefined));
			expect(post).toHaveBeenCalledTimes(1);
			fail(new Error('offline'));
			await vi.runAllTimersAsync();
			expect(await Promise.all(saves)).toEqual([{ known: 1 }, { known: 2 }, { known: 2 }]);
			const bodies = post.mock.calls.map(([, request]) => request.body as Schemas['QuizAnswers']);
			expect(bodies).toEqual([
				{ answers: answers.slice(0, 1) },
				{ answers: answers.slice(0, 1) },
				{ answers: answers.slice(1), test }
			]);
		} finally {
			vi.useRealTimers();
		}
	});
});
