// A quiz and its drawing, as its screens need them: the quiz page, a room's race and its lobby.
import { getQuiz } from './save.js';
import { cadastreTopic, loadArea } from '#lib/maps/area.js';
import { busMap } from '#lib/maps/buses.js';
import { isMetroTopic, metroMap } from '#lib/maps/metro.js';

export async function loadQuiz(slug: string) {
	const quiz = await getQuiz(slug);
	const buses = quiz.card.topic === 'buses';
	// KADASTR: each district quiz uses its topic’s drawing.
	const [base, lines, metro] = await Promise.all([
		loadArea(quiz.card.area, false, cadastreTopic(quiz.card.topic)),
		buses ? busMap(quiz.card.area) : undefined,
		isMetroTopic(quiz.card.topic) ? metroMap(quiz.card.area) : undefined
	]);
	return { quiz, base, buses: lines, metro };
}

export type QuizData = Awaited<ReturnType<typeof loadQuiz>>;

// A room keeps one quiz through its lobby, race and podium, including an in-flight load.
export function roomQuizLoader() {
	let cached: { id: string; data: Promise<QuizData> } | undefined;
	return (id: string) => {
		if (cached?.id === id) return cached.data;
		const data = loadQuiz(id);
		cached = { id, data };
		data.catch(() => {
			if (cached?.data === data) cached = undefined;
		});
		return data;
	};
}
