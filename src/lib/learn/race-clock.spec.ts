import { describe, it, expect } from 'vitest';
import { fasterBy, raceClock, raceClocks } from './race-clock';

describe('raceClock', () => {
	it('reads as a stopwatch: cut at its last digit', () => {
		expect(raceClock(9000)).toBe('0:09');
		expect(raceClock(8999)).toBe('0:08');
		expect(raceClock(9200, 1)).toBe('0:09.2');
		expect(raceClock(9299, 1)).toBe('0:09.2');
		expect(raceClock(8950, 1)).toBe('0:08.9');
		expect(raceClock(9234, 2)).toBe('0:09.23');
		expect(raceClock(65_400, 1)).toBe('1:05.4');
		expect(raceClock(0)).toBe('0:00');
	});
});

describe('raceClocks', () => {
	it('keeps whole seconds where the places are told apart', () => {
		expect(
			raceClocks([
				{ rights: 5, ms: 8200 },
				{ rights: 4, ms: 8700 },
				{ rights: 4, ms: 12_000 }
			])
		).toEqual(['0:08', '0:08', '0:12']);
	});
	it('gives tenths to neighbours with the same right answers and the same seconds', () => {
		expect(
			raceClocks([
				{ rights: 5, ms: 8200 },
				{ rights: 5, ms: 8700 },
				{ rights: 5, ms: 11_000 }
			])
		).toEqual(['0:08.2', '0:08.7', '0:11']);
	});
	it('goes to hundredths when the tenths are the same too', () => {
		expect(
			raceClocks([
				{ rights: 5, ms: 8210 },
				{ rights: 5, ms: 8240 }
			])
		).toEqual(['0:08.21', '0:08.24']);
	});
	it('leaves a shared place, the very same time, in whole seconds', () => {
		expect(
			raceClocks([
				{ rights: 5, ms: 8200 },
				{ rights: 5, ms: 8200 }
			])
		).toEqual(['0:08', '0:08']);
	});
	it('tells a run of three apart, a shared time inside it too', () => {
		expect(
			raceClocks([
				{ rights: 5, ms: 8100 },
				{ rights: 5, ms: 8400 },
				{ rights: 5, ms: 8400 }
			])
		).toEqual(['0:08.1', '0:08.4', '0:08.4']);
	});
});

describe('fasterBy', () => {
	it('is the whole seconds the two times read apart, from a second faster', () => {
		expect(fasterBy(9000, { ms: 11_000 })).toBe(2);
		expect(fasterBy(8900, { ms: 10_100 })).toBe(2); // 0:10 then, 0:08 now
		expect(fasterBy(15_100, { ms: 16_200 })).toBe(1);
		expect(fasterBy(9000, { ms: 9900 })).toBe(0);
		expect(fasterBy(12_000, { ms: 9000 })).toBe(0);
		expect(fasterBy(9000)).toBe(0);
	});
});
