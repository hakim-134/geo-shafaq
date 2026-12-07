import { describe, expect, it } from 'vitest';
import { photoCrop } from './photo-crop';

describe('photo crop in oriented source pixels', () => {
	it('centres portrait and landscape photos at the cover scale', () => {
		expect(photoCrop(800, 400)).toEqual({ x: 200, y: 0, size: 400 });
		expect(photoCrop(400, 800)).toEqual({ x: 0, y: 200, size: 400 });
	});
	it('keeps the pinched point under the fingers as they move', () => {
		expect(photoCrop(800, 400, 200, { x: 300, y: 250 }, { x: 0.25, y: 0.75 })).toEqual({
			x: 250,
			y: 100,
			size: 200
		});
	});
	it('stops at both zoom limits and never exposes an empty edge', () => {
		expect(photoCrop(800, 400, 5, { x: 900, y: -50 })).toEqual({ x: 700, y: 0, size: 100 });
		expect(photoCrop(400, 800, 1200, { x: -20, y: 999 })).toEqual({ x: 0, y: 400, size: 400 });
	});
});
