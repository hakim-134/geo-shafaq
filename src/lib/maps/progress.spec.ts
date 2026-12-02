// KADASTR: mahalla labels in each language; nearby administrative names keep their own rules.
import { expect, it } from 'vitest';
import { shortName } from './progress.js';

it.each([
	['Abay mahallasi', 'Abay'],
	['махалля Абай', 'Абай'],
	['Abay mahalla', 'Abay'],
	['Toshkent mahallasi', 'Toshkent'],
	// KADASTR: mavze labels keep the spoken name, including numbers and punctuation.
	['Chilonzor-9', 'Chilonzor-9'],
	['Чиланзар-9', 'Чиланзар-9'],
	['Qoraqamish-2/1', 'Qoraqamish-2/1'],
	['Minor (C-6)', 'Minor (C-6)'],
	['Chilonzor tumani', 'Chilonzor'],
	['Toshkent tumani', 'Toshkent tumani'],
	['Samarqand shahri', 'Samarqand shahri']
])('shortens %s to %s', (name, short) => expect(shortName(name)).toBe(short));
