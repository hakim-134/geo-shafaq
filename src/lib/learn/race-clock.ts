// A race's times as the players read them (P1111 3.6), the same on the podium and on the race's
// page and wherever a race's time shows: a stopwatch, whole seconds rounded down (8.4 s is "0:08").
// Where racers next to each other
// show the same right answers and the same time, those racers' times show tenths ("0:09.2",
// "0:09.7"; hundredths when the tenths are the same too), so no place is lost without a reason
// on screen. Racers with the very same time share the place and keep the whole seconds.

type Run = { rights: number; ms: number };

/** "0:09", "0:09.2", "0:09.23": the time as a stopwatch shows it, cut at its last digit. */
export function raceClock(ms: number, digits = 0): string {
	const per = 10 ** digits;
	const steps = Math.max(0, Math.floor((ms * per) / 1000));
	const s = Math.floor(steps / per);
	const part = digits ? '.' + String(steps % per).padStart(digits, '0') : '';
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}${part}`;
}

/** Each racer's time as shown, for racers best first (more right answers, then less time). */
export function raceClocks(runs: Run[]): string[] {
	const whole = runs.map((r) => raceClock(r.ms));
	const out = [...whole];
	for (let i = 0; i < runs.length;) {
		let j = i + 1;
		while (j < runs.length && runs[j].rights === runs[i].rights && whole[j] === whole[i]) j++;
		const same = runs.slice(i, j);
		if (same.some((r) => r.ms !== same[0].ms)) {
			// the fewest digits that tell every two neighbours with different times apart
			const apart = (d: number) =>
				same.every(
					(r, k) =>
						!k || r.ms === same[k - 1].ms || raceClock(r.ms, d) !== raceClock(same[k - 1].ms, d)
				);
			let digits = 1;
			while (digits < 3 && !apart(digits)) digits++;
			for (let k = i; k < j; k++) out[k] = raceClock(runs[k].ms, digits);
		}
		i = j;
	}
	return out;
}

/** How many whole seconds faster than the racer's last race at this quiz and size, as the two
 *  times read on screen; 0 when not at least a second faster. */
export function fasterBy(ms: number, previous?: { ms: number }): number {
	if (!previous || previous.ms - ms < 1000) return 0;
	return Math.floor(previous.ms / 1000) - Math.floor(ms / 1000);
}
