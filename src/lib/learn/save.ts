import { api, call, type Schemas } from '#lib/api/client.js';
import { ensureSession } from '#lib/session.svelte.js';

type Entry = {
	quiz: string;
	answer: Schemas['QuizAnswer'];
	test?: Schemas['QuizTest'];
	resolve: (card: Schemas['QuizCard']) => void;
	reject: (e: unknown) => void;
};
const pending: Entry[] = [];
let writing: Promise<void> | undefined;

// Keep order across questions and even across a quick exit and replay. A test result
// travels with its last answer, which also closes the batch.
async function drain() {
	while (pending.length) {
		const batch = [pending.shift()!];
		while (batch.length < 50 && pending[0]?.quiz === batch[0].quiz && !batch.at(-1)!.test)
			batch.push(pending.shift()!);
		const body = { answers: batch.map((e) => e.answer), test: batch.at(-1)!.test };
		for (let attempt = 0; ; attempt++) {
			try {
				const card = await call(
					api().POST('/v1/learn/{quiz}/answers', {
						params: { path: { quiz: batch[0].quiz } },
						body
					})
				);
				batch.forEach((e) => e.resolve(card));
				break;
			} catch (error) {
				if (attempt === 3) {
					batch.forEach((e) => e.reject(error));
					break;
				}
				await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
			}
		}
	}
	writing = undefined;
}

export function saveAnswer(quiz: string, answer: Entry['answer'], test?: Entry['test']) {
	return new Promise<Schemas['QuizCard']>((resolve, reject) => {
		pending.push({ quiz, answer, test, resolve, reject });
		writing ??= drain();
	});
}

export async function getQuiz(quiz: string) {
	await Promise.all([ensureSession(), writing]);
	return call(api().GET('/v1/learn/{quiz}', { params: { path: { quiz } } }));
}
