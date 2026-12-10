// The playtest: plays the game the way a stranger does, on demo panoramas, and saves a
// screenshot of every screen for the steve-jobs review (_geoshafaq_claude/skills/steve-jobs).
//
//   npm run playtest                                  all journeys, phone and laptop, light + dark
//   npm run playtest -- --views phone-light --only solo
//   npm run playtest -- --url http://10.42.0.1:8130 --out /tmp/pt
//
// Journeys: solo (first visit → a game with a hint → the end → home again → share → my map), room (a
// host picks Buxoro and Samarqand in Do‘stlar, then plays three rounds on "O‘rta": one friend
// comes by the link, the other types the code after "Kodim bor"; the first takes a
// hint; the rounds go on by the ring, "Hozir", and a hold; the host's "Yana o‘ynash" takes
// everyone into the next game), places (the owner's done-check of the map picker: the home's map → Tashkent →
// Yunusobod → "Tanlash" → the square up to the country → Buxoro → "Tanlash" → up → Samarqand → "Tanlash" →
// the three on the map and in the list → "O‘ynash" → one round → its result), challenge (a finished game's link → two friends as guests play it → one leaderboard),
// missed (a game guessed far off → "Adashgan ko‘chalarim" → found on the spot, each street leaves the
// list until none is left), shop (a street found earns Barg; the shop: too little, then bought and worn;
// the skins in a game, the frame in a room, a challenge won on the framed player's board),
// world (Uzbekistan → Asia → Europe and back, Asia's countries, world flags and capitals,
// Europe's flag keys, then a timed Africa quiz), photo (crop a photo → profile → room and both
// podiums → a guest's camera and report sheet → back to an emoji), duel (the host chooses "Duel" in
// Do‘stlar, a friend comes by the link, rounds until a health is gone: the bars, the 15 s clock, the
// hit band, one round the friend skips, the end on both phones, a round row, "Yana duel"),
// strangers (two accounts choose "Duel" on O‘yin → "O‘ynash", they find each other, duel to
// the end, both ratings move, Profil's row and the table; then one searches for a rated opponent alone),
// wide (P1209 2.1, the wide map's try: Mirzo Ulug‘bek's mahallas, a quiz, the metro, O‘yin,
// Do‘stlar and Profil, each at rest and zoomed in, "Odatiy" then "Keng" for one guest; at rest
// the two must look the same; zoomed in, Keng runs the land to the screen's edges).
//
// --wide usual|wide sets Sozlamalar → Xarita for every journey (the branch's own default is Keng).
//
// Chrome runs headless with --disable-gpu (local.md §3) and a throwaway profile deleted at the
// end, so the demo switch never reaches the owner's own Chrome. Screenshots, steps.json (the
// taps, seconds and words per screen) and the page errors go to --out.
//
// When a screen changes, keep the journey working: the steps find things by what a player
// sees first (text, role), by class only where there is no text.

import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer, { type Browser, type ElementHandle, type Page } from 'puppeteer-core';

const { values: args } = parseArgs({
	options: {
		url: { type: 'string', default: 'http://localhost:8130' },
		out: { type: 'string', default: 'scripts/playtest/out' },
		views: { type: 'string', default: 'phone-light,phone-dark,laptop,laptop-dark' },
		wide: { type: 'string', default: '' }, // usual | wide: the map's way (Sozlamalar → Xarita)
		only: {
			type: 'string',
			default:
				'solo,room,duel,strangers,places,challenge,missed,shop,learn,mahallas,mavzes,world,metro,photo'
		},
		chrome: { type: 'string', default: process.env.CHROME ?? '/usr/bin/google-chrome' }
	}
});

interface View {
	name: string;
	width: number;
	height: number;
	phone: boolean;
	dark: boolean;
}

const VIEWS: Record<string, View> = {
	'phone-light': { name: 'phone-light', width: 390, height: 844, phone: true, dark: false },
	'phone-dark': { name: 'phone-dark', width: 390, height: 844, phone: true, dark: true },
	laptop: { name: 'laptop', width: 1366, height: 800, phone: false, dark: false },
	'laptop-dark': { name: 'laptop-dark', width: 1366, height: 800, phone: false, dark: true },
	'laptop-1440': { name: 'laptop-1440', width: 1440, height: 900, phone: false, dark: false },
	'laptop-1440-dark': {
		name: 'laptop-1440-dark',
		width: 1440,
		height: 900,
		phone: false,
		dark: true
	}
};

const PHONE_UA =
	'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Mobile Safari/537.36';

// The room plays "O‘rta" (hints cost 20%), three rounds: the setting where a hint's cost shows.
const ROOM_CHOICE = {
	map: 'tashkent-streets',
	preset: 'normal',
	rounds: 3,
	timeSec: 0,
	hints: { count: 1, per: 'round', kind: 'region', cost: 0.2 },
	movement: 'move',
	compass: true
};

interface Step {
	view: string;
	journey: string;
	file: string;
	url: string;
	sec: number; // since the journey began
	taps: number; // the player's taps since the journey began
	buttons: number; // buttons and links in sight
	words: number; // words in sight
	note?: string;
}

const steps: Step[] = [];
const problems: string[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One player: their own browser (cookies, storage), their own page. */
class Player {
	page!: Page;
	taps = 0;
	t0 = Date.now();
	lastTap = Date.now();
	n = 0;
	readonly view: View;
	readonly who: string;
	readonly dir: string;

	constructor(view: View, who: string, dir: string) {
		this.view = view;
		this.who = who;
		this.dir = dir;
	}

	async open(browser: Browser, storage: Record<string, string> = {}) {
		const ctx = await browser.createBrowserContext();
		this.page = await ctx.newPage();
		const v = this.view;
		await this.page.setViewport({
			width: v.width,
			height: v.height,
			deviceScaleFactor: v.phone ? 2 : 1,
			isMobile: v.phone,
			hasTouch: v.phone
		});
		if (v.phone) await this.page.setUserAgent({ userAgent: PHONE_UA });
		await this.page.emulateMediaFeatures([
			{ name: 'prefers-color-scheme', value: v.dark ? 'dark' : 'light' }
		]);
		// demo panoramas, the theme; set once, so the game's own changes stay
		const init: Record<string, string> = {
			sg_test_providers: 'demo',
			sg_theme: v.dark ? 'dark' : 'light',
			...(args.wide ? { sg_map_wide: args.wide } : {}),
			...storage
		};
		await this.page.evaluateOnNewDocument((kv: Record<string, string>) => {
			for (const [k, val] of Object.entries(kv))
				if (localStorage.getItem(k) === null) localStorage.setItem(k, val);
		}, init);
		this.page.on('pageerror', (e) => problems.push(`${v.name} ${this.who}: page error: ${e}`));
		this.page.on('console', (m) => {
			if (m.type() === 'error')
				problems.push(`${v.name} ${this.who}: console: ${m.text().slice(0, 200)}`);
		});
	}

	begin() {
		this.t0 = Date.now();
		this.taps = 0;
	}

	async go(path: string) {
		await this.page.goto(args.url + path, { waitUntil: 'networkidle2', timeout: 30000 });
	}

	/** A screenshot, and what a stranger meets on it. */
	async shot(journey: string, name: string, note?: string) {
		const file = `${String(++this.n).padStart(2, '0')}-${this.who}-${name}.png`;
		await this.page.screenshot({ path: join(this.dir, file) });
		const seen = await this.page.evaluate(() => {
			const inSight = (el: Element) => {
				const r = el.getBoundingClientRect();
				const s = getComputedStyle(el);
				return (
					r.width > 0 &&
					r.height > 0 &&
					r.bottom > 0 &&
					r.top < innerHeight &&
					s.visibility !== 'hidden' &&
					s.opacity !== '0'
				);
			};
			const buttons = [...document.querySelectorAll('button, a[href], [role=button]')].filter(
				inSight
			).length;
			let words = 0;
			const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
			for (let n = walk.nextNode(); n; n = walk.nextNode()) {
				const el = n.parentElement;
				if (el && n.textContent?.trim() && inSight(el))
					words += n.textContent.trim().split(/\s+/).length;
			}
			return { buttons, words };
		});
		steps.push({
			view: this.view.name,
			journey,
			file,
			url: this.page.url().replace(args.url, ''),
			sec: Math.round((Date.now() - this.t0) / 100) / 10,
			taps: this.taps,
			...seen,
			note
		});
	}

	/** A player's tap: a touch on a phone, a click on a laptop. */
	async tap(el: ElementHandle<Element>) {
		// Use the visible action directly. A hidden control needs the map's minus key first.
		const fold = await el.evaluate((e) => {
			if (
				!document.documentElement.classList.contains('map-folded') ||
				!e.closest('[data-folding]')
			)
				return;
			return e.closest('[data-fold-keep]') ? 'kept' : 'hidden';
		});
		if (fold === 'hidden') {
			await this.tap(await this.find('button.zoom'));
			await this.page.waitForFunction(() => !document.querySelector('[data-folding]'));
		}
		if (fold !== 'kept')
			await el.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'nearest' }));
		const box = await el.boundingBox();
		if (!box) throw new Error('nothing to tap: the element is not on screen');
		await this.tapAt(box.x + box.width / 2, box.y + box.height / 2);
	}

	async tapAt(x: number, y: number) {
		if (this.view.phone) await this.page.touchscreen.tap(x, y);
		else await this.page.mouse.click(x, y);
		this.taps++;
		this.lastTap = Date.now();
	}

	/** The first visible element for a selector, waiting up to `ms`. */
	async find(selector: string, ms = 15000): Promise<ElementHandle<Element>> {
		const el = await this.page.waitForSelector(selector, { visible: true, timeout: ms });
		if (!el) throw new Error(`not found: ${selector}`);
		return el;
	}

	/** The first visible button or link whose text matches. */
	async findText(re: RegExp, ms = 10000): Promise<ElementHandle<Element>> {
		const handle = await this.page.waitForFunction(
			(src: string, flags: string) => {
				const r = new RegExp(src, flags);
				return [...document.querySelectorAll('button, a[href], [role=button], [role=radio]')].find(
					(el) => {
						const b = el.getBoundingClientRect();
						const style = getComputedStyle(el);
						return (
							b.width > 0 &&
							b.height > 0 &&
							!el.matches(':disabled') &&
							style.visibility !== 'hidden' &&
							style.opacity !== '0' &&
							r.test((el as HTMLElement).innerText ?? '')
						);
					}
				);
			},
			{ timeout: ms },
			re.source,
			re.flags
		);
		return handle as ElementHandle<Element>;
	}

	async has(selector: string): Promise<boolean> {
		return !!(await this.page.$(selector).then((el) => el?.isVisible()));
	}

	/** A round is on screen and can be played. Returns the seconds since the last tap. */
	async roundReady(): Promise<number> {
		await this.page.waitForSelector(
			'.rail button:not([disabled]), .hud-right .back:not([disabled]), .bottom .open-map:not([disabled])',
			{
				visible: true,
				timeout: 30000
			}
		);
		const sec = Math.round((Date.now() - this.lastTap) / 100) / 10;
		await sleep(2500); // the round's number plate, the panorama coming in
		return sec;
	}

	/** Open the map if it is folded away, tap a spot on it, press Guess. */
	async guess(dx = 0, dy = 0, shotAs?: [string, string]) {
		if (await this.has('.bottom .open-map:not([disabled])')) {
			await this.tap(await this.find('.bottom .open-map'));
			await sleep(900);
		}
		const box = await (await this.find('.minimap .map-box')).boundingBox();
		if (!box) throw new Error('the guess map is not on screen');
		// Yandex's map can take a while in a headless browser: wait for its tiles
		await this.page
			.waitForSelector('.minimap .map-box [class*="ground-pane"] *', { timeout: 15000 })
			.catch(() => problems.push(`${this.view.name} ${this.who}: the guess map drew no tiles`));
		for (let i = 0; i < 6; i++) {
			await this.tapAt(
				box.x + box.width / 2 + dx + (i % 3) * 25,
				box.y + box.height / 2 + dy + (i % 3) * 15
			);
			await sleep(i < 3 ? 600 : 1500);
			if (await this.has('.btn-guess:not([disabled])')) break;
		}
		if (shotAs) await this.shot(...shotAs);
		await this.tap(await this.find('.btn-guess:not([disabled])', 5000));
	}
}

function checkAddress(p: Player, journey: string, expected: string | RegExp) {
	const url = new URL(p.page.url());
	const actual = url.pathname + url.search + url.hash;
	if (typeof expected === 'string' ? actual !== expected : !expected.test(actual)) {
		problems.push(
			`${p.view.name} ${journey}: ${p.who} has address ${actual}, expected ${expected}`
		);
	}
}

async function solo(browser: Browser, view: View, dir: string) {
	const p = new Player(view, 'solo', dir);
	await p.open(browser);
	const J = 'solo';

	p.begin();
	await p.go('/');
	await sleep(1500);
	await p.shot(J, 'home-first-visit', 'a stranger opens the site');

	// O‘yin is the first tab a visitor sees.
	await p.tap(await p.findText(/^O‘yin$/i));
	const play = await p.findText(/^O‘ynash(?:\s|$)/i);
	await p.tap(play);
	const wait = await p.roundReady();
	checkAddress(p, J, /^\/game\/[^/?#]+\?mode=game&place=[^&#]+#round-1$/);
	await p.shot(J, 'round-1', `the first street, playable ${wait} s after the tap`);

	if (await p.has('.round-btn.hint:not([disabled])')) {
		await p.tap(await p.find('.round-btn.hint'));
		await sleep(1500);
		await p.shot(J, 'round-1-hint');
	} else await p.shot(J, 'round-1-no-hint', 'no hint button on the default settings');

	let n = 1;
	for (;;) {
		await p.guess(n * 20, -n * 10, n === 1 ? [J, 'guess-map'] : undefined);
		await p.find('.next', 20000);
		await sleep(4000); // the reveal: the line, the flag, the stars, the plate
		if (n === 1) await p.shot(J, 'result-1');
		const over = await p.page.$eval('.next', (b) => b.textContent ?? '');
		await p.tap(await p.find('.next'));
		if (await p.page.waitForSelector('.final', { timeout: 4000 }).catch(() => null)) {
			await sleep(3500);
			checkAddress(p, J, /^\/game\/[^/?#]+\?mode=game&place=[^&#]+#result$/);
			await p.shot(J, 'end', `after ${n} rounds; last button said "${over.trim()}"`);
			break;
		}
		n++;
		await p.roundReady();
		if (n > 12) throw new Error('the game does not end');
	}

	// to the bottom of whatever scrolls: the page, or the end screen itself on a phone
	await p.page.evaluate(() => {
		window.scrollTo(0, document.body.scrollHeight);
		for (const el of document.querySelectorAll<HTMLElement>('.result, .body'))
			if (el.scrollHeight > el.clientHeight) el.scrollTop = el.scrollHeight;
	});
	await sleep(800);
	await p.shot(J, 'end-scrolled');

	const share = await p.findText(/Do‘stni chaqirish/i, 3000).catch(() => null);
	if (share) {
		await p.tap(share);
		await sleep(1200);
		await p.shot(J, 'share');
	}

	p.begin();
	await p.go('/');
	await sleep(1500);
	await p.shot(J, 'home-coming-back', 'the next visit, after one game');

	// my map: the profile's big picture; a tap on a district shows its streets
	await p.tap(await p.findText(/Profil$/i));
	await p.find('.my-map path[data-slug]');
	await sleep(1200);
	await p.page.evaluate(() => scrollTo(0, 0));
	await p.shot(J, 'my-map', 'the profile: districts with learned streets are gold');
	if (!view.phone) {
		const point = await tilePoint(p, 'chilonzor-tumani');
		await p.page.mouse.move(point.x, point.y, { steps: 4 });
		await sleep(400);
		await p.shot(J, 'my-map-hover', 'the mouse over Chilonzor draws its border');
		const off = await hoverTile(p, 'chilonzor-tumani').catch((e) => String(e));
		if (off) problems.push(`${view.name} solo: ${off}`);
	}
	await tapTile(p, 'chilonzor-tumani');
	await sleep(1000);
	await p.shot(J, 'my-map-district', 'a tap on Chilonzor: its streets, and play there');
	await p.page.close();
}

// Use a tile's interior label point. A bounding-box centre can land outside a concave district.
async function tilePoint(who: Player, slug: string) {
	await sleep(400); // let the camera finish gliding before measuring a physical tap
	const handle = await who.page.waitForFunction(
		(id: string) => {
			const el = document.querySelector<SVGPathElement>(
				`path[data-x][data-slug="${CSS.escape(id)}"]`
			);
			const matrix = el?.getScreenCTM();
			if (!el || !matrix) return false;
			const point = new DOMPoint(Number(el.dataset.x), Number(el.dataset.y)).matrixTransform(
				matrix
			);
			const hit = (x: number, y: number) =>
				document.elementFromPoint(x, y)?.getAttribute('data-slug') === id;
			const x = Math.round(point.x),
				y = Math.round(point.y);
			if (hit(x, y)) return { x, y };
			const rect = el.getBoundingClientRect();
			for (let y = Math.max(1, Math.ceil(rect.top)); y < Math.min(innerHeight, rect.bottom); y++) {
				for (let x = Math.max(1, Math.ceil(rect.left)); x < Math.min(innerWidth, rect.right); x++) {
					if (hit(x, y)) return { x, y };
				}
			}
			return false;
		},
		{ timeout: 5000 },
		slug
	);
	const point = await handle.jsonValue();
	await handle.dispose();
	if (!point) throw new Error('No visible tile for ' + slug);
	return point;
}

async function tapTile(who: Player, slug: string, twice = false) {
	const point = await tilePoint(who, slug);
	await who.tapAt(point.x, point.y);
	if (twice) await who.tapAt(point.x, point.y);
}

// A mouse over a place draws its border, the line only (review 1208); a laptop only: a finger
// has no hover. Returns a problem, or ''.
async function hoverTile(who: Player, slug: string) {
	const point = await tilePoint(who, slug);
	await who.page.mouse.move(point.x - 30, point.y - 30);
	await who.page.mouse.move(point.x, point.y, { steps: 4 });
	await sleep(300);
	const drawn = await who.page.$eval('svg path.hover', (el) => {
		const css = getComputedStyle(el);
		return { fill: css.fill, width: parseFloat(css.strokeWidth) };
	});
	await who.page.mouse.move(2, 2);
	if (!drawn) return `hovering ${slug} draws no border`;
	if (drawn.fill !== 'none') return `hovering ${slug} fills it (${drawn.fill})`;
	return '';
}

/** The green key fills the top of .go. Its first-game breathing animation scales the key itself. */
async function switchHomeMode(p: Player, label: 'Yakka' | 'Duel') {
	const button = await p.findText(new RegExp('^' + label + '$'));
	const positions = () =>
		p.page.$$eval('.modes, .go', (items) =>
			items.map((el) => {
				const { x, y } = el.getBoundingClientRect();
				return [x, y];
			})
		);
	await p.page.evaluate(() => document.fonts.ready.then(() => true));
	const before = await positions();
	await p.tap(button);
	await p.page.waitForFunction((el) => el.getAttribute('aria-pressed') === 'true', {}, button);
	const after = await positions();
	if (before.length !== 2 || JSON.stringify(before) !== JSON.stringify(after))
		throw new Error(
			`${p.view.name} ${label}: switch/key moved from ${JSON.stringify(before)} to ${JSON.stringify(after)}`
		);
}

async function places(browser: Browser, view: View, dir: string) {
	const p = new Player(view, 'places', dir);
	await p.open(browser); // fresh browser context with no saved choice
	const J = 'places';

	// the map picker (P1111 1.3), as the owner checks it: three places of two levels picked in a
	// few taps, each in its own colour on the map and in the list, and "O‘ynash" plays them. A
	// tap zooms in place, the small square at the top left goes up one level, "Tanlash" adds the
	// place on screen; nothing round the map moves.
	p.begin();
	await p.go('/');
	await p.find('.picker-map path[role=button]');
	await sleep(1500);
	// where the things round the map stand: the rules line, the key's box (not the key, which
	// breathes for a new player), the quiet buttons
	const around = () =>
		p.page.evaluate(() =>
			[...document.querySelectorAll('.go, .rules, .chip')].map((e) => {
				const r = e.getBoundingClientRect();
				return [r.x, r.y + scrollY, r.width, r.height];
			})
		);
	const moved = (a: number[][], b: number[][]) =>
		a.length !== b.length || a.some((r, i) => r.some((v, k) => Math.abs(v - b[i][k]) > 4));
	const still = await around();
	await p.shot(J, 'map-country', 'the home at rest: the map of Uzbekistan, no way up');

	const listedFaces = () =>
		p.page.$$eval('.picker-place .title, .picker-place .pk-go .pick-name', (names) =>
			names
				.filter((name) => name.checkVisibility({ visibilityProperty: true }))
				.map((name) => (name as HTMLElement).innerText.trim())
		);
	const pick = async (name: string) => {
		await p.tap(await p.findText(/^\W*tanlash$/i, 5000));
		await sleep(1200);
		const ok = await p.find('.picker-map .take.taken', 5000).catch(() => null);
		if (!ok)
			problems.push(`${view.name} places: after "Tanlash" on ${name}, it doesn't say "Tanlangan"`);
	};
	const up = async () => {
		await p.tap(await p.find('.picker-map .back'));
		await sleep(900);
	};

	// Tapping the city on the country enters its region. Tap the city again for its districts.
	await tapTile(p, 'toshkent');
	await p.find('.picker-map svg[aria-label="Toshkent viloyati"]');
	await tapTile(p, 'toshkent');
	await p.find('.picker-map path[data-slug="yunusobod-tumani"]');
	await sleep(1200);
	await p.shot(J, 'map-tashkent', "zoomed in place: Tashkent's districts, the square goes up");
	if (moved(still, await around()))
		problems.push(`${view.name} places: something round the map moved when it zoomed in`);
	await tapTile(p, 'yunusobod-tumani');
	await sleep(1200);
	await p.find('.picker-map path.selected[data-slug="yunusobod-tumani"]');
	await p.find('.picker-map .caption');
	await p.shot(J, 'map-yunusobod', 'Yunusobod outlined and named among the city districts');
	await pick('Yunusobod');
	const first = await listedFaces();
	if (first.length !== 1 || first[0] !== 'Yunusobod')
		problems.push(
			`${view.name} places: after the first "Tanlash", the list says ${JSON.stringify(first)}`
		);

	// Yunusobod is selected in the city view. Up goes to its region, then the country.
	await up();
	await p.shot(J, 'map-region', 'up from Tashkent: its region, the city one tile in it');
	await up();
	if (await p.has('.picker-map .back'))
		problems.push(`${view.name} places: two taps up from the city are not the country`);

	await p.find('.picker-map path.outlined[data-slug="toshkent"]');
	await tapTile(p, 'buxoro-viloyati');
	await sleep(1200);
	await pick('Buxoro');
	await up();
	await tapTile(p, 'samarqand-viloyati');
	await sleep(1200);
	await pick('Samarqand');
	await p.shot(J, 'map-samarqand', 'Samarqand picked, in its colour');
	if (await p.has('.modes')) {
		await switchHomeMode(p, 'Duel');
		await switchHomeMode(p, 'Yakka');
	}
	await up();
	await sleep(1500); // the list's answer (the mix of the three)
	const listed = await listedFaces();
	const want = ['Yunusobod', 'Buxoro', 'Samarqand'];
	if (listed.length !== want.length || want.some((name, i) => listed[i] !== name))
		problems.push(`${view.name} places: the list says ${JSON.stringify(listed)}`);
	const play = await p.findText(/^(?:O‘YNASH|O‘ynash)\s+Yunusobod · Buxoro · Samarqand$/);
	await p.shot(J, 'picked-three', `${p.taps} taps: the three on the map and in the list`);

	await p.tap(play);
	const wait = await p.roundReady();
	await p.shot(J, 'round-1', `a street in one of the three, playable ${wait} s after the tap`);
	await p.guess(0, 0);
	await p.find('.next', 20000);
	await sleep(4000); // the reveal
	await p.shot(J, 'result-1', "the first round's result");
	await p.page.close();
}

// Headless phones show the invite sheet; a laptop can copy the current room's URL directly.
async function roomInviteLink(host: Player) {
	const link = await host.page
		.$eval('input.link', (input) => input.value)
		.catch(() => host.page.url());
	await host.page.keyboard.press('Escape');
	await sleep(400);
	return new URL(link);
}

async function room(browser: Browser, view: View, dir: string) {
	const J = 'room';
	const host = new Player(view, 'host', dir);
	const friend = new Player(view, 'friend', dir);
	const friend2 = new Player(view, 'friend2', dir);
	await host.open(browser, { sg_choice: JSON.stringify(ROOM_CHOICE), sg_coach_done: '1' });
	await friend.open(browser);
	await friend2.open(browser);
	const all = [host, friend, friend2];

	host.begin();
	await host.go('/');
	const checkMapPage = async (tab: string) => {
		if (view.height < 560) return;
		const overflow = await host.page.$eval('.content', (el) => el.scrollHeight - el.clientHeight);
		if (overflow > 0) problems.push(view.name + ' ' + tab + ': page scrolls by ' + overflow + 'px');
	};
	await host.find('.picker-map path[data-slug]');
	await checkMapPage('home');
	await host.tap(await host.findText(/(?:^|\s)Do‘stlar$/i));
	await host.page.waitForFunction(() => location.pathname.startsWith('/room/'), { timeout: 15000 });
	await host.findText(/^Boshlash$/i);
	await checkMapPage('lobby');
	await host.shot(J, 'lobby-alone', 'the host has a map and one seat');
	if (await host.has('input.link'))
		problems.push(view.name + ' room: opened the share sheet on entry');

	const regions = ['buxoro-viloyati', 'samarqand-viloyati'];
	for (const slug of regions) {
		await tapTile(host, slug);
		const take = await host.findText(/^\W*tanlash$/i);
		await Promise.all([
			host.page.waitForResponse(
				(r) =>
					r.request().method() === 'POST' && /\/v1\/rooms\/[^/]+\/rules$/.test(r.url()) && r.ok(),
				{ timeout: 15000 }
			),
			host.tap(take)
		]);
		await host.tap(await host.find('.picker-map .back'));
		await sleep(900);
	}
	const pickedNames = ['Buxoro', 'Samarqand'];
	async function seePicks(player: Player) {
		await player.page.waitForFunction(
			(names: string[]) =>
				names.every((name) =>
					Array.from(document.querySelectorAll('.picker-place .pick-name')).some(
						(el) => el.textContent?.trim() === name
					)
				),
			{ timeout: 15000 },
			pickedNames
		);
	}
	await seePicks(host);
	await host.shot(J, 'lobby-picked', 'Buxoro and Samarqand on the lobby map');
	// the invite: the phone's share sheet (none in a headless Chrome: our own sheet), or the
	// laptop's copy
	const invite = await host.findText(/^Do‘stlarni chaqirish$/i);
	const seat = await host.find('.slot button[aria-label="Do‘stlarni chaqirish"]');
	if (!(await seat.$('svg circle')) || (await seat.evaluate((el) => el.textContent?.trim())))
		problems.push(view.name + ' room: the invite seat has no person-plus icon');
	await host.tap(view.phone ? seat : invite);
	await sleep(700);
	await host.shot(J, 'invite', 'after the big invite button: taps since the home');
	const shownLink = await roomInviteLink(host);
	const code = shownLink.pathname.split('/room/')[1];

	friend.begin();
	await friend.go(shownLink.pathname);
	await sleep(2500);
	await friend.shot(J, 'lobby', "a friend opens the room's link: taps");
	// the other friend was told the code: "Kodim bor" in Do‘stlar, the code on the plate, and
	// in by itself at five letters
	friend2.begin();
	await friend2.go('/');
	await friend2.tap(await friend2.findText(/^Do‘stlar$/i));
	await friend2.tap(await friend2.findText(/^Kodim bor$/i));
	await sleep(700); // the sheet slides up: a tap before it stands lands on the lobby under it
	await friend2.tap(await friend2.find('input[aria-label="Kodim bor"]'));
	await friend2.page.keyboard.type(code.toLowerCase(), { delay: 90 });
	await friend2.page.waitForFunction(
		(target: string) => location.pathname === '/room/' + target,
		{ timeout: 15000 },
		code
	);
	for (const guest of [friend, friend2]) {
		await seePicks(guest);
		await guest.findText(/^Xonadan chiqish$/i);
		if (await guest.findText(/^Kodim bor$/i, 500).catch(() => null))
			problems.push(view.name + ' room: a joined guest sees "Kodim bor"');
		if (await guest.has('.picker-map path[role=button], .picker-map .take, .pk-x'))
			problems.push(view.name + ' room: a guest has pick controls');
	}
	await sleep(2000);
	await friend2.shot(J, 'lobby-by-code', 'the code typed after "Kodim bor": taps');
	await host.shot(J, 'lobby-friends-in');

	await host.tap(await host.findText(/^O‘yin$/i));
	await host.page.waitForFunction(
		() => document.querySelector('.room-count')?.textContent?.trim() === '3'
	);
	await host.tap(await host.findText(/(?:^|\s)Do‘stlar$/i));
	await host.tap(await host.findText(/^Boshlash$/i));
	for (let n = 1; ; n++) {
		await Promise.all(all.map((p) => p.roundReady()));
		if (n === 1) {
			await friend.shot(J, 'round-1');
			if (await friend.has('.round-btn.hint:not([disabled])')) {
				await friend.tap(await friend.find('.round-btn.hint'));
				await sleep(1500);
				await friend.shot(J, 'round-1-hint');
			}
		} else if (n === 2) {
			await friend.tap(await friend.find('.round-btn.pause'));
			await sleep(600);
			await friend.shot(J, 'round-2-menu', "a room's menu: a room never pauses");
			await friend.page.keyboard.press('Escape');
			await sleep(400);
		}
		// the friend guesses closer to the middle, the host farther: the hint's cost shows
		await friend.guess(5, 5);
		await friend2.guess(30, 20);
		if (n === 1) {
			await sleep(1000);
			const chipFits = await host.page.$eval('.players-chip', (chip) => {
				const timer = chip.querySelector('[role="timer"]');
				const right = chip.getBoundingClientRect().right;
				return (
					chip.querySelector('.chip-value')?.textContent === '2/3' &&
					!!timer?.textContent?.match(/0:[0-5]\d/) &&
					timer.getBoundingClientRect().right <= right + 1 &&
					chip.scrollWidth <= chip.clientWidth + 1
				);
			});
			if (!chipFits) problems.push(view.name + ' room: the player count or clock is clipped');
			const roundPlaces = await host.page.$$eval('.round-map .pick-name', (labels) =>
				labels.map((el) => (el as HTMLElement).innerText.trim())
			);
			if (roundPlaces.join(' · ') !== 'Buxoro · Samarqand')
				problems.push(view.name + ' room: the round has no short place names');
			await friend.shot(J, 'waiting-for-host');
			await host.shot(J, 'round-1-clock', 'the others guessed: the clock in the players chip');
		}
		await host.guess(80, -60);
		await host.find('.ring-row', 20000);
		if (n === 1) {
			await sleep(2600);
			await host.shot(J, 'result-1-pulse', 'the crowd ring pulsing out from the badge');
		}
		await sleep(n === 1 ? 2400 : 5000);
		// every round on every phone: the gold ring's label, and "closer" or "farther" under the score
		for (const who of [host, friend, friend2]) {
			const [label, line] = await who.page.evaluate(() => [
				document.querySelector('.sg-crowd-label')?.textContent ?? '',
				document.querySelector('.reveal .crowd')?.textContent?.trim() ?? ''
			]);
			if (!label || !line)
				problems.push(
					`${who.view.name} ${who.who} round ${n}: crowd ring "${label}", line "${line}"`
				);
		}
		// round 1 goes on by itself after its ring; round 2 by the host's "Hozir"; the last one
		// the host holds, then goes on
		let last = '';
		if (n === 1) {
			await host.shot(J, 'result-1');
			await friend.shot(J, 'result-1', 'the friend took a hint: its cost by the score');
			await sleep(3500);
			await friend2.shot(J, 'result-1-ring', 'the ring counts down on every phone');
			continue;
		} else if (n === 2) {
			await host.tap(await host.find('.now-btn'));
		} else {
			await host.tap(await host.find('.hold-btn'));
			await sleep(1000);
			await host.shot(J, `result-${n}-held`, 'the host held the ring');
			await friend.shot(J, `result-${n}-held`);
			last = await host.page.$eval('.next', (b) => b.textContent ?? '');
			await host.tap(await host.find('.next'));
		}
		if (await host.page.waitForSelector('.podium', { timeout: 5000 }).catch(() => null)) {
			await sleep(1200);
			await host.shot(J, 'end-rising', 'the podium rising');
			await sleep(1800);
			await host.shot(J, 'end', `after ${n} rounds; last button said "${last.trim()}"`);
			for (const f of [friend, friend2]) {
				await f.find('.podium', 10000);
				await f.shot(J, 'end');
			}
			break;
		}
		if (n > 12) throw new Error('the room does not end');
	}
	// "Do‘stni chaqirish" from the room's end: its link's board has everyone who played here
	await friend.tap(await friend.findText(/^Do‘stni chaqirish$/i));
	await sleep(1500);
	await friend.shot(J, 'challenge', "a room's end: the link for friends who weren't here");
	const link = await friend.page.$eval('input.link', (i) => (i as HTMLInputElement).value);
	await friend.page.keyboard.press('Escape');
	const board = await friend.page.evaluate(async (path: string) => {
		const api = `${location.protocol}//${location.hostname}:8131`;
		const r = await fetch(`${api}/v1/challenges/${path.split('/c/')[1]}`, {
			credentials: 'include'
		});
		return ((await r.json()) as { players: number }).players;
	}, new URL(link).pathname);
	if (board !== 3) problems.push(`${view.name} room: ${board} on the challenge's board, want 3`);

	// one tap of the host's takes everyone into the next game
	await host.tap(await host.find('.again:not([disabled])'));
	await Promise.all(all.map((p) => p.roundReady()));
	await friend2.shot(J, 'again', 'a friend, taken into the new game by itself');
	for (const p of all) await p.page.close();
}

async function guessFarAway(friend: Player) {
	await friend.page.setRequestInterception(true);
	friend.page.on('request', (r) =>
		r.method() === 'POST' && /\/guess$/.test(r.url())
			? r.continue({ postData: JSON.stringify({ pos: { lat: -30, lon: 20 } }) })
			: r.continue()
	);
}

// A duel: two players, 6 000 health each. The host is close, the friend far (his guess is sent to
// the other side of the world), so the friend's health falls; in round 2 (round 1 can't end it:
// at most 5 000 of 6 000) the friend does not guess and the 15 s deadline passes.
async function duel(browser: Browser, view: View, dir: string) {
	const J = 'duel';
	const host = new Player(view, 'host', dir);
	const friend = new Player(view, 'friend', dir);
	await host.open(browser, { sg_choice: JSON.stringify(ROOM_CHOICE), sg_coach_done: '1' });
	await friend.open(browser, { sg_coach_done: '1' });
	// the friend's guesses land far away (the host's are real taps on the map)
	await guessFarAway(friend);
	const all = [host, friend];

	host.begin();
	await host.go('/');
	await host.find('.picker-map path[data-slug]');
	await host.tap(await host.findText(/(?:^|\s)Do‘stlar$/i));
	await host.page.waitForFunction(() => location.pathname.startsWith('/room/'), { timeout: 15000 });
	await host.findText(/^Boshlash$/i);
	await host.tap(await host.findText(/^Duel$/i));
	await host.page.waitForSelector('.duel-seats', { visible: true, timeout: 10000 });
	await sleep(1200);
	await host.shot(J, 'lobby-duel', 'two seats, VS, the empty seat is the invite');

	await host.tap(await host.find('.duel-seats .seat.empty'));
	await sleep(700);
	const shownLink = await roomInviteLink(host);
	friend.begin();
	await friend.go(shownLink.pathname);
	await host.page.waitForFunction(
		() => document.querySelectorAll('.duel-seats .seat:not(.empty)').length === 2,
		{ timeout: 15000 }
	);
	await sleep(1500);
	await host.shot(J, 'lobby-two');
	await friend.shot(J, 'lobby-friend');
	await host.tap(await host.findText(/^Boshlash$/i));

	const state = (p: Player) =>
		p.page.evaluate(() => {
			const vis = (s: string) => {
				const el = document.querySelector(s);
				if (!el) return false;
				const b = el.getBoundingClientRect();
				return b.width > 0 && b.height > 0;
			};
			if (vis('.duel-end')) return 'end';
			if (vis('.band')) return 'result';
			if (vis('.duel-hud')) return 'round';
			return 'other';
		});
	async function until(p: Player, want: string, ms: number) {
		const t0 = Date.now();
		while (Date.now() - t0 < ms) {
			if ((await state(p)) === want) return true;
			await sleep(400);
		}
		return false;
	}
	let ended = false;
	let skipped = false;
	for (let n = 1; n <= 12; n++) {
		await Promise.all(all.map((p) => p.roundReady()));
		checkAddress(host, J, `${shownLink.pathname}?mode=duel&place=${ROOM_CHOICE.map}#round-${n}`);
		if (n === 1) await host.shot(J, 'round-1', 'the bars at the top');
		await host.guess(0, 0);
		await sleep(900);
		if (n === 1) await friend.shot(J, 'round-1-clock', 'the 15 pill and the red edges');
		if (n === 2) {
			skipped = true;
			await sleep(9000);
			await friend.shot(J, 'deadline', 'the friend did not guess: the last seconds');
			await host.shot(J, 'deadline-host');
		} else {
			await friend.guess(0, 0);
		}
		if (!(await until(host, 'result', 30000))) {
			problems.push(`${view.name} duel: round ${n} shows no result band on the host`);
			await host.shot(J, `no-band-${n}`);
			break;
		}
		if (n === 1) {
			const shown = Date.now();
			await sleep(400);
			await host.shot(J, 'result-1-count', 'about 0.5 s: the scores counting');
			// the friend (far away) takes round 1's hit: from about 2.9 s the red edges beat on
			// his phone and the piece his bar lost flashes red
			await sleep(Math.max(0, shown + 3450 - Date.now()));
			await friend.shot(J, 'result-1-hit-friend', 'about 3.5 s: the hit lands on his own bar');
			await sleep(Math.max(0, shown + 4000 - Date.now()));
			await host.shot(J, 'result-1-hit', 'about 4 s: the hit landed, the bar down');
		} else await sleep(3500);
		// on to the next round, or the end
		let moved = false;
		for (let i = 0; i < 70 && !moved; i++) {
			if (await host.has('.now-btn')) await host.tap(await host.find('.now-btn')).catch(() => {});
			else if (await host.has('.next')) await host.tap(await host.find('.next')).catch(() => {});
			const sH = await state(host);
			if (sH === 'end' || (sH === 'round' && (await state(friend)) === 'round')) moved = true;
			else await sleep(500);
		}
		if (!moved) {
			problems.push(`${view.name} duel: after round ${n} the game neither goes on nor ends`);
			await host.shot(J, `stuck-${n}`);
			await friend.shot(J, `stuck-${n}`);
			break;
		}
		if ((await state(host)) === 'end') {
			ended = true;
			break;
		}
	}
	if (!ended) {
		problems.push(`${view.name} duel: not over after 12 rounds`);
		for (const p of all) await p.page.close();
		return;
	}
	await Promise.all(all.map((p) => p.find('.duel-end', 15000)));
	await sleep(2500);
	async function checkEndMap(p: Player, shot: string) {
		if (!view.phone) return;
		const visible = await p.page.evaluate(() => {
			const map = document.querySelector('.end .result-map')?.getBoundingClientRect();
			const keys = document.querySelector('.end-actions')?.getBoundingClientRect();
			return (
				map &&
				keys &&
				map.height >= 250 &&
				map.top >= 0 &&
				map.left >= 0 &&
				map.right <= innerWidth &&
				map.bottom <= Math.min(keys.top, innerHeight)
			);
		});
		if (!visible)
			problems.push(
				`${view.name} duel ${shot}: rounds map is short or outside the space above the keys`
			);
	}
	await checkEndMap(host, 'end-winner');
	await checkEndMap(friend, 'end-other');
	for (const p of all) {
		const rows = await p.page.$$eval('.duel-end .rounds button.row', (buttons) =>
			buttons.map((row) =>
				Array.from(row.querySelectorAll('.side'), (cell) => ({
					score: parseInt(cell.querySelector('.score')?.textContent.replace(/\s/g, '') ?? '', 10),
					hit: cell.querySelector('.hit')?.textContent
				}))
			)
		);
		if (!rows.length) problems.push(`${view.name} duel ${p.who}: the round table is empty`);
		for (const [i, cells] of rows.entries()) {
			if (cells.length !== 2 || cells.some((cell) => !Number.isFinite(cell.score))) {
				problems.push(`${view.name} duel ${p.who}: round ${i + 1} is missing a player's score`);
				continue;
			}
			for (const [k, cell] of cells.entries()) {
				const tookHit = cell.score < cells[1 - k].score;
				if (Boolean(cell.hit) !== tookHit) {
					problems.push(
						`${view.name} duel ${p.who}: round ${i + 1}, column ${k + 1} scored ${cell.score}, expected ${tookHit ? 'a hit' : 'no hit'}, saw ${cell.hit ?? 'none'}`
					);
				}
			}
		}
	}
	await host.shot(J, 'end-winner');
	await friend.shot(J, 'end-other');
	const row = await friend.find('.duel-end .row');
	if (view.phone) await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
	await friend.tap(row);
	await sleep(1200);
	if (!(await row.evaluate((el) => el.getAttribute('aria-pressed') === 'true')))
		problems.push(`${view.name} duel end-row: the tapped round was not selected`);
	await checkEndMap(friend, 'end-row');
	await friend.shot(J, 'end-row', 'a round row tapped');
	await host.tap(await host.find('.again:not([disabled])'));
	await Promise.all(all.map((p) => p.roundReady()));
	await sleep(1500);
	await host.shot(J, 'again', 'health back to 6 000');
	await friend.shot(J, 'again-friend');
	if (!skipped) problems.push(`${view.name} duel: the deadline round never ran`);
	for (const p of all) await p.page.close();
}

// A challenge: the first player's finished game → "Do‘stni chaqirish" → the link. Two friends,
// guests in their own browsers, open it, play the same streets and land on one leaderboard; the
// second one's result has the crowd's ring from the challenge's players.
async function challenge(browser: Browser, view: View, dir: string) {
	const J = 'challenge';
	const QUICK = JSON.stringify({
		...ROOM_CHOICE,
		preset: 'easy',
		hints: { count: 0, per: 'round', kind: 'district', cost: 0 }
	});
	const host = new Player(view, 'host', dir);
	const friend = new Player(view, 'friend', dir);
	const friend2 = new Player(view, 'friend2', dir);
	await host.open(browser, { sg_choice: QUICK, sg_coach_done: '1' });
	await friend.open(browser, { sg_coach_done: '1' });
	await friend2.open(browser, { sg_coach_done: '1' });

	async function play(p: Player, n: number, off: number, ring = false) {
		for (let i = 1; i <= n; i++) {
			await p.roundReady();
			await p.guess(i * 20 + off, -i * 15 + off);
			await p.find('.next', 20000);
			await sleep(3500);
			if (ring) {
				const [label, line] = await p.page.evaluate(() => [
					document.querySelector('.sg-crowd-label')?.textContent ?? '',
					document.querySelector('.reveal .crowd')?.textContent?.trim() ?? ''
				]);
				if (!label || !line)
					problems.push(`${view.name} ${p.who} round ${i}: crowd ring "${label}", line "${line}"`);
			}
			if (i === 1) {
				await p.shot(J, 'result-1');
				if (p === friend2 && !(await p.has('.reveal .earned')))
					problems.push(`${view.name} friend2: a guess on the spot, no "Ko‘cha o‘rganildi"`);
			}
			await p.tap(await p.find('.next'));
		}
		await p.find('.final', 15000);
		await sleep(2500);
	}

	host.begin();
	await host.go('/');
	await sleep(1500);
	await host.tap(await host.findText(/^O‘ynash(?:\s|$)/i));
	await play(host, 3, 0);
	await host.shot(J, 'end', 'the end of a game: the way to challenge a friend');
	await host.page.evaluate(() => {
		for (const el of document.querySelectorAll<HTMLElement>('.result, .body'))
			if (el.scrollHeight > el.clientHeight) el.scrollTop = el.scrollHeight;
	});
	await host.tap(await host.findText(/Do‘stni chaqirish/i));
	await sleep(1200);
	await host.shot(J, 'share', 'the link to send');
	const link = await host.page.$eval('input.link', (i) => (i as HTMLInputElement).value);
	const path = new URL(link).pathname;

	// the second friend's first guess lands on the host's real place (a finished game shows it):
	// within 500 m, the street is learned; the only way a test can know where a street is
	const gameId = new URL(host.page.url()).pathname.split('/').pop();
	const actual = await host.page.evaluate(async (id) => {
		const r = await fetch(`${location.protocol}//${location.hostname}:8131/v1/games/${id}`, {
			credentials: 'include'
		});
		return ((await r.json()) as { rounds: { result: { actual: unknown } }[] }).rounds[0].result
			.actual;
	}, gameId);
	await friend2.page.setRequestInterception(true);
	friend2.page.on('request', (r) =>
		r.method() === 'POST' && r.url().endsWith('/rounds/1/guess')
			? r.continue({ postData: JSON.stringify({ pos: actual }) })
			: r.continue()
	);

	for (const [p, ring] of [
		[friend, true],
		[friend2, true]
	] as const) {
		p.begin();
		await p.go(path);
		await sleep(1800);
		await p.shot(J, 'landing', "a friend opens the challenge's link: taps");
		await p.tap(await p.find('.go:not([disabled])'));
		await play(p, 3, p === friend ? 30 : -40, ring);
		await p.shot(J, 'end', 'the end of the challenge: the place on the board');
		await p.go(path);
		await sleep(1500);
		await p.shot(J, 'after', 'the link again: the board');
		const rows = await p.page.$$eval('.board li', (l) => l.length);
		const want = p === friend ? 2 : 3;
		if (rows !== want) problems.push(`${view.name} ${p.who}: ${rows} on the board, want ${want}`);
		await p.go('/');
		await sleep(1500);
		const counts = await p.page.evaluate(
			() => (document.querySelector('.count') as HTMLElement | null)?.innerText ?? ''
		);
		const wantCount = p === friend2 ? /1 \/ \d+/ : /^(?!.*0 \/)/s;
		if (!wantCount.test(counts)) problems.push(`${view.name} ${p.who}: the home says "${counts}"`);
		await p.shot(J, 'home', p === friend2 ? 'one street learned' : 'none learned: no 0 / 177');
		if (p === friend2) {
			// a learned street says how close it was too, beside its gold tick (review 1208)
			await p.go('/me/streets');
			const how = await p.page
				.waitForFunction(
					() =>
						(document.querySelector('.row.learned .how') as HTMLElement | null)?.innerText.trim(),
					{ timeout: 15000 }
				)
				.then((h) => h.jsonValue())
				.catch(() => '');
			if (!/\d\s*(m|km)\b|Aniq topildi/.test(String(how)))
				problems.push(`${view.name} challenge: a learned street reads "${how}", want how close`);
			await sleep(800);
			await p.shot(
				J,
				'my-streets',
				`Ko‘chalarim: the learned street reads "${String(how).replace(/\s+/g, ' ')}"`
			);
		}
	}
	for (const p of [host, friend, friend2]) await p.page.close();
}

// Streets I miss. Only this laptop's database can say where a panorama is, so the guess that finds
// a street is sent there from the rounds table; every other guess lands in another country.
function roundSpot(gameId: string, n: number) {
	const out = execFileSync(
		'docker',
		[
			'exec',
			'postgres',
			'psql',
			'-U',
			'postgres',
			'-d',
			'shafaq_lcl',
			'-Atc',
			`SELECT ST_Y(p.pos), ST_X(p.pos) FROM rounds r JOIN panoramas p ON p.id = r.panorama_id WHERE r.game_id = '${gameId}' AND r.n = ${n}`
		],
		{ encoding: 'utf8' }
	);
	const [lat, lon] = out.trim().split('|').map(Number);
	return { lat, lon };
}

async function missed(browser: Browser, view: View, dir: string) {
	const J = 'missed';
	const CHOICE = JSON.stringify({
		...ROOM_CHOICE,
		preset: 'easy',
		hints: { count: 0, per: 'round', kind: 'district', cost: 0 }
	});
	const p = new Player(view, 'missed', dir);
	await p.open(browser, { sg_choice: CHOICE, sg_coach_done: '1' });

	// which rounds' guesses find their street; the others land far away
	let find = new Set<number>();
	await p.page.setRequestInterception(true);
	p.page.on('request', (r) => {
		const m = r.method() === 'POST' && r.url().match(/\/games\/([^/]+)\/rounds\/(\d+)\/guess$/);
		if (!m) return r.continue();
		const n = Number(m[2]);
		const pos = find.has(n) ? roundSpot(m[1], n) : { lat: 40.5, lon: 60.5 };
		r.continue({ postData: JSON.stringify({ pos }) });
	});
	const left = () =>
		p.page.evaluate(async () => {
			const r = await fetch(`${location.protocol}//${location.hostname}:8131/v1/me/missed`, {
				credentials: 'include'
			});
			return ((await r.json()) as { streets: unknown[] }).streets.length;
		});
	async function playAll() {
		for (let i = 1; ; i++) {
			await p.roundReady();
			await p.guess();
			await p.find('.next', 20000);
			await sleep(1500);
			await p.tap(await p.find('.next'));
			if (await p.page.waitForSelector('.final', { timeout: 4000 }).catch(() => null)) break;
			if (i > 12) throw new Error('the game does not end');
		}
		await sleep(2800);
	}

	p.begin();
	await p.go('/');
	await sleep(1500);
	await p.tap(await p.findText(/^O‘ynash(?:\s|$)/i));
	await playAll();
	const noRepeats = async () => {
		const plates = await p.page.$$eval('.stop-name b', (l) =>
			l.map((x) => (x as HTMLElement).innerText)
		);
		if (new Set(plates).size !== plates.length)
			problems.push(`${view.name} missed: a street twice in one game: ${plates.join(' / ')}`);
	};
	await noRepeats();
	const before = await left();
	if (before !== 3) problems.push(`${view.name} missed: ${before} on the list after 3 far guesses`);

	await p.go('/');
	await p.tap(await p.findText(/Profil$/i));
	await p.shot(J, 'profile', 'the ways to the missed and learned streets');
	await p.tap(await p.findText(/^Adashgan ko‘chalarim(?:\s|$)/i));
	await p.page.waitForFunction(() => location.pathname === '/me/missed');
	await sleep(1000);
	await p.shot(J, 'list', 'the worst first, one green button');

	// none found: the list stands, nothing cheers
	await p.tap(await p.findText(/O‘ynash/i));
	await p.page.waitForFunction(() => location.pathname.startsWith('/game/'));
	await p.roundReady();
	await p.shot(J, 'round', 'a round on the missed streets: the guess map frames all of Tashkent');
	await playAll();
	await p.shot(J, 'end-none', 'nothing found: the headline is what is left');
	const none = await p.page.$eval('.final-head h1', (h) => (h as HTMLElement).innerText);
	if (!/3 tasi qoldi/.test(none))
		problems.push(`${view.name} missed: nothing found says "${none}"`);

	// the first street found: it leaves the list; the home's sign stays where it was
	find = new Set([1]);
	await p.tap(await p.findText(/Yana o‘ynash/i));
	await p.page.waitForFunction(() => !document.querySelector('.final'), { timeout: 15000 });
	await playAll();
	await p.shot(J, 'end', 'one street left the list');
	await noRepeats();
	const after = await left();
	if (after !== before - 1)
		problems.push(`${view.name} missed: ${after} on the list, want ${before - 1}`);
	const sign = await p.page.$eval('.final-head', (h) => (h as HTMLElement).innerText);
	if (!/Adashgan/.test(sign)) problems.push(`${view.name} missed: the end's sign says "${sign}"`);

	// "Yana o‘ynash": the two left, found: the list is empty, the end says so, no next game
	find = new Set([1, 2]);
	await p.tap(await p.findText(/Yana o‘ynash/i));
	await p.page.waitForFunction(() => !document.querySelector('.final'), { timeout: 15000 });
	await playAll();
	await p.shot(J, 'end-all-learned', 'none left');
	await noRepeats();
	if ((await left()) !== 0) problems.push(`${view.name} missed: the list isn't empty at the end`);
	if (await p.findText(/Yana o‘ynash/i, 800).catch(() => null))
		problems.push(`${view.name} missed: "Yana o‘ynash" with nothing left to play`);
	await p.go('/');
	await p.tap(await p.findText(/Profil$/i));
	await p.tap(await p.findText(/^Adashgan ko‘chalarim(?:\s|$)/i));
	await sleep(1000);
	await p.shot(J, 'empty', 'the list, empty');
	await p.go('/');
	await sleep(1200);
	const home = await p.page.$eval(
		'header.picker-place:not(.concealed)',
		(a) => (a as HTMLElement).innerText
	);
	if (/Adashgan/.test(home)) problems.push(`${view.name} missed: the home's sign became "${home}"`);
	await p.page.close();
}

// Barg and the shop. Earning 900 honestly takes a while, so this laptop's ledger gets a test entry.
function grantBarg(userId: string, amount: number) {
	execFileSync(
		'docker',
		[
			'exec',
			'postgres',
			'psql',
			'-U',
			'postgres',
			'-d',
			'shafaq_lcl',
			'-c',
			`INSERT INTO barg_ledger (user_id, amount, reason, ref, note, key) VALUES ('${userId}', ${amount}, 'district', 'playtest', 'Playtest', 'playtest:${userId}')`
		],
		{ encoding: 'utf8' }
	);
}

async function shop(browser: Browser, view: View, dir: string) {
	const J = 'shop';
	const CHOICE = JSON.stringify({
		...ROOM_CHOICE,
		preset: 'easy',
		rounds: 3,
		hints: { count: 0, per: 'round', kind: 'district', cost: 0 }
	});
	const host = new Player(view, 'host', dir);
	const friend = new Player(view, 'friend', dir);
	await host.open(browser, { sg_choice: CHOICE, sg_coach_done: '1' });
	await friend.open(browser, { sg_coach_done: '1' });

	// which rounds' guesses find their place; the others land far away
	const finds = new Map<Player, Set<number>>([
		[host, new Set([1])],
		[friend, new Set([1, 2, 3])]
	]);
	for (const p of [host, friend]) {
		await p.page.setRequestInterception(true);
		p.page.on('request', (r) => {
			const m = r.method() === 'POST' && r.url().match(/\/games\/([^/]+)\/rounds\/(\d+)\/guess$/);
			if (!m) return r.continue();
			const n = Number(m[2]);
			const pos = finds.get(p)!.has(n) ? roundSpot(m[1], n) : { lat: 40.5, lon: 60.5 };
			r.continue({ postData: JSON.stringify({ pos }) });
		});
	}
	const balance = (p: Player) =>
		p.page.evaluate(async () => {
			const r = await fetch(`${location.protocol}//${location.hostname}:8131/v1/me`, {
				credentials: 'include'
			});
			return (await r.json()) as { barg: number; user: { id: string } };
		});
	async function playAll(p: Player, shotFirst = false) {
		for (let i = 1; ; i++) {
			await p.roundReady();
			if (shotFirst && i === 1) await p.shot(J, 'round-skinned', 'a round with skins on');
			await p.guess(i * 15, -i * 10);
			await p.find('.next', 20000);
			await sleep(3800);
			if (i === 1) await p.shot(J, shotFirst ? 'result-skinned' : 'result-earned');
			await p.tap(await p.find('.next'));
			if (await p.page.waitForSelector('.final', { timeout: 4000 }).catch(() => null)) break;
			if (i > 12) throw new Error('the game does not end');
		}
		await sleep(2800);
	}

	// a street found: Barg, said when it happens
	host.begin();
	await host.go('/');
	await sleep(1500);
	await host.tap(await host.findText(/^O‘ynash(?:\s|$)/i));
	await playAll(host);
	await host.shot(J, 'end-earned', 'what the game earned');
	if (!(await host.has('.earned-line')))
		problems.push(`${view.name} shop: no Barg at the end of a game with a street found`);
	const earned = await balance(host);
	if (earned.barg < 5) problems.push(`${view.name} shop: ${earned.barg} Barg after a street found`);

	// the profile, the wallet; the shop: too little
	await host.go('/');
	await host.tap(await host.findText(/Profil$/i));
	await sleep(1200);
	await host.shot(J, 'profile', 'the balance on the profile');
	await host.tap(await host.find('a[aria-label="Hamyon"]'));
	await sleep(800);
	await host.shot(J, 'wallet', 'how it is earned, where it came from');
	await host.tap(await host.findText(/Profil$/i));
	// Profil first: the wallet's own "Do‘kon" would be tapped as the page leaves
	await host.page.waitForFunction(() => location.pathname === '/me', { timeout: 10000 });
	await sleep(600);
	await host.tap(await host.findText(/^Do‘kon$/i));
	await host.page.waitForFunction(() => location.pathname === '/shop', { timeout: 10000 });
	await sleep(1000);
	await host.shot(J, 'shop', 'the shop: fixed prices');
	const tile = async (name: string, section: number) => {
		const tiles = await host.page.$$('.grid');
		const all = await tiles[section].$$('.tile');
		for (const t of all)
			if ((await t.evaluate((x) => (x as HTMLElement).innerText)).includes(name)) return t;
		throw new Error(`no ${name} in the shop`);
	};
	await host.tap(await tile('Oltin', 0));
	await sleep(600);
	await host.shot(J, 'too-little', 'too little Barg: what is missing, no dead button');
	await host.page.keyboard.press('Escape');
	await sleep(300);

	// bought and worn in one tap each
	grantBarg(earned.user.id, 900);
	await host.tap(await host.findText(/Profil$/i));
	await host.tap(await host.findText(/^Do‘kon$/i));
	await sleep(1000);
	for (const [name, section] of [
		['Oltin', 0],
		['Lojuvard', 1],
		['Nuqtalar', 2]
	] as const) {
		await host.tap(await tile(name, section));
		await sleep(500);
		if (section === 0) await host.shot(J, 'buy', 'one button: the price');
		await host.tap(await host.find('.sheet .act'));
		if (section === 0) {
			await sleep(300);
			await host.shot(J, 'bought', 'the moment it is yours');
		}
		await host.page.waitForFunction(() => !document.querySelector('.sheet'), { timeout: 8000 });
		await sleep(300);
	}
	await sleep(600);
	await host.shot(J, 'shop-worn', 'bought and worn');
	const left = await balance(host);
	const want = earned.barg + 900 - (100 + 60 + 80);
	if (left.barg !== want) problems.push(`${view.name} shop: balance ${left.barg}, want ${want}`);
	await host.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
	await sleep(400);
	await host.shot(J, 'shop-bottom');
	await host.go('/');
	await host.tap(await host.findText(/Profil$/i));
	await sleep(1200);
	await host.shot(J, 'profile-framed', 'the frame on the profile');

	// the skins in a game; its challenge for a friend
	finds.set(host, new Set());
	await host.go('/');
	await sleep(1500);
	await host.tap(await host.findText(/^O‘ynash(?:\s|$)/i));
	await playAll(host, true);
	await host.shot(J, 'end-skinned', 'the pin and the dotted trail');
	await host.page.evaluate(() => {
		for (const el of document.querySelectorAll<HTMLElement>('.result, .body'))
			if (el.scrollHeight > el.clientHeight) el.scrollTop = el.scrollHeight;
	});
	await host.tap(await host.findText(/Do‘stni chaqirish/i));
	await sleep(1200);
	const link = await host.page.$eval('input.link', (i) => (i as HTMLInputElement).value);
	await host.page.keyboard.press('Escape');

	// the friend beats the host: the challenge won, the frame on the board
	await friend.go(new URL(link).pathname);
	await sleep(1800);
	await friend.shot(J, 'landing', 'the challenger with their frame');
	await friend.tap(await friend.find('.go:not([disabled])'));
	await playAll(friend);
	await friend.shot(J, 'challenge-won', 'first on the board, the frame on the other row');
	const won = await friend.page.evaluate(() => document.querySelector('.earned-line')?.textContent);
	const friendBarg = await balance(friend);
	if (friendBarg.barg < 20)
		problems.push(`${view.name} shop: the winner has ${friendBarg.barg} Barg, "${won}"`);

	// a whole district learned: Uchtepa's seven streets, all found; the biggest reward has its moment
	finds.set(friend, new Set(Array.from({ length: 20 }, (_, i) => i + 1)));
	const gameId = await friend.page.evaluate(async () => {
		const api = `${location.protocol}//${location.hostname}:8131/v1`;
		const m = (await (await fetch(`${api}/maps`, { credentials: 'include' })).json())[0];
		const r = await fetch(`${api}/games`, {
			method: 'POST',
			credentials: 'include',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				map: 'place-uchtepa-tumani',
				rules: { ...m.rules, providers: ['demo'], rounds: 10, timeSec: 0, movement: 'nomove' }
			})
		});
		return ((await r.json()) as { id: string }).id;
	});
	await friend.go(`/game/${gameId}`);
	let plate = false;
	for (let i = 1; i <= 10 && !plate; i++) {
		await friend.roundReady();
		await friend.guess(10, 10);
		await friend.find('.next', 20000);
		await sleep(3500);
		plate = await friend.has('.reveal .district');
		if (!plate) {
			await friend.tap(await friend.find('.next'));
			await sleep(800);
		}
	}
	if (plate) await friend.shot(J, 'district-won', 'a whole district: the gold plate, the fanfare');
	else problems.push(`${view.name} shop: every street of a district found, no plate`);

	// a room: the frame in the lobby
	await host.go('/');
	await sleep(1500);
	await host.tap(await host.findText(/^Do‘stlar$/i));
	await host.page.waitForFunction(() => location.pathname.startsWith('/room/'), { timeout: 15000 });
	await sleep(1500);
	const code = host.page.url().split('/room/')[1].slice(0, 5);
	await friend.go(`/room/${code}`);
	await sleep(2500);
	await host.shot(J, 'lobby-framed', 'the frame in the lobby');

	// on to the podium: the frame on the result's table and the steps
	await sleep(2000);
	await host.tap(await host.findText(/^Boshlash$/i));
	for (let n = 1; n <= 3; n++) {
		await Promise.all([host.roundReady(), friend.roundReady()]);
		await friend.guess(5, 5);
		await host.guess(40, -30);
		await host.find('.ring-row', 20000);
		await sleep(3500);
		if (n === 1) {
			await host.shot(J, 'room-result', 'the frame in the table');
		}
		if (n < 3 || (await host.has('.now-btn'))) await host.tap(await host.find('.now-btn'));
	}
	await host.find('.podium', 20000);
	await sleep(3000);
	await host.shot(J, 'podium', 'the frame on the podium');
	await friend.page.close();
	await host.page.close();
}

// One landscape JPEG for the run. Its off-centre smile makes a horizontal crop easy to see.
let photoFixture: string | undefined;
async function testPicture(page: Page) {
	if (photoFixture) return photoFixture;
	const jpeg = await page.evaluate(() => {
		const canvas = document.createElement('canvas');
		canvas.width = 1200;
		canvas.height = 800;
		const ctx = canvas.getContext('2d')!;
		const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
		sky.addColorStop(0, '#357eb6');
		sky.addColorStop(1, '#d4f2e3');
		ctx.fillStyle = sky;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		function disc(x: number, y: number, radius: number, color: string) {
			ctx.beginPath();
			ctx.arc(x, y, radius, 0, 2 * Math.PI);
			ctx.fillStyle = color;
			ctx.fill();
		}
		disc(685, 390, 235, '#ffbb75');
		disc(601, 345, 23, '#493442');
		disc(769, 345, 23, '#493442');
		ctx.beginPath();
		ctx.arc(685, 395, 106, 0.16 * Math.PI, 0.84 * Math.PI);
		ctx.lineWidth = 18;
		ctx.lineCap = 'round';
		ctx.strokeStyle = '#493442';
		ctx.stroke();
		return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
	});
	const path = join(args.out!, 'playtest-photo.jpg');
	await writeFile(path, Buffer.from(jpeg, 'base64'));
	photoFixture = path;
	return path;
}

async function openTestAccount(host: Player) {
	const [session] = await Promise.all([
		host.page.waitForResponse(
			(r) =>
				new URL(r.url()).pathname === '/v1/session' && r.request().method() === 'POST' && r.ok()
		),
		host.go('/')
	]);
	const id = await host.page.evaluate(async (url) => {
		const r = await fetch(url, { credentials: 'include' });
		if (!r.ok) throw new Error('GET /v1/me: ' + r.status);
		const { user } = await r.json();
		if (!user.guest) throw new Error('the host did not start as a guest');
		return user.id as string;
	}, new URL('/v1/me', session.url()).href);
	// The two writes a Telegram link makes, together, for this guest only.
	execFileSync(
		'docker',
		[
			'exec',
			'-i',
			'postgres',
			'psql',
			'-U',
			'postgres',
			'-d',
			'shafaq_lcl',
			'-v',
			'ON_ERROR_STOP=1',
			'-v',
			'host=' + id,
			'--single-transaction',
			'-f',
			'-'
		],
		{
			input: `INSERT INTO identities (provider, subject, user_id, name)
		VALUES ('telegram', 'playtest-' || :'host', :'host', 'Playtest');
		UPDATE users SET guest = false WHERE id = :'host';`
		}
	);
	await host.page.reload({ waitUntil: 'networkidle2' });
	return id;
}

async function strangers(browser: Browser, view: View, dir: string) {
	const J = 'strangers';
	const winner = new Player(view, 'stranger', dir);
	const other = new Player(view, 'stranger-other', dir);
	const players = [winner, other];
	const fail = (message: string) => problems.push(view.name + ' strangers: ' + message);
	try {
		const ids = await Promise.all(
			players.map(async (p) => {
				await p.open(browser, { sg_coach_done: '1' });
				p.begin();
				return openTestAccount(p);
			})
		);
		await guessFarAway(other);
		const playDuel = /^O‘ynash\s+Butun O‘zbekiston$/i;
		await winner.findText(/^Duel$/i);
		await winner.shot(J, 'home-key');
		for (const p of players) await switchHomeMode(p, 'Duel');
		await winner.findText(playDuel);
		await winner.shot(J, 'home-duel');
		await winner.tap(await winner.findText(playDuel));
		await winner.find('.search .clock');
		await winner.shot(J, 'searching');
		await other.tap(await other.findText(playDuel));
		await other.page.waitForFunction(
			() => document.querySelector('.search h1')?.textContent?.includes('Raqib topildi!'),
			{ polling: 50 }
		);
		await other.shot(J, 'found');

		for (let round = 1; round <= 30; round++) {
			await Promise.all(players.map((p) => p.roundReady()));
			if (round === 1) {
				for (const p of players)
					checkAddress(p, J, /^\/duel\/[A-Z2-9]{5}\?mode=duel&place=uzbekistan#round-1$/);
			}
			await Promise.all(players.map((p) => p.guess()));
			await Promise.all(players.map((p) => p.find('.band, .duel-end')));
			await Promise.all(
				players.map((p) =>
					p.page.waitForFunction(
						(n) => {
							if (document.querySelector('.duel-end')) return true;
							return Number(document.querySelector('.duel-hud .round b')?.textContent) > n;
						},
						{ timeout: 45000 },
						round
					)
				)
			);
			if (await winner.has('.duel-end')) break;
		}

		const values: number[] = [];
		for (const [i, p] of players.entries()) {
			await p.find('.rating-change');
			await p.findText(/^Yangi raqib$/i);
			const lines = await p.page.$$eval('.rating-change', (els) =>
				els.map((el) => el.textContent?.replace(/\s/g, ''))
			);
			const expected = i === 0 ? '+' : '−';
			// "Reyting 1 016 +16" under each bar
			const own = /^\D*?(\d+)([+−])(\d+)$/.exec(lines[0] ?? '');
			const theirs = /^\D*?(\d+)([+−])(\d+)$/.exec(lines[1] ?? '');
			if (
				lines.length !== 2 ||
				!own ||
				!theirs ||
				own[2] !== expected ||
				theirs[2] === expected ||
				Number(own[3]) === 0 ||
				Number(own[1]) !== 1000 + (i === 0 ? 1 : -1) * Number(own[3]) ||
				Number(own[1]) + Number(theirs[1]) !== 2000
			)
				fail(p.who + ' has unexpected rating changes: ' + lines);
			values.push(Number(own?.[1]));
			await sleep(700);
			await p.shot(J, i ? 'end-other' : 'end-winner');
		}
		for (const [i, p] of players.entries()) {
			await p.go('/me');
			const row = await p.find('a[href="/rating"]');
			await row.scrollIntoView();
			const profileRating = await row.evaluate((el) =>
				el.querySelector('.fact')?.textContent?.split('·')[0].replace(/\s/g, '')
			);
			if (Number(profileRating) !== values[i]) fail(p.who + ' profile rating differs from the end');
			if (!i) await p.shot(J, 'profile-row');
			await p.tap(row);
			await p.find('.rating-row.mine');
			const shown = await p.page.$$eval('.rating-row', (rows) =>
				rows.map((row) => ({
					href: row.getAttribute('href'),
					value: Number(row.querySelector('.value')?.textContent?.replace(/\s/g, '')),
					mine: row.classList.contains('mine')
				}))
			);
			if (!shown.some((r) => r.href === '/u/' + ids[i] && r.value === values[i] && r.mine))
				fail(p.who + ' missing or incorrect in the rating table');
			for (const r of shown) {
				const j = ids.findIndex((id) => r.href === '/u/' + id);
				if (j >= 0 && r.value !== values[j]) fail('wrong table rating for ' + ids[j]);
			}
			if (!i) await p.shot(J, 'rating-table');
		}

		await winner.go('/');
		await winner.tap(await winner.findText(playDuel));
		await winner.findText(/^Kutaman$/i, 22000);
		if (
			!(await winner.page.$eval(
				'.search h1',
				(h) => h.textContent?.trim() === 'Hozir boshqa hech kim qidirmayapti'
			))
		)
			fail('the empty queue did not explain who is looking');
		await winner.findText(/^Do‘st bilan$/i);
		await winner.findText(/^Yakka o‘ynash$/i);
		await winner.shot(J, 'nobody');
		await Promise.all([
			winner.page.waitForResponse(
				(r) =>
					new URL(r.url()).pathname === '/v1/match' && r.request().method() === 'DELETE' && r.ok()
			),
			winner.tap(await winner.findText(/^Bekor qilish$/i))
		]);
		await winner.find('.home');
	} finally {
		await Promise.all(players.map((p) => p.page?.close()));
	}
}

async function photo(browser: Browser, view: View, dir: string) {
	const J = 'photo';
	const host = new Player(view, 'photo', dir);
	const friend = new Player(view, 'photo-friend', dir);
	const edit = 'a[aria-label="Ism va belgi"]';
	const framedPhoto = '[data-frame="frame-zar"] img';
	const camera = '[role=radio][aria-label="Rasm"]:not(:disabled)';
	const pictureShown = (p: Player, selector: string, timeout = 15000) =>
		p.page.waitForFunction(
			(selector: string) => {
				const img = document.querySelector<HTMLImageElement>(selector);
				return img && img.complete && img.naturalWidth > 0;
			},
			{ timeout },
			selector
		);
	await host.open(browser, { sg_choice: JSON.stringify(ROOM_CHOICE), sg_coach_done: '1' });
	host.begin();
	const id = await openTestAccount(host);
	await host.tap(await host.findText(/Profil$/i));
	await host.tap(await host.find(edit));
	const tile = await host.find('[role=radiogroup] > ' + camera + ':first-child');
	await host.findText(/^🐼$/u); // the rest of the picker has loaded too
	await host.shot(J, 'edit-before');
	const path = await testPicture(host.page);
	const [chooser] = await Promise.all([host.page.waitForFileChooser(), host.tap(tile)]);
	await chooser.accept([path]);
	const canvas = await host.find('[role=dialog][aria-label="Rasm"] canvas');
	await sleep(450); // the sheet slides into place before the pointer lands
	await host.shot(J, 'crop');
	const initialCrop = await canvas.evaluate((el) =>
		(el as HTMLCanvasElement).toDataURL('image/jpeg')
	);
	const box = await canvas.boundingBox();
	if (!box) throw new Error('the crop canvas is not on screen');
	const x = box.x + box.width / 2,
		y = box.y + box.height / 2;
	const movedX = x - box.width * 0.14;
	if (view.phone) {
		const finger = await host.page.touchscreen.touchStart(x, y);
		await finger.move(movedX, y);
		await finger.end();
	} else {
		await host.page.mouse.move(x, y);
		await host.page.mouse.down();
		await host.page.mouse.move(movedX, y, { steps: 8 });
		await host.page.mouse.up();
	}
	host.taps++;
	await host.page.waitForFunction(
		(el, initial) => (el as HTMLCanvasElement).toDataURL('image/jpeg') !== initial,
		{ timeout: 3000 },
		canvas,
		initialCrop
	);
	await host.shot(J, 'crop-moved', 'dragged the smile toward the centre');
	await host.tap(await host.findText(/^Tayyor$/i));
	await pictureShown(host, camera + '[aria-checked=true] img');
	await host.page.$eval('#profile-edit', (form) => form.scrollIntoView({ block: 'start' }));
	await pictureShown(host, '.preview img');
	await sleep(600); // the picked face's boing settles first
	await host.shot(J, 'edit-photo');
	await host.tap(await host.findText(/^Saqlash$/i));
	await pictureShown(host, edit + ' img');
	await pictureShown(host, 'nav a[href="/me"] img');
	await sleep(600); // the saved face's boing settles first
	await host.shot(J, 'profile');

	grantBarg(id, 100);
	await host.go('/shop');
	await host.tap(await host.find('[data-item="frame-zar"]'));
	await sleep(450); // the buy sheet slides into thumb's reach
	await host.tap(await host.find('.sheet .act'));
	await host.find('[data-item="frame-zar"].worn');
	await host.page.waitForSelector('.sheet', { hidden: true });

	await host.tap(await host.findText(/Do‘stlar$/i));
	await host.tap(await host.findText(/^Do‘stlarni chaqirish$/i));
	await sleep(700);
	const link = await roomInviteLink(host);
	await friend.open(browser, { sg_coach_done: '1' });
	friend.begin();
	await friend.go(link.pathname);
	await host.find('[aria-label="O‘yinchilar: 2"]');
	await pictureShown(host, '.players .me ' + framedPhoto);
	await host.shot(J, 'lobby');
	await host.tap(await host.findText(/^Boshlash$/i));
	for (let n = 1; n <= ROOM_CHOICE.rounds; n++) {
		await Promise.all([host.roundReady(), friend.roundReady()]);
		await friend.guess(5, 5);
		await host.guess(80, -60);
		await host.find('.ring-row', 20000);
		await sleep(600); // let the result panel finish rising before tapping its keys
		const last = await host.has('[role=timer][aria-label^="Natijalar:"]');
		if (n === 1) {
			// Hold the result while Yandex draws the pins, just as the host can on a phone.
			await host.tap(await host.find('button[aria-label="To‘xtatish"]'));
			const next = await host.findText(/^Keyingi raund$|^Natijalar$/i);
			await pictureShown(host, '.result .pin-player ' + framedPhoto).catch(() =>
				problems.push(view.name + ' photo: the result map did not show the framed photo pin')
			);
			await sleep(3000);
			await host.shot(J, 'result-1');
			await host.tap(next);
		} else {
			await host.tap(await host.findText(/^Hozir$/i));
		}
		if (last) break; // a small pool of demo streets can shorten the room
	}
	await Promise.all([
		pictureShown(host, '.podium ' + framedPhoto),
		pictureShown(friend, '.podium ' + framedPhoto)
	]);
	await sleep(3000); // the steps and scores rise on both phones
	await host.shot(J, 'podium');
	await friend.shot(J, 'podium-friend');

	await friend.go('/me/edit');
	await friend.tap(await friend.find(camera));
	await friend.find('[role=dialog][aria-label="Rasm qo‘yish uchun kiring"]');
	await sleep(450);
	await friend.shot(J, 'guest-camera');
	await friend.go('/u/' + id);
	await friend.tap(await friend.findText(/^Shikoyat qilish$/i));
	await friend.findText(/^Odobsiz rasm$/i);
	await sleep(450);
	await friend.shot(J, 'report');

	await host.go('/me/edit');
	await pictureShown(host, '.preview img');
	await host.tap(await host.findText(/^🐼$/u));
	const note = await host.find('.avatars + .field-note');
	if ((await note.evaluate((el) => el.textContent)) !== 'Saqlasangiz, rasm o‘chiriladi.')
		throw new Error('the photo removal note is missing');
	await note.scrollIntoView();
	await sleep(600);
	await host.shot(J, 'emoji-note');
	await host.tap(await host.findText(/^Saqlash$/i));
	const pen = await host.find(edit);
	if (!(await pen.evaluate((el) => el.textContent?.includes('🐼'))))
		throw new Error('the saved panda is missing from Profil');
	await sleep(600);
	await host.shot(J, 'back-to-emoji');
	await host.tap(pen);
	await host.findText(/^Rasm$/i);
	await host.find('[role=radio][aria-checked=true]');
	await host.shot(J, 'emoji-picker', 'the camera tile is back beside the chosen emoji');
	await friend.page.close();
	await host.page.close();
}

async function s6(browser: Browser, view: View, dir: string) {
	const J = 's6';
	const solo = new Player(view, 's6-solo', dir);
	const host = new Player(view, 's6-host', dir);
	const friend = new Player(view, 's6-friend', dir);
	const mix = new Player(view, 's6-mix', dir);
	const problem = (message: string) => problems.push(`${view.name} s6: ${message}`);
	async function check(label: string, action: () => Promise<void>) {
		try {
			await action();
		} catch (e) {
			problem(`FAILED ${label}: ${(e as Error).message}`);
		}
	}
	async function play(p: Player, label = /^O‘ynash(?:\s|$)/i) {
		await p.tap(await p.findText(label));
		await p.roundReady();
	}
	async function perfect(p: Player, path: string, pos: { lat: number; lon: number }) {
		if (!Number.isFinite(pos?.lat) || !Number.isFinite(pos?.lon))
			throw new Error(`no real spot for ${path}`);
		await p.page.setRequestInterception(true);
		p.page.on('request', (r) =>
			r.method() === 'POST' && new URL(r.url()).pathname === path
				? r.continue({ postData: JSON.stringify({ pos }) })
				: r.continue()
		);
	}
	async function settled(p: Player, selector = '[role=dialog]') {
		const target = await p.find(selector);
		await target.evaluate(async (el) => {
			await Promise.all(el.getAnimations().map((a) => a.finished));
		});
		return target;
	}
	async function compass() {
		const p = solo.page;
		const dial = await solo.find('button.north [role=img]');
		const degrees = () =>
			dial.evaluate((el) => Number(el.getAttribute('aria-label')?.match(/^(\d+)°$/)?.[1]));
		const initial = await degrees();
		const distance = (deg: number) => Math.min(deg % 360, 360 - (deg % 360));
		const x = view.width * (initial < 180 ? 0.85 : 0.15);
		const y = view.height * 0.42;
		let turned = initial;
		for (let i = 0; i < 3; i++) {
			const touch = view.phone ? await p.touchscreen.touchStart(x, y) : null;
			if (!touch) {
				await p.mouse.move(x, y);
				await p.mouse.down();
			}
			for (let step = 1; step <= 12; step++) {
				const to = x + ((view.width - 2 * x) * step) / 12;
				if (touch) await touch.move(to, y);
				else await p.mouse.move(to, y);
			}
			if (touch) await touch.end();
			else await p.mouse.up();
			// Let the viewer render the drag before reading the accessible heading.
			await p.evaluate(
				() =>
					new Promise<void>((done) =>
						requestAnimationFrame(() => requestAnimationFrame(() => done()))
					)
			);
			turned = await degrees();
			if (distance(turned) > 20 && turned !== initial) break;
		}
		if (!Number.isFinite(initial) || !(distance(turned) > 20) || turned === initial)
			problem(`panorama drag: compass went from ${initial}° to ${turned}°`);
		await solo.shot(J, 'compass-turned', `dragged from ${initial}° to ${turned}°`);
		await solo.tap(await solo.find('button.north'));
		await sleep(800);
		const north = await degrees();
		if (!(distance(north) <= 3)) problem(`compass reads ${north}° after facing north`);
		await solo.shot(J, 'compass-north', `800 ms after the compass tap: ${north}°`);
	}
	async function soloGame() {
		await solo.open(browser);
		await solo.go('/');
		await play(solo);
		await check('solo compass', compass);
		const id = new URL(solo.page.url()).pathname.split('/').pop()!;
		await perfect(solo, `/v1/games/${id}/rounds/1/guess`, roundSpot(id, 1));
		await solo.guess();
		const layer = await momentShot(solo, 'solo-5k');
		await check('solo result score', async () => {
			await solo.page.waitForFunction(
				() =>
					document.querySelector('.reveal .score .value')?.textContent?.replace(/\s/g, '') ===
					'5000',
				{ timeout: 700 }
			);
		});
		const next = await solo.findText(/^Keyingi raund$/i);
		if (layer && !(await solo.has('.moment')))
			problem('solo layer expired before the next-round tap');
		await solo.tap(next);
		await solo.page
			.waitForFunction(
				() =>
					document
						.querySelector('.hud:not(.hide) .st-round .st-n')
						?.textContent?.trim()
						.startsWith('2/'),
				{ timeout: 5000 }
			)
			.catch(() => {
				throw new Error('tapping Keyingi raund through the 5 000 layer did not start round 2');
			});
		await solo.roundReady();
		await solo.tap(await solo.find('.round-btn.pause'));
		await settled(solo);
		await solo.tap(await solo.findText(/^Bosh sahifaga chiqish$/i));
	}
	async function rules() {
		if (new URL(solo.page.url()).pathname !== '/') await solo.go('/');
		await solo.tap(await solo.find('button.rules'));
		await settled(solo);
		await solo.tap(await solo.find('.form .more summary'));
		const row = await solo.find('::-p-xpath(//div[normalize-space(text())="Kompas"]/..)');
		await row.scrollIntoView();
		const choices = await row.$$eval('button', (buttons) => buttons.length);
		if (choices !== 2) problem(`rules show ${choices} compass choices`);
		await solo.shot(J, 'rules-compass', `${choices} choices in the compass row`);
	}
	async function rename(from: string, name: string) {
		await friend.tap(await friend.find(from, 3000));
		await settled(friend);
		await friend.page.locator('form.sheet-body input.field').fill(name);
		if (name === 'Lola') await friend.shot(J, 'lobby-rename', 'the friend enters Lola');
		await friend.tap(await friend.findText(/^Saqlash$/i));
	}
	async function hostSees(name: string, selector: string, timeout = 3000) {
		await host.page
			.waitForFunction(
				(sel, text) =>
					Array.from(document.querySelectorAll<HTMLElement>(sel)).some(
						(el) => el.checkVisibility({ opacityProperty: true }) && el.innerText.includes(text)
					),
				{ timeout },
				selector,
				name
			)
			.catch(() => problem(`host did not show ${name} within ${timeout} ms`));
	}
	async function momentShot(p: Player, shot: string, name?: string) {
		const layer = await p.find('.moment', 6000).catch(() => null);
		if (!layer) {
			problem(`${p.who} did not show the 5 000 layer within 6 s`);
			return null;
		}
		await sleep(900);
		if (name) {
			const text = await layer.evaluate((el) => (el as HTMLElement).innerText);
			if (!text.replace(/\s/g, '').includes('5000') || !text.includes(name))
				problem(`${p.who} layer expected 5 000 and ${name}, saw ${text}`);
		}
		if (p === friend) {
			const sizes = await layer.evaluate((el) => {
				const score = document.querySelector('.reveal .score .value');
				if (!score) return null;
				const fontSize = (node: Element) => parseFloat(getComputedStyle(node).fontSize);
				return {
					score: fontSize(score),
					largest: Math.max(fontSize(el), ...Array.from(el.querySelectorAll('*'), fontSize))
				};
			});
			if (!sizes) problem('friend’s own result score is missing');
			else if (sizes.largest > sizes.score)
				problem(`friend’s 5 000 layer uses ${sizes.largest}px, above their ${sizes.score}px score`);
		}
		await p.shot(
			J,
			shot,
			name
				? `the perfect round seen by ${p.who}, expecting ${name}`
				: 'the perfect guess before tapping next'
		);
		return layer;
	}
	async function guessMap(p: Player) {
		await p.tap(await p.find(view.phone ? '.bottom .open-map' : '.minimap .size-btn'));
		await settled(p, view.phone ? '.minimap.open' : '.minimap.pinned');
		await p.page.waitForSelector('.minimap .map-box [class*="ground-pane"] *', { timeout: 15000 });
		return p.find('.minimap .map-box');
	}
	async function roomGame() {
		await Promise.all([host.open(browser), friend.open(browser)]);
		await host.go('/');
		await host.tap(await host.findText(/^Do‘stlar$/i));
		await host.tap(await host.find('.lobby button.rules:not(:disabled)'));
		const dialog = await settled(host);
		const two = await dialog.$(
			'::-p-xpath(.//*[normalize-space(.)="Raundlar"]/following-sibling::div/button[normalize-space(.)="2"])'
		);
		if (two) {
			await host.tap(two);
			await host.tap(await host.findText(/^Saqlash$/i));
		} else await host.page.keyboard.press('Escape');
		const path = new URL(host.page.url()).pathname;
		const hostName = await (
			await host.find('.players .me .name')
		).evaluate((el) => el.textContent!.trim());
		await friend.go(path);
		await check('lobby rename', () => rename('.players .me button.player', 'Lola'));
		await hostSees('Lola', '.players li:not(.me) .name', 2000);
		await host.shot(J, 'lobby-host-sees', 'the friend’s name on the host’s lobby');
		await host.tap(await host.findText(/^Boshlash$/i));
		await Promise.all([host.roundReady(), friend.roundReady()]);
		// A room writes its SQL rounds after scoring. Its live, scored position is in the local snapshot.
		const code = path.split('/').pop()!.toUpperCase();
		const snapshot = JSON.parse(
			execFileSync(
				'docker',
				['exec', 'redis', 'redis-cli', '-n', '1', '--raw', 'GET', 'room:' + code],
				{ encoding: 'utf8' }
			)
		);
		await perfect(host, `/v1/rooms/${code}/rounds/1/guess`, snapshot.round.actual);
		const rounds = await host.page.$eval('.st-round small', (el) =>
			Number(el.textContent?.slice(1))
		);
		if (!Number.isInteger(rounds) || rounds < 1) throw new Error('room has no round count');
		if (two && rounds !== 2) problem(`host chose two rounds, room started with ${rounds}`);
		// Place the host's pin ahead of time so loading the map cannot consume the rename deadline.
		await host.tap(await guessMap(host));
		const submit = await host.find('.btn-guess:not(:disabled)');
		await friend.guess();
		await check('waiting name', async () => {
			await friend.findText(/^Ismingiz:\s*Lola$/i, 3000);
		});
		await friend.shot(J, 'waiting-name', 'the friend has guessed and can change their name');
		await check('waiting rename', () => rename('.waiting-name button', 'Lola Two'));
		// The result table can be the first place on the host’s screen that lists names.
		const seesTwo = hostSees('Lola Two', '.players-chip, .players .name, .table .name');
		await host.tap(submit);
		await Promise.all([
			seesTwo,
			momentShot(friend, 'room-5k-friend', hostName),
			momentShot(host, 'room-5k-host', 'Siz!')
		]);
		await host.tap(await host.find('.hold-btn'));
		await check('result rename pencil', () =>
			rename('.table li.me .name button:has(svg)', 'Lola Uch')
		);
		await hostSees('Lola Uch', '.table li:not(.me) .name');
		await host.shot(J, 'result-rename', 'Lola Uch in the host’s round table');
		await host.tap(await host.find('.next:not(:disabled)'));
		for (let n = 2; n <= rounds; n++) {
			await Promise.all([host.roundReady(), friend.roundReady()]);
			await friend.guess();
			await host.guess();
			await host.tap(await host.find('.now-btn:not(:disabled)'));
		}
		await settled(friend, '.podium .me');
		await check('final rename', () => rename('.podium .me .name button', 'Lola Tort'));
		await hostSees('Lola Tort', '.podium li:not(.me) .name');
		await settled(host, `.end .stops .stop:nth-child(${rounds})`);
		const flag = await host.find('.end .stop-score .perfect img');
		await flag.evaluate((el) => {
			const { x, y, width, height } = el.getBoundingClientRect();
			if (document.elementFromPoint(x + width / 2, y + height / 2) !== el)
				el.scrollIntoView({ block: 'center', behavior: 'instant' });
		});
		await host.shot(J, 'final-rename', 'the host’s podium after the friend’s final rename');
	}
	async function mixedPlaces() {
		await mix.open(browser);
		await mix.go('/');
		for (const slug of ['buxoro-viloyati', 'samarqand-viloyati']) {
			await tapTile(mix, slug);
			await mix.tap(await mix.find('.picker-map .take:not(.taken):enabled'));
			await mix.find('.picker-map .take.taken');
			await mix.tap(await mix.find('.picker-map .back'));
		}
		await play(mix, /^O‘ynash\s+Buxoro · Samarqand$/i);
		await guessMap(mix);
		await mix.find('.guess-map[data-pick-bounds-ready]');
		await mix.shot(J, 'mix-outlines', 'Buxoro and Samarqand outlined on the guess map');
	}
	try {
		await check('solo', soloGame);
		await check('home rules', rules);
		await check('room', roomGame);
		await check('mixed places', mixedPlaces);
	} finally {
		for (const p of [solo, host, friend, mix]) await p.page?.browserContext().close();
	}
}

async function learn(browser: Browser, view: View, dir: string) {
	const p = new Player(view, 'learn', dir);
	await p.open(browser);
	p.begin();
	const shot = (name: string) => p.shot('learn', name);
	const button = async (text: RegExp) => p.tap(await p.findText(text));
	const fail = (why: string) => {
		throw new Error(why);
	};
	const tile = (slug: string) => tapTile(p, slug);
	// In a quiz, a tap among small shapes first zooms in; the next tap picks.
	async function pick(slug: string) {
		for (let i = 0; i < 4; i++) {
			await tile(slug);
			await sleep(450);
			if (await p.page.$(`path[data-x].selected[data-slug="${slug}"]`)) return;
		}
		fail('could not pick ' + slug);
	}
	const widths = (slugs: string[]) =>
		p.page.evaluate(
			(ids: string[]) =>
				ids.map(
					(id) =>
						document
							.querySelector(`path[data-x][data-slug="${CSS.escape(id)}"]`)!
							.getBoundingClientRect().width
				),
			slugs
		);
	const asked = async () =>
		(await p.find('.pill[data-item]')).evaluate((el) => el.getAttribute('data-item')!);
	async function findAll(size: number, practice: boolean) {
		const attempts = size + Number(practice);
		for (let index = 0; index < attempts; index++) {
			await p.find(`[data-question="${index + 1}"]`);
			const target = await asked();
			const choice =
				index === 0
					? await p.page.$eval(`path[data-x]:not([data-slug="${target}"])`, (el) =>
							el.getAttribute('data-slug')!
						)
					: target;
			if (index === 0 && practice) {
				// In a crowded cluster the first double tap just zooms. Try the enlarged tile again.
				for (let attempt = 0; attempt < 4; attempt++) {
					await tapTile(p, choice, true);
					if (await p.page.$('.caption')) break;
				}
			} else {
				await pick(choice);
				await button(/^tasdiqlash$/i);
			}
			if (index === 0 && practice) {
				await p.find('.caption');
				await sleep(400);
				await shot('toshkent-wrong');
				await button(/^davom etish$/i);
			}
		}
	}
	// the faces of the missed places are drawn when the card is (they are fetched at the miss)
	async function facesDrawn() {
		const blank = await p.page.$$eval(
			'.misses div',
			(rows) => rows.filter((r) => !r.querySelector('svg path')).length
		);
		if (blank) fail(`${blank} missed row(s) without a face when the card showed`);
	}
	await p.go('/learn');
	await p.find('a[href*="uz-regions?"]');
	await shot('country');
	await tile('buxoro-viloyati');
	await p.find('a[href*="uz-buxoro-viloyati?"]');
	await sleep(400);
	await tile('jondor-tumani');
	await p.find('.caption');
	await sleep(300);
	await shot('buxoro-jondor');
	await p.tap(await p.find('.atlas .back'));
	await p.find('a[href*="uz-regions?"]');
	await sleep(400);
	await tile('toshkent-viloyati');
	await p.find('a[href*="uz-toshkent-viloyati?"]');
	await tile('toshkent');
	await p.find('a[href*="uz-toshkent?"]');
	while (!(await p.page.$('[data-level="13"]'))) await button(/^›$/);
	await p.tap(await p.find('a[href*="uz-toshkent?mode=learn"][href$="size=13"]'));
	await findAll(13, true);
	// the whole of Tashkent known: the big gold map holds a moment with its shine, then the card
	await p.find('.shine', 5000);
	await sleep(700);
	await shot('toshkent-all-gold');
	await p.find('[data-result]');
	await p.page.waitForFunction(() =>
		document.querySelector('[data-result] h1')?.textContent?.includes('13 / 13')
	);
	if (await p.page.$('[data-result] .btn-ghost')) fail('a second key on a fully known quiz');
	await p.findText(/^sinov$/i);
	await shot('toshkent-learned');
	await p.go('/learn/uz-regions?mode=test&kind=find&size=5');
	await findAll(5, false);
	await p.find('[data-result]');
	await p.page.waitForFunction(() =>
		document.querySelector('[data-result] h1')?.textContent?.includes('4 / 5')
	);
	await facesDrawn();
	if (await p.page.$eval('[data-result]', (el) => el.textContent!.includes('Yangi rekord')))
		fail('a record on the first Sinov');
	await shot('regions-score');
	// a Sinov question left alone: red edges under 5 s, then the place lights green, "Vaqt tugadi!"
	await p.go('/learn/uz-regions?mode=test&kind=find&size=5');
	await p.find('[data-question="1"]');
	await p.find('.danger.on', 16000);
	await sleep(1500);
	await shot('test-low-time');
	await p.page.waitForFunction(
		() => document.querySelector('.caption')?.textContent === 'Vaqt tugadi!',
		{ timeout: 8000 }
	);
	if (!(await p.page.$('path.top.correct'))) fail('no green place at the time-out');
	await sleep(300);
	await shot('test-time-up');
	// small regions on a phone: the first tap zooms in, the next one picks
	await p.go('/learn/uz-regions?mode=learn&kind=find&size=14');
	await p.find('[data-question="1"]');
	await sleep(500);
	const trio = ['andijon-viloyati', 'namangan-viloyati', 'fargona-viloyati'];
	const before = await widths(trio);
	await tile('andijon-viloyati');
	await sleep(600);
	if (before.filter((w) => w < 40).length >= 2) {
		const after = await widths(trio);
		if (await p.page.$('path.top.selected')) fail('a tap among small regions picked one');
		if (after.some((w) => w < 80)) fail(`zoomed widths ${after.map(Math.round)}`);
		await shot('regions-zoom');
	}
	const target = await asked();
	await pick('andijon-viloyati');
	await button(/^tasdiqlash$/i);
	if (target !== 'andijon-viloyati') {
		const cap = await p.find('.caption');
		const box = (await cap.boundingBox())!;
		const width = p.page.viewport()!.width;
		if (box.x < 11 || box.x + box.width > width - 11 || box.height > 40)
			fail(`the caption is cut or wraps: ${JSON.stringify(box)}`);
		await sleep(600); // the camera frames the real place and the missed one
		const seen = await p.page.$$eval('path[data-x].wrong, path[data-x].correct', (els) =>
			els.every((el) => {
				const r = el.getBoundingClientRect();
				return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
			})
		);
		if (!seen) fail('the missed or the real region is off screen');
		const red = (await (await p.find('path[data-x].wrong')).boundingBox())!;
		const capNow = (await cap.boundingBox())!;
		if (
			capNow.x < red.x + red.width &&
			red.x < capNow.x + capNow.width &&
			capNow.y < red.y + red.height &&
			red.y < capNow.y + capNow.height
		)
			fail('the caption sits on the missed region');
		await shot('regions-wrong-edge');
	}
	await p.go('/learn/uz-districts?mode=learn&kind=find&size=5');
	const district = await asked();
	const part = await p.page.$eval('[data-item]', (p) => p.getAttribute('data-part')!);
	await pick(part);
	await button(/^tasdiqlash$/i);
	await p.find(`path[data-x][data-slug="${district}"]`);
	await sleep(400);
	await shot('district-second-step');
	await pick(district);
	await button(/^tasdiqlash$/i);
	await p.find('[data-question="2"]');
	await p.go('/learn/uz-toshkent?mode=learn&kind=name&size=5');
	const name = await asked();
	await p.find(`[data-choice="${name}"]`);
	await sleep(300);
	await shot('name-it');
	await p.tap(await p.find(`[data-choice="${name}"]`));
	await p.find('[data-question="2"]');
	await p.page.browserContext().close();
	// the names on a part's map in Russian
	const ru = new Player(view, 'learn', dir);
	ru.n = p.n;
	await ru.open(browser, { sg_lang: 'ru' });
	await ru.go('/learn?at=buxoro-viloyati');
	await ru.find('a[href*="uz-buxoro-viloyati?"]');
	await sleep(600);
	await ru.shot('learn', 'buxoro-ru');
	await ru.page.browserContext().close();
}

// KADASTR: the mahalla borders (P1111 3.3, decision 0023): Yunusobod, Qibray, the credit.
async function mahallas(browser: Browser, view: View, dir: string) {
	const p = new Player(view, 'mahallas', dir);
	await p.open(browser);
	p.begin();
	const shot = (name: string) => p.shot('mahallas', name);
	const button = async (text: RegExp) => p.tap(await p.findText(text));
	const fail = (why: string) => {
		throw new Error(why);
	};
	const tile = (slug: string) => tapTile(p, slug);
	async function pick(slug: string) {
		for (let i = 0; i < 5; i++) {
			await tile(slug);
			await sleep(450);
			if (await p.page.$(`path[data-x].selected[data-slug="${slug}"]`)) return;
		}
		fail('could not pick ' + slug);
	}
	const asked = async () =>
		(await p.find('.pill[data-item]')).evaluate((el) => el.getAttribute('data-item')!);
	// every answer right, but the first one wrong on purpose when asked to
	async function findAll(size: number, wrongFirst: boolean, wrongShot = '') {
		const attempts = size + Number(wrongFirst);
		for (let index = 0; index < attempts; index++) {
			await p.find(`[data-question="${index + 1}"]`);
			if (index === 0) await sleep(500);
			const target = await asked();
			if (index === 0 && wrongFirst) {
				const other = await p.page.$eval(`path[data-x]:not([data-slug="${target}"])`, (el) =>
					el.getAttribute('data-slug')!
				);
				for (let attempt = 0; attempt < 5; attempt++) {
					await tapTile(p, other, true);
					if (await p.page.$('.caption')) break;
					await sleep(300);
				}
				await p.find('.caption');
				await sleep(700);
				await shot(wrongShot);
				await button(/^davom etish$/i);
			} else {
				await pick(target);
				await button(/^tasdiqlash$/i);
			}
		}
	}
	const creditSeen = async (why: string) => {
		const a = await p.page.$('a[href*="github.com/pdlpad/SOATO"]');
		if (!a) return fail('no SOATO credit link on the map ' + why);
		if (!(await a.isIntersectingViewport())) fail('the SOATO credit is off screen ' + why);
	};
	const mahallaTiles = () => p.page.$$eval('path[data-x][data-slug^="mahalla-"]', (e) => e.length);

	await p.go('/learn');
	await p.find('a[href*="uz-regions?"]');
	await sleep(400);
	await tile('toshkent-viloyati');
	await p.find('a[href*="uz-toshkent-viloyati?"]');
	await tile('toshkent');
	await p.find('a[href*="uz-toshkent?"]');
	await sleep(600);
	await shot('city');
	await tile('yangi-toshkent-tumani');
	await p.page.waitForFunction(
		() => /tez orada/i.test(document.querySelector('.caption')?.textContent ?? ''),
		{
			timeout: 5000
		}
	);
	await sleep(300);
	await shot('yangi-toshkent-soon');
	await tile('yunusobod-tumani');
	await p.find('a[href*="mahallas-yunusobod-tumani?"]');
	await sleep(900);
	const n = await mahallaTiles();
	if (n !== 64) fail(`Yunusobod draws ${n} mahalla tiles, not 64`);
	await creditSeen('inside Yunusobod');
	await shot('yunusobod');
	// the corner square goes up to the city
	await p.tap(await p.find('.atlas .back'));
	await p.find('a[href*="uz-toshkent?"]');
	await sleep(400);
	await tile('yunusobod-tumani');
	await p.find('a[href*="mahallas-yunusobod-tumani?"]');

	await p.go('/learn/mahallas-yunusobod-tumani?mode=learn&kind=find&size=5');
	await p.find('[data-question="1"]');
	await creditSeen('in the quiz');
	await findAll(5, true, 'yunusobod-wrong');
	await p.find('[data-result]');
	await sleep(700);
	if (!(await p.page.$('[data-result] .mini svg path'))) fail('no small map on the end screen');
	const blank = await p.page.$$eval(
		'.misses div',
		(rows) => rows.filter((r) => !r.querySelector('svg path')).length
	);
	if (blank) fail(`${blank} missed row(s) without a face`);
	await shot('yunusobod-end');

	await p.go('/learn/mahallas-yunusobod-tumani?mode=test&kind=name&size=5');
	for (let i = 1; i <= 5; i++) {
		await p.find(`[data-question="${i}"]`);
		const name = await asked();
		await p.find(`[data-choice="${name}"]`);
		if (i === 1) {
			await sleep(400);
			await shot('yunusobod-name');
		}
		await p.tap(await p.find(`[data-choice="${name}"]`));
	}
	await p.find('[data-result]');
	await sleep(700);
	await shot('yunusobod-test');

	await p.go('/learn?at=toshkent-viloyati');
	await p.find('a[href*="uz-toshkent-viloyati?"]');
	await sleep(500);
	await tile('qibray-tumani');
	await p.find('a[href*="mahallas-qibray-tumani?"]');
	await sleep(800);
	await creditSeen('inside Qibray');
	await shot('qibray');
	await button(/^mavzelar$/i);
	await p.find('a[href*="mavzes-qibray-tumani?"]');
	await sleep(500);
	await tile('mavze-salar');
	await sleep(500);
	const bubble = await p.page.$eval('.caption', (el) => el.textContent ?? '').catch(() => '');
	if (!/Salar/.test(bubble) || !/mahallalari/.test(bubble)) {
		throw new Error(`the Salar mavze bubble lacks Salar and mahallalari: "${bubble}"`);
	}
	await shot('qibray-mavzes');
	await p.tap(await p.find('.atlas .back'));
	await p.find('a[href*="uz-toshkent-viloyati?"]');
	await p.page.browserContext().close();

	const ru = new Player(view, 'mahallas', dir);
	ru.n = p.n;
	await ru.open(browser, { sg_lang: 'ru' });
	await ru.go('/learn?at=yunusobod-tumani');
	await ru.find('a[href*="mahallas-yunusobod-tumani?"]');
	await sleep(900);
	await ru.shot('mahallas', 'yunusobod-ru');
	await ru.page.browserContext().close();
}

// KADASTR: decision 0031. The mavze as a bridge: the switch, the bubbles, the hint while learning
// (never in Sinov), and the mavze quiz, in Chilonzor.
async function mavzes(browser: Browser, view: View, dir: string) {
	const p = new Player(view, 'mavzes', dir);
	await p.open(browser);
	p.begin();
	const shot = (name: string) => p.shot('mavzes', name);
	const button = async (text: RegExp) => p.tap(await p.findText(text));
	const fail = (why: string) => {
		throw new Error(why);
	};
	const tile = (slug: string) => tapTile(p, slug);
	const caption = () => p.page.$eval('.caption', (el) => el.textContent ?? '').catch(() => '');
	const pill = () =>
		p.page.$eval('.pill[data-item]', (el) => el.querySelector('small')?.textContent?.trim() ?? '');
	const asked = async () =>
		(await p.find('.pill[data-item]')).evaluate((el) => el.getAttribute('data-item')!);
	const api = async (path: string) =>
		(await fetch(args.url.replace(':8130', ':8131') + path)).json();
	const mahallaMap = await api('/v1/places/chilonzor-tumani/mahallas');
	const hints: Record<string, string> = {};
	for (const sh of mahallaMap.shapes) if (sh.hint) hints[sh.slug] = sh.hint.uz;
	const qatortol = mahallaMap.shapes.find(
		(sh: { name: { uz: string } }) => sh.name.uz === 'Qatortol mahallasi'
	).slug;
	async function bubble(slug: string, must: RegExp[], name: string) {
		for (let i = 0; i < 5; i++) {
			await tile(slug);
			await sleep(500);
			const c = await caption();
			if (must.every((r) => r.test(c))) {
				await shot(name);
				return;
			}
		}
		fail(`the bubble on ${slug} lacks ${must.join(', ')}: "${await caption()}"`);
	}
	// right answers only: pick the asked shape, then confirm
	async function answer(target: string) {
		for (let i = 0; i < 5; i++) {
			await tile(target);
			await sleep(450);
			if (await p.page.$(`path[data-x].selected[data-slug="${target}"]`)) break;
		}
		await p.tap(await p.findText(/^tasdiqlash$/i));
	}

	await p.go('/learn?at=chilonzor-tumani');
	await p.find('a[href*="mahallas-chilonzor-tumani?"]');
	await p.findText(/^mahallalar$/i);
	await p.findText(/^mavzelar$/i);
	await sleep(800);
	await bubble(qatortol, [/Qatortol/, /Chilonzor-9/], 'mahalla-bubble');
	await button(/^mavzelar$/i);
	await p.find('a[href*="mavzes-chilonzor-tumani?"]');
	await sleep(900);
	await bubble('mavze-chilonzor-9', [/Chilonzor-9/, /Qatortol/, /Cho‘ponota/], 'mavze-bubble');

	// O‘rganish: every asked mahalla in a mavze shows its mavze under the name
	await p.go('/learn/mahallas-chilonzor-tumani?mode=learn&kind=find&size=20');
	let hinted = 0;
	for (let i = 1; i <= 20 && hinted < 2; i++) {
		await p.find(`[data-question="${i}"]`);
		await sleep(300);
		const id = await asked();
		const small = await pill();
		if (hints[id] && small !== hints[id])
			fail(`learning ${id}: hint "${small}", not "${hints[id]}"`);
		if (!hints[id] && small) fail(`learning ${id}: a hint "${small}" where it has no mavze`);
		if (hints[id] && ++hinted === 1) await shot('learn-hint');
		await answer(id);
	}
	if (!hinted) fail('no hinted mahalla among the first 20');
	// Sinov: never a hint
	await p.go('/learn/mahallas-chilonzor-tumani?mode=test&kind=find&size=5');
	for (let i = 1; i <= 5; i++) {
		await p.find(`[data-question="${i}"]`);
		const id = await asked();
		if (await pill()) fail(`Sinov shows a hint for ${id}`);
		await answer(id);
	}
	// the mavze quiz, all right, to its end screen
	await p.go('/learn/mavzes-chilonzor-tumani?mode=learn&kind=find&size=5');
	for (let i = 1; i <= 5; i++) {
		await p.find(`[data-question="${i}"]`);
		await sleep(300);
		if (i === 1) await shot('mavze-question');
		await answer(await asked());
	}
	await p.find('[data-result]');
	await sleep(700);
	if (!(await p.page.$('[data-result] .mini svg path')))
		fail('no small map on the mavze end screen');
	await shot('mavze-end');
	await p.go('/learn/mavzes-chilonzor-tumani?mode=learn&kind=name&size=5');
	await p.find('[data-question="1"]');
	await sleep(600);
	if (!(await pill())) fail('the name question shows no hint while learning');
	await shot('mavze-name');
	await p.page.browserContext().close();

	const ru = new Player(view, 'mavzes', dir);
	ru.n = p.n;
	await ru.open(browser, { sg_lang: 'ru' });
	await ru.go('/learn?at=chilonzor-tumani');
	await ru.find('a[href*="-chilonzor-tumani?"]');
	await ru.tap(await ru.findText(/^кварталы$/i));
	await ru.find('a[href*="mavzes-chilonzor-tumani?"]');
	await sleep(900);
	await ru.shot('mavzes', 'chilonzor-ru');
	await ru.page.browserContext().close();
}

// P1111 3.4: explore the world, find countries, and match flags and capitals.
async function world(browser: Browser, view: View, dir: string) {
	const p = new Player(view, 'world', dir);
	await p.open(browser);
	let yandexHost = '';
	await p.page.setRequestInterception(true);
	p.page.on('request', (r) => {
		const host = new URL(r.url()).hostname;
		if (!/(^|\.)(yandex|yastatic|yandexcloud)\./i.test(host)) return r.continue();
		yandexHost = host;
		return r.abort();
	});
	p.begin();
	const shot = async (name: string, note: string) => {
		await sleep(400); // the atlas camera glides for 360 ms
		await p.page.evaluate(() =>
			Promise.all(
				[...document.querySelectorAll<HTMLImageElement>('img[src^="/flags/"]')].map((img) =>
					img.decode()
				)
			)
		);
		await p.shot('world', name, note);
	};
	const button = async (re: RegExp) => p.tap(await p.findText(re));
	const square = async (label: string) => p.tap(await p.find(`button[aria-label="${label}"]`));
	const heading = (title: string) => p.find(`aria/${title}[role="heading"]`);
	const tile = (slug: string) => tapTile(p, slug);
	async function root() {
		await p.findText(/^Viloyatlar$/);
		await p.find('button[aria-label="Osiyo"] svg path');
	}

	await p.go('/learn');
	await root();
	await shot('uzbekistan', 'Uzbekistan’s regions and the first learning card');
	await square('Osiyo');
	await heading('Osiyo davlatlari');
	await p.find('.names text::-p-text(O‘zbekiston)'); // home, named on Asia's map
	await shot('asia', 'Asia’s countries on the map and card');
	await tile('country-jp');
	await p.find('.caption::-p-text(Yaponiya)');
	await shot('japan', 'Japan named in the map bubble');
	await square('Dunyo');
	await heading('Dunyo davlatlari');
	const continents = await p.page.$$eval(
		'svg[aria-label="Dunyo"] path[role="button"]',
		(els) => els.length
	);
	if (continents !== 6) throw new Error(`Expected six continents, saw ${continents}`);
	await shot('continents', 'All six continents on the world map');
	await tile('yevropa');
	await heading('Yevropa davlatlari');
	await sleep(400); // measure the Vatican dot once Europe is in place
	await p.tap(await p.find('circle[data-slug="country-va"]'));
	await p.find('.caption::-p-text(Vatikan)');
	await shot('vatican', 'The Vatican named after a tap on its dot');
	await button(/^Bayroqlar$/);
	await heading('Yevropa bayroqlari');
	await tile('country-fr');
	await p.find('.caption img[src="/flags/fr.svg"]');
	await shot(
		'europe-flags-card',
		'Europe’s card switched to flags: a tap on France shows its flag'
	);
	await square('Dunyo');
	await heading('Dunyo bayroqlari');
	await tile('osiyo');
	await heading('Osiyo bayroqlari');
	await tile('country-uz');
	await root();
	await shot('uzbekistan-again', 'Uzbekistan’s regions after entering from Asia');

	async function question(n: number) {
		const pill = await p.find(`[data-question="${n}"][data-item]`);
		return pill.evaluate((el) => ({
			country: el.getAttribute('data-item')!.replace(/^(flag|capital)-/, 'country-'),
			part: el.getAttribute('data-part')
		}));
	}
	async function confirm(slug: string) {
		for (let i = 0; i < 4; i++) {
			// tapTile hits the label point (also the centre of a tiny country's dot). Wait past
			// the double-tap window, or the next tap would answer instead of selecting.
			await tile(slug);
			await sleep(450);
			if (await p.has(`[data-slug="${slug}"].selected`)) {
				await button(/^tasdiqlash$/i);
				return;
			}
			// A crowded first tap zooms. Measure the same place again after the glide.
		}
		throw new Error('Could not select ' + slug);
	}
	async function wrongCountry(target: string) {
		const other = await p.find(
			`path[role="button"][data-slug^="country-"]:not([data-slug="${target}"])`
		);
		return other.evaluate((el) => el.getAttribute('data-slug')!);
	}
	const key = (country: string, wrong = false) =>
		p.find(
			wrong
				? `button[data-choice]:not([data-choice="${country}"]):enabled`
				: `button[data-choice="${country}"]:enabled`
		);
	async function correction(target: string, name: string, note: string) {
		await p.find(`path.correct[data-slug="${target}"]`);
		await p.find('.caption::-p-text(Bu —)');
		const next = await p.findText(/^davom etish$/i);
		await shot(name, note);
		await p.tap(next);
	}
	const result = () => p.find('aria/Xaritaga[role="link"]');
	// Five places, plus one extra question for the miss in each learning level.
	await p.go('/learn/countries-osiyo?mode=learn&kind=find&size=5');
	for (let n = 1; n <= 6; n++) {
		const { country } = await question(n);
		await confirm(n === 1 ? await wrongCountry(country) : country);
		if (n === 1)
			await correction(
				country,
				'asia-correction',
				'The missed country is named and the right one turns green'
			);
	}
	await result();
	await p.find('.misses svg path');
	await shot('asia-end', 'Asia level one complete, with the missed country on the end card');

	await p.go('/learn/flags-dunyo?mode=learn&kind=find&size=5');
	for (let n = 1; n <= 6; n++) {
		const { country, part } = await question(n);
		if (!part) throw new Error('Missing continent for ' + country);
		await p.find('::-p-text(Avval qit’asini toping)');
		if (n === 1) {
			await p.find('img[alt="Bayroqlar"]');
			await shot('world-flag-continent', 'Find the continent for the flag in the pill');
		}
		await confirm(part);
		await p.find('::-p-text(Endi davlatning o‘zini toping)');
		if (n === 1) {
			await shot('world-flag-country', 'The same flag now asks for its country');
			const other = await wrongCountry(country);
			await confirm(other);
			await p.find(`.caption img[src="/flags/${other.slice('country-'.length)}.svg"]`);
			await correction(
				country,
				'world-flag-correction',
				'The bubble shows the flag of the country tapped'
			);
		} else await confirm(country);
	}
	await result();

	await p.go('/learn/capitals-dunyo?mode=learn&kind=name&size=5');
	for (let n = 1; n <= 6; n++) {
		const { country } = await question(n);
		if (n === 1) {
			await p.find('::-p-text(Poytaxti qaysi?)');
			await p.find(`path.asked[data-slug="${country}"]`);
			await key(country);
			await shot('world-capital-keys', 'The gold country and its capital-name choices');
		}
		await p.tap(await key(country, n === 1));
		if (n === 1)
			await correction(country, 'world-capital-correction', 'A wrong capital and the correct key');
	}
	await result();

	await p.go('/learn/flags-yevropa?mode=learn&kind=name&size=10');
	for (let n = 1; n <= 3; n++) {
		const { country } = await question(n);
		if (n === 1) {
			await p.find('::-p-text(Bayrog‘i qaysi?)');
			await p.find('button[data-choice] img');
			await shot('europe-flag-keys', 'Choose a flag for the highlighted European country');
		}
		await p.tap(await key(country, n === 3));
		if (n === 3)
			await correction(
				country,
				'europe-flag-correction',
				'The third answer shows the missed and correct flags'
			);
	}

	await p.go('/learn/countries-afrika?mode=test&kind=find&size=5');
	for (let n = 1; n <= 5; n++) {
		const { country } = await question(n);
		if (n === 3) {
			await p.find('[data-question="3"] i');
			await shot('africa-clock', 'Two answers in, the clock runs under the third country');
		}
		await confirm(country);
	}
	await heading('5 / 5');
	await result();
	await p.find('.mini svg path');
	await shot('africa-result', 'Africa Sinov finished with its score and time');
	await p.page.browserContext().close();
	if (yandexHost) throw new Error('Learning tried to load ' + yandexHost);
}

// A race at a quiz with friends (P1111 3.6): O‘rganish's "Do‘stlar bilan" → the room's lobby with
// the quiz → three players race five flags → the podium → "Yana o‘ynash" → back to streets.
async function race(browser: Browser, view: View, dir: string) {
	const J = 'race';
	const host = new Player(view, 'host', dir);
	const f1 = new Player(view, 'friend1', dir);
	const f2 = new Player(view, 'friend2', dir);
	const all = [host, f1, f2];
	for (const p of all) {
		await p.open(browser, { sg_coach_done: '1' });
		// a race needs no Yandex
		await p.page.setRequestInterception(true);
		p.page.on('request', (r) => {
			if (/(^|\.)(yandex|yastatic|yandexcloud)\./i.test(new URL(r.url()).hostname))
				return r.abort();
			return r.continue();
		});
	}
	const api = (p: Player, path: string) =>
		p.page.evaluate(async (path: string) => {
			const r = await fetch(`${location.protocol}//${location.hostname}:8131${path}`, {
				credentials: 'include'
			});
			return r.json();
		}, path);
	type RaceState = {
		you: string;
		race?: {
			id: string;
			questions: string[];
			runs: {
				player: string;
				rights: number;
				done: boolean;
				previous?: { rights: number; ms: number };
			}[];
		};
	};
	const state = (p: Player, code: string) => api(p, `/v1/rooms/${code}`) as Promise<RaceState>;

	// 1. the host: O‘rganish → Asia → Bayroqlar → "Do‘stlar bilan"
	host.begin();
	await host.go('/learn');
	await host.find('button[aria-label="Osiyo"] svg path');
	await host.tap(await host.find('button[aria-label="Osiyo"]'));
	await host.find('aria/Osiyo davlatlari[role="heading"]');
	await host.tap(await host.findText(/^Bayroqlar$/));
	await host.find('aria/Osiyo bayroqlari[role="heading"]');
	await sleep(600);
	const quizHref = await host.page.$eval('a.friends', (a) => a.getAttribute('href')!);
	const quizId = new URL(quizHref, args.url).searchParams.get('quiz')!;
	await host.shot(J, 'card', 'the quiz card with "Do‘stlar bilan" beside what you know');
	await host.tap(await host.find('a.friends'));
	await host.page.waitForFunction(() => location.pathname.startsWith('/room/'), { timeout: 20000 });
	await host.find('.quiz-card');
	await host.find('.quiz-map svg path');
	await sleep(1200);
	await host.shot(J, 'lobby', 'the room opened on the quiz: its map, its card, invite, Boshlash');
	const code = new URL(host.page.url()).pathname.split('/room/')[1];

	// 2. five questions, "Xaritada top"
	const levelText = () => host.page.$eval('.quiz-card .level span', (el) => el.textContent ?? '');
	for (let i = 0; i < 6 && !/^5\b/.test((await levelText()).trim()); i++) {
		const down = await host.find('.quiz-card .level button:first-child', 3000);
		if (!(await down.isVisible())) break;
		await host.tap(down);
		await sleep(700);
	}
	if (!/^5\b/.test((await levelText()).trim()))
		problems.push(`${view.name} race: the level stayed "${await levelText()}", want 5 ta savol`);
	const kindOn = await host.page.$$eval('.quiz-card .segmented button', (bs) =>
		bs.map((b) => `${b.textContent?.trim()}:${b.getAttribute('aria-pressed')}`)
	);
	if (!/^Xaritada top:true/.test(kindOn[0] ?? ''))
		problems.push(`${view.name} race: "Xaritada top" not pressed: ${kindOn.join(' | ')}`);
	await host.shot(J, 'lobby-five', 'the host set 5 questions, "Xaritada top"');

	// 3. the friends come by the code
	for (const f of [f1, f2]) {
		f.begin();
		await f.go('/room/' + code);
		await f.find('.quiz-facts');
	}
	await sleep(2500);
	if (await f1.has('.quiz-card .level button'))
		problems.push(`${view.name} race: a friend has ‹ › on the quiz card`);
	if (await f1.has('.quiz-streets'))
		problems.push(`${view.name} race: a friend has "Ko‘chalarga qaytish"`);
	const facts = await f1.page.$eval('.quiz-facts', (el) => (el as HTMLElement).innerText);
	if (!/5 ta savol/.test(facts))
		problems.push(`${view.name} race: a friend's card says "${facts}"`);
	await f1.shot(J, 'lobby-friend', 'a friend sees the quiz as one quiet line');
	await host.shot(J, 'lobby-three', 'the host with both friends in');

	// 4. Boshlash: the countdown on a friend's phone
	await host.tap(await host.findText(/^Boshlash$/i));
	await f2.find('.count .beat', 10000);
	await f2.shot(J, 'countdown', 'the 3, 2, 1 over the quiz map on a friend’s phone');
	const first = (await state(host, code)).race!.questions;
	if (first.length !== 5) problems.push(`${view.name} race: ${first.length} questions, want 5`);

	// 5. the race
	const places = (await api(host, `/v1/learn/${quizId}`)) as {
		items: { id: string; place?: string }[];
	};
	const shapeOf = (item: string) => {
		const it = places.items?.find((i) => i.id === item);
		return it?.place ?? it?.id ?? item;
	};
	// a tap selects the shape (a crowded one first zooms), Tasdiqlash answers
	const answerHere = async (p: Player, slug: string) => {
		for (let i = 0; i < 4; i++) {
			await tapTile(p, slug);
			await sleep(500);
			if (await p.has(`[data-slug="${slug}"].selected`)) {
				await p.tap(await p.findText(/^tasdiqlash$/i, 3000));
				return;
			}
		}
		throw new Error('could not select ' + slug);
	};
	async function run(
		p: Player,
		o: {
			wrongFirst?: boolean;
			slow?: boolean;
			after?: () => Promise<void>;
			shots?: (n: number) => Promise<void>;
		}
	) {
		await p.page.waitForSelector('[data-question="1"][data-item]', { timeout: 20000 });
		for (let n = 1; n <= 5; n++) {
			const pill = await p.find(`[data-question="${n}"][data-item]`, 20000);
			checkAddress(p, J, `/room/${code}?mode=race&quiz=${quizId}&kind=find#round-${n}`);
			const item = await pill.evaluate((el) => el.getAttribute('data-item')!);
			const right = shapeOf(item);
			if (o.shots) await o.shots(n);
			if (o.slow) await sleep(1500);
			let slug = right;
			if (o.wrongFirst && n === 1) {
				// a big country: a crowded small one would zoom on its first tap
				slug = await p.page.evaluate(
					(right: string) =>
						['country-cn', 'country-in', 'country-ru', 'country-sa', 'country-kz', 'country-ir']
							.filter((id) => id !== right)
							.find((id) => document.querySelector(`path[role="button"][data-slug="${id}"]`))!,
					right
				);
			}
			await answerHere(p, slug);
			if (o.wrongFirst && n === 1) {
				await p.page.waitForSelector(`path.correct[data-slug="${right}"]`, { timeout: 4000 });
				await p.shot(J, 'wrong-answer', 'a wrong answer: the right shape turns green');
			}
		}
		await o.after?.();
	}
	await Promise.all([
		run(host, {
			after: async () => {
				await host.find('.board', 15000);
				await host.shot(J, 'waiting', 'the host is done and waits for the others');
				const line = await host.page
					.$eval('.board h1', (h) => h.textContent?.trim())
					.catch(() => '');
				if (line !== '5 / 5 to‘g‘ri')
					problems.push(
						`${view.name} race: the host's result line is "${line}", want "5 / 5 to‘g‘ri"`
					);
			}
		}),
		run(f1, {
			wrongFirst: true,
			shots: async (n) => {
				if (n === 2) {
					await sleep(500);
					await f1.shot(J, 'mid-race', 'a question, the others’ faces under the pill');
					if (!(await f1.has('.racers li')))
						problems.push(`${view.name} race: no faces under the pill`);
				}
			}
		}),
		run(f2, { slow: true })
	]);

	// 6. the podium
	for (const p of all) await p.find('.podium', 40000);
	await sleep(3000);
	await host.shot(J, 'podium-host', 'the podium on the host’s phone');
	await f1.shot(J, 'podium-friend1', 'the podium on the last racer’s phone');
	await f2.shot(J, 'podium-friend2');
	for (const p of all) {
		const times = await p.page.$$eval('.podium .time, .rest .time', (els) =>
			els.map((e) => e.textContent?.trim() ?? '')
		);
		if (times.length !== 3 || times.some((x) => !/\d/.test(x)))
			problems.push(`${view.name} race: ${p.who}'s podium times: ${JSON.stringify(times)}`);
	}
	const ids = {
		host: (await state(host, code)).you,
		f1: (await state(f1, code)).you,
		f2: (await state(f2, code)).you
	};
	const end = await state(host, code);
	const order = end.race!.runs.map((r) => r.player);
	const want = [ids.host, ids.f2, ids.f1];
	const label = (id: string) => Object.entries(ids).find(([, v]) => v === id)?.[0] ?? id;
	if (order.join() !== want.join())
		problems.push(
			`${view.name} race: race.runs order ${order.map(label).join(', ')}, want host, f2, f1`
		);
	const rights = end.race!.runs.map((r) => r.rights);
	if (rights.join() !== '5,5,4')
		problems.push(
			`${view.name} race: rights ${rights.join(',')} (${order.map(label).join(', ')}), want 5,5,4`
		);

	// 6b. the review under the podium, on friend 1's phone (they missed the first question)
	const firstId = end.race!.id;
	const raceDoc = (await api(f1, `/v1/races/${firstId}`)) as {
		racers: { player: { id: string; name: string } }[];
	};
	const f1Name = raceDoc.racers.find((r) => r.player.id === ids.f1)?.player.name ?? '';
	await f1.page.waitForSelector('.review .q', { timeout: 20000 });
	await f1.page.$eval('.review', (el) => el.scrollIntoView());
	await sleep(800);
	const rowCount = await f1.page.$$eval('.review .q', (els) => els.length);
	if (rowCount !== 5) problems.push(`${view.name} race: the review has ${rowCount} rows, want 5`);
	const marksPerRow = await f1.page.$$eval('.review .q .marks', (els) =>
		els.map((e) => e.querySelectorAll('.avatar').length)
	);
	if (marksPerRow.some((n) => n !== 3))
		problems.push(`${view.name} race: racers per review row ${marksPerRow.join(',')}, want 3 each`);
	const firstMarks = await f1.page.$$eval('.review .q:first-child .marks .avatar', (els) =>
		els.map((e) => `${e.getAttribute('title')}:${e.querySelector('i')?.textContent}`)
	);
	if (!firstMarks.some((m) => m.endsWith(':✗')))
		problems.push(`${view.name} race: no ✗ on the first question: ${firstMarks.join(' | ')}`);
	await f1.shot(J, 'review-list', 'Savollar under the podium: a row per question, every racer ✓/✗');
	await f1.tap(await f1.find('.review .q:first-child .head'));
	await f1.page
		.waitForSelector('.review .q.open .map svg path', { timeout: 15000 })
		.catch(() => {});
	await sleep(1500);
	await f1.page.$eval('.review .q.open', (el) => el.scrollIntoView());
	await sleep(500);
	await f1.shot(
		J,
		'review-open',
		'the first question open: right shape green, friend 1’s pick red'
	);
	if (!(await f1.page.$('.review .q.open .map path.correct')))
		problems.push(`${view.name} race: the open question has no green shape`);
	if (!(await f1.page.$('.review .q.open .map path.wrong')))
		problems.push(`${view.name} race: the open question has no red shape`);
	const missLines = await f1.page.$$eval('.review .q.open .misses li', (els) =>
		els.map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
	);
	const mineLine = missLines.find((l) => f1Name && l.includes(f1Name));
	if (!missLines.length) problems.push(`${view.name} race: the open row has no line for friend 1`);
	else if (!mineLine)
		problems.push(
			`${view.name} race: the open row's lines lack "${f1Name}": ${missLines.join(' | ')}`
		);
	else if (!/→\s*\S/.test(mineLine) || !/⏱/.test(mineLine))
		problems.push(`${view.name} race: friend 1's line is "${mineLine}", want name → pick ⏱ time`);

	// 7. "Yana o‘ynash": a new race with the same five questions
	await host.tap(await host.find('.again:not([disabled])'));
	await host.find('.count .beat', 15000);
	await host.shot(J, 'again-countdown', 'the host’s "Yana o‘ynash": a new countdown');
	const second = (await state(host, code)).race!.questions;
	if ([...first].sort().join() !== [...second].sort().join())
		problems.push(`${view.name} race: the rematch questions ${second} differ from ${first}`);
	// the second race: everyone all right
	await Promise.all([run(host, {}), run(f1, {}), run(f2, { slow: true })]);
	for (const p of all) await p.find('.podium', 40000);
	await sleep(3000);
	const end2 = await state(host, code);
	const secondId = end2.race!.id;
	if (!secondId || secondId === firstId)
		problems.push(`${view.name} race: the rematch needs a new id, got ${secondId}`);
	await f1.page.evaluate(() => scrollTo(0, 0));
	await f1.shot(J, 'podium2-friend1', 'second race: friend 1 all right, "+1" on their face');
	const f1Run = end2.race!.runs.find((r) => r.player === ids.f1);
	if (f1Run?.rights !== 5)
		problems.push(`${view.name} race: friend 1 got ${f1Run?.rights} in the second race, want 5`);
	if (f1Run?.previous?.rights !== 4)
		problems.push(
			`${view.name} race: friend 1's previous is ${JSON.stringify(f1Run?.previous)}, want rights 4`
		);
	const hostRun = end2.race!.runs.find((r) => r.player === ids.host);
	if (hostRun?.previous?.rights !== 5)
		problems.push(
			`${view.name} race: the host's previous is ${JSON.stringify(hostRun?.previous)}, want rights 5`
		);
	// the gains on answers ("+1"); a faster time ("−2 s") is a gain of its own
	const deltas = await f1.page.$$eval('.podium .gain, .rest .gain', (els) =>
		els.map((e) => e.textContent?.trim() ?? '').filter((d) => /^[+−]\s*\d+$/.test(d))
	);
	if (!deltas.some((d) => /^\+\s*1$/.test(d)))
		problems.push(`${view.name} race: no "+1" on the podium: ${JSON.stringify(deltas)}`);
	if (deltas.length !== 1)
		problems.push(
			`${view.name} race: podium deltas ${JSON.stringify(deltas)}, want only friend 1's +1`
		);
	await host.shot(J, 'podium2-host', 'second race on the host’s phone: no "+" for them');

	// 8a. the race page of the first race, on friend 1's phone
	await f1.go('/race/' + firstId);
	await f1.find('.race-page .board .row', 20000);
	await f1.page.waitForSelector('.review .q', { timeout: 20000 });
	await sleep(1500);
	await f1.shot(J, 'race-page', 'the race page: head, standings, then Savollar');
	const head = await f1.page.$eval('.race-page h1', (h) => h.textContent?.trim() ?? '');
	if (!head) problems.push(`${view.name} race: the race page has no name`);
	const standings = await f1.page.$$eval('.race-page .board .row', (els) =>
		els.map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
	);
	if (standings.length !== 3 || standings.some((x) => !/✓/.test(x) || !/⏱/.test(x)))
		problems.push(`${view.name} race: race page standings ${JSON.stringify(standings)}`);
	if (!(await f1.findText(/^Ulashish$/i, 3000).catch(() => null)))
		problems.push(`${view.name} race: no "Ulashish" on the race page`);
	// the first race had no earlier one: no "+" there; the second race's page has friend 1's "+1"
	await f1.go('/race/' + secondId);
	await f1.find('.race-page .board .row', 20000);
	await sleep(1000);
	const gains = await f1.page.$$eval('.race-page .board .gain', (els) =>
		els.map((e) => e.textContent?.trim() ?? '')
	);
	if (!gains.some((g) => /^\+\s*1$/.test(g)))
		problems.push(`${view.name} race: the second race page has no "+1": ${JSON.stringify(gains)}`);
	await f1.shot(J, 'race-page-2', 'the second race’s page: friend 1 with "+1"');
	// a bad id
	await f1.go('/race/00000000-0000-4000-8000-000000000000');
	await sleep(1500);
	await f1.shot(J, 'race-gone', 'a race that is not there: a plain not-found');
	if (!(await f1.has('.empty-state a[href="/"], .empty-state a, .back')))
		problems.push(`${view.name} race: the not-found race page has no way back`);
	if (await f1.has('.race-page .board'))
		problems.push(`${view.name} race: a bad race id shows standings`);
	await f1.go('/race/not-a-uuid');
	await sleep(1500);
	await f1.shot(J, 'race-bad-uuid', '/race/not-a-uuid');
	if (!(await f1.has('.empty-state')))
		problems.push(`${view.name} race: /race/not-a-uuid shows no not-found`);

	// 8b. "Xatolarimni o‘rganish" on friend 1's first race page
	await f1.go('/race/' + firstId);
	await f1.page.waitForSelector('.review a.learn', { timeout: 20000 });
	await f1.shot(J, 'race-page-learn-link', 'the first race page with "Xatolarimni o‘rganish"');
	const learnHref = await f1.page.$eval('.review a.learn', (a) => a.getAttribute('href') ?? '');
	const lq = new URL(learnHref, args.url);
	if (lq.searchParams.get('items') !== first[0] || lq.searchParams.get('mode') !== 'learn')
		problems.push(`${view.name} race: the learn link is ${learnHref}, want only ${first[0]}`);
	await f1.tap(await f1.find('.review a.learn'));
	await f1.page.waitForFunction(() => location.pathname.startsWith('/learn/'), { timeout: 15000 });
	const asked = await f1.page
		.waitForSelector('[data-item]', { timeout: 20000 })
		.then((el) => el!.evaluate((e) => e.getAttribute('data-item')))
		.catch(() => null);
	await sleep(1500);
	await f1.shot(
		J,
		'learn-missed-first',
		'its first question: exactly the one place friend 1 missed'
	);
	if (asked !== first[0])
		problems.push(`${view.name} race: "Xatolarimni o‘rganish" asks ${asked}, want ${first[0]}`);

	// the host leaves; a fresh room on the same quiz
	await host.tap(await host.find('.more-btn, .menu'));
	await sleep(600);
	await host.tap(await host.findText(/^Xonadan chiqish$/i));
	await sleep(1500);
	const sure = await host.findText(/^(Ha|Chiqish|Xonadan chiqish)/i, 1500).catch(() => null);
	if (sure) await host.tap(sure);

	// 9. Profil: the row "Poygalarim · 2 ta poyga" (review 1208: no list on Profil) → /races
	await host.go('/me');
	const raceRow = await host.find('a.row[href="/races"]', 20000).catch(() => null);
	if (!raceRow) problems.push(`${view.name} race: Profil has no "Poygalarim" row`);
	else {
		await raceRow.evaluate((el) => el.scrollIntoView({ block: 'center' }));
		await sleep(800);
		const label = await raceRow.evaluate((el) =>
			(el as HTMLElement).innerText.replace(/\s+/g, ' ').trim()
		);
		if (!/Poygalarim/.test(label) || !/2 ta poyga/.test(label))
			problems.push(
				`${view.name} race: Profil's row reads "${label}", want Poygalarim · 2 ta poyga`
			);
		await host.shot(J, 'profile-races', 'Profil: the row "Poygalarim" with the count');
		if (await host.has('.races .race-row'))
			problems.push(`${view.name} race: Profil still lists the races itself`);
		await host.tap(raceRow);
		await host.page.waitForFunction(() => location.pathname === '/races', { timeout: 15000 });
		await host.find('.race-row', 20000);
		await sleep(1000);
		const rrows = await host.page.$$eval('.race-row', (els) =>
			els.map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
		);
		if (rrows.length !== 2)
			problems.push(`${view.name} race: Poygalarim lists ${rrows.length} races, want 2`);
		// everyone answers all right in the rematch: who is first is then down to the time
		if (rrows.some((x) => !/✓ 5\s*\/\s*5/.test(x) || !/\d-o‘rin/.test(x)))
			problems.push(
				`${view.name} race: Poygalarim rows ${JSON.stringify(rrows)}, want ✓ 5/5 and a place`
			);
		await host.shot(J, 'races-page', 'Poygalarim: the two races on their own page');
		await host.tap(await host.find('.race-row'));
		await host.page.waitForFunction(() => location.pathname.startsWith('/race/'), {
			timeout: 15000
		});
		await host.find('.race-page .board .row', 20000);
		await sleep(1000);
		await host.shot(J, 'profile-race-opened', 'a tap on a race row opens its page');
	}

	await host.go(quizHref);
	await host.page.waitForFunction(() => location.pathname.startsWith('/room/'), { timeout: 20000 });
	await host.find('.quiz-card');
	await sleep(1500);

	// 8. back to streets
	await host.shot(J, 'fresh-lobby', 'a fresh room on the quiz, before going back to streets');
	await host.tap(await host.find('.quiz-streets'));
	await host.find('.picker-map path[data-slug]', 15000);
	await sleep(1500);
	if (await host.has('.quiz-card, .quiz-streets'))
		problems.push(`${view.name} race: the quiz card stayed after "Ko‘chalarga qaytish"`);
	await host.shot(J, 'streets', 'back on the streets: the picker map and the rules line');
	for (const p of all) await p.page.close();
}

type MetroDrawing = import('../../src/lib/maps/metro.ts').MetroMap;
type QuizItems = { items: { id: string; place?: string; name: { uz: string } }[] };

/** A tap on a station's dot until `done` shows: a tap where dots crowd only zooms in first, so
 *  the dot is measured again after every glide; one a zoom left hidden is brought back with "−". A race's last answer may end it at once: then
 *  the podium (or the board) is done too. */
async function tapStation(p: Player, slug: string, done: string) {
	for (let attempt = 0; attempt < 6; attempt++) {
		await sleep(420);
		// a crowd zoom may leave a far dot off the screen or under the pill: "−" first, as a player
		const hidden = await p.page.$eval(`circle.hit[data-slug="${slug}"]`, (c) => {
			const r = c.getBoundingClientRect(),
				x = r.x + r.width / 2,
				y = r.y + r.height / 2;
			if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return true;
			return [
				...document.querySelectorAll('.head > :not(.racers), .racers > li, .cap, .controls > *')
			].some((e) => {
				const b = e.getBoundingClientRect();
				return x > b.left && x < b.right && y > b.top && y < b.bottom;
			});
		});
		if (hidden && (await p.has('button.zoom'))) {
			await p.tap(await p.find('button.zoom'));
			continue;
		}
		const dot = await p.find(`circle.hit[data-slug="${slug}"]`);
		const rect = await dot.boundingBox();
		if (!rect) throw new Error(`Station outside the map: ${slug}`);
		await p.tapAt(rect.x + rect.width / 2, rect.y + rect.height / 2);
		await sleep(200);
		if (await p.page.$(`${done}, .podium, .board`)) return;
	}
	throw new Error(`Could not tap ${slug} (want ${done})`);
}

/** The metro's dots under what covers the map (the pill and the faces under it, the keys, the
 *  counts): at rest the whole network must be clear of them; Tartib's question its stretch (the
 *  dots not quiet); a reveal every dot it marks or names, and on the screen. */
async function coveredDots(p: Player, framed: 'all' | 'stretch' | 'marked') {
	return p.page.evaluate((framed: string) => {
		const covers = [
			...document.querySelectorAll(
				'.head > :not(.racers), .racers > li, .cap.exit, .cap.score, .cap.count, .controls > *, button.zoom'
			)
		]
			.map((e) => e.getBoundingClientRect())
			.filter((r) => r.width && r.height);
		const named = new Set(
			[...document.querySelectorAll('[data-label]')].map((e) => e.getAttribute('data-label'))
		);
		const out: string[] = [];
		for (const c of document.querySelectorAll('.metro circle.hit[data-slug]')) {
			const slug = c.getAttribute('data-slug')!;
			const marked =
				framed === 'stretch'
					? !c.closest('.quiet')
					: named.has(slug) || !!c.closest('.lit, .found, .wrong, .correct, .picked');
			if (framed !== 'all' && !marked) continue;
			const r = c.getBoundingClientRect(),
				x = r.x + r.width / 2,
				y = r.y + r.height / 2;
			if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) {
				if (marked) out.push(`${slug} (off the screen)`);
				continue;
			}
			if (
				covers.some((b) => x + 5 > b.left && x - 5 < b.right && y + 5 > b.top && y - 5 < b.bottom)
			)
				out.push(slug);
		}
		return out;
	}, framed);
}

/** Whether a station's name sits against its own dot (its halo, if lit) and no other dot is
 *  nearer the name than its own: the problem, if not. */
async function nameAtDot(p: Player, slug: string) {
	return p.page.evaluate((slug: string) => {
		const label = document.querySelector(`[data-label="${slug}"]`)?.getBoundingClientRect();
		const dot = document.querySelector(`.metro circle.hit[data-slug="${slug}"]`);
		if (!label || !dot) return `${slug} not named`;
		const gapTo = (c: Element) => {
			const r = c.getBoundingClientRect(),
				x = r.x + r.width / 2,
				y = r.y + r.height / 2;
			const dx = Math.max(label.left - x, 0, x - label.right),
				dy = Math.max(label.top - y, 0, y - label.bottom);
			// from the dot's edge: a lit one's halo is 8 px, a dot 3.3
			return Math.hypot(dx, dy) - (c.closest('.lit') ? 8 : 3.3);
		};
		const own = gapTo(dot);
		if (own > 8) return `${slug}'s name ${Math.round(own)} px from its dot`;
		const nearer = [...document.querySelectorAll('.metro circle.hit[data-slug]')].filter(
			(c) => c !== dot && gapTo(c) <= own
		);
		return nearer.length
			? `${slug}'s name as near ${nearer.map((c) => c.getAttribute('data-slug')).join(', ')}`
			: '';
	}, slug);
}

/** A station's line, its place on it and its neighbours there, from the metro's drawing. */
function metroStop(drawing: MetroDrawing, slug: string) {
	const line = drawing.lines.find((l) => l.stations.some((s) => s.slug === slug))!;
	const i = line.stations.findIndex((s) => s.slug === slug);
	return {
		line,
		station: line.stations[i],
		neighbours: line.stations.filter((_, j) => Math.abs(j - i) === 1)
	};
}

/** A station far from the asked one and its neighbours: a line's end, never crowded. */
function farStation(drawing: MetroDrawing, avoid: string[]) {
	return ['metro-turkiston', 'metro-beruniy', 'metro-qipchoq', 'metro-buyuk-ipak-yoli'].find(
		(s) => !avoid.includes(s) && drawing.lines.some((l) => l.stations.some((x) => x.slug === s))
	)!;
}

async function metro(browser: Browser, view: View, dir: string) {
	const p = new Player(view, 'metro', dir);
	await p.open(browser);
	// O‘rganish's maps are the game's own: no Yandex
	await p.page.setRequestInterception(true);
	p.page.on('request', (r) => {
		if (/(^|\.)(yandex|yastatic|yandexcloud)\./i.test(new URL(r.url()).hostname)) return r.abort();
		return r.continue();
	});
	// an answer's picture once the map rests (its camera the same twice running), its names still on
	async function shot(name: string) {
		if (/answer|reveal/.test(name)) {
			let last = '';
			for (let k = 0; k < 20; k++) {
				const now = await p.page
					// the camera's group (the wide map wraps the drawing in a plain translate first)
					.$eval('svg g[transform*="scale"]', (e) => e.getAttribute('transform'))
					.catch(() => '');
				if (now && now === last) break;
				last = now ?? '';
				await sleep(150);
			}
			if (!(await p.has('[data-label]')))
				problems.push(`${view.name} metro: ${name}: no station named once the map rests`);
		}
		await p.shot('metro', name);
	}
	const button = async (label: RegExp) => p.tap(await p.findText(label));
	const card = (step: string, mode = 'learn', size = 5) =>
		`a[href*="/learn/metro-${step}-toshkent?mode=${mode}"][href$="size=${size}"]`;
	// A tap on crowded dots zooms first. Measure the physical target again after every glide.
	async function pickStation(slug: string) {
		for (let attempt = 0; attempt < 6; attempt++) {
			await sleep(420);
			const dot = await p.find(`circle[data-slug="${slug}"]`);
			const rect = await dot.boundingBox();
			if (!rect) throw new Error(`Station outside the map: ${slug}`);
			await p.tapAt(rect.x + rect.width / 2, rect.y + rect.height / 2);
			if (await p.page.$(`circle[data-active][data-slug="${slug}"]`)) return;
		}
		throw new Error(`Could not select ${slug}`);
	}
	// every frame keeps its dots out from under the pill and the keys
	async function clear(framed: 'all' | 'stretch' | 'marked', where: string) {
		const under = await coveredDots(p, framed);
		if (under.length)
			problems.push(`${view.name} metro: ${where}: ${under.join(', ')} under the pill or the keys`);
	}
	try {
		p.begin();
		await p.go('/learn');
		await p.find('a[href*="uz-regions?"]');
		await shot('country');
		await tapTile(p, 'toshkent-viloyati');
		await p.find('a[href*="uz-toshkent-viloyati?"]');
		await shot('region');
		await tapTile(p, 'toshkent');
		await p.find('a[href*="uz-toshkent?"]');
		await shot('city');
		const response = p.page.waitForResponse(
			(r) => new URL(r.url()).pathname === '/v1/places/toshkent/metro' && r.ok()
		);
		await button(/^Metro$/);
		const drawing: import('../../src/lib/maps/metro.ts').MetroMap = await (await response).json();
		await p.find(card('lines'));
		await sleep(550);
		const stops = drawing.lines.flatMap((line) => line.stations);
		const stationSlugs = stops.map((s) => s.slug);
		const labels = await p.page.$$eval('.names text', (nodes) =>
			nodes.map((n) => n.getAttribute('data-label'))
		);
		if (!labels.length || labels.some((slug) => !slug || !stationSlugs.includes(slug)))
			throw new Error('Expected station names on the metro card');
		await shot('metro-card');
		await pickStation('metro-paxtakor');
		// a tapped station frames itself: the camera moved by itself, so the card stays where it
		// was (the wide map folds it only for the player's own pinch or drag)
		if (await p.page.evaluate(() => document.documentElement.classList.contains('map-folded')))
			throw new Error('a tap on a station folded the card');
		const paxtakorLine = drawing.lines.find((l) =>
			l.stations.some((s) => s.slug === 'metro-paxtakor')
		)!;
		const at = paxtakorLine.stations.findIndex((s) => s.slug === 'metro-paxtakor');
		await p.page.waitForFunction(
			(name: string) => document.querySelector('.caption')?.textContent?.includes(name),
			{},
			paxtakorLine.name.uz
		);
		for (const s of paxtakorLine.stations.slice(at - 1, at + 2))
			await p.find(`[data-label="${s.slug}"]`);
		await p.page.waitForFunction(() =>
			document.querySelector('.caption')?.textContent?.includes('↔ Alisher Navoiy')
		);
		await shot('paxtakor');
		await p.tap(await p.find('button.zoom'));
		await p.page.waitForFunction(
			() => !document.querySelector('.zoom, .caption, circle[data-active]')
		);
		const label = await p.find('text[data-label]');
		const labelSlug = await label.evaluate((el) => el.getAttribute('data-label'));
		await p.tap(label);
		await p.find(`circle[data-active][data-slug="${labelSlug}"]`);
		await p.find('.caption');
		async function play(step: string, mode: string) {
			const response = p.page.waitForResponse(
				(r) => new URL(r.url()).pathname === `/v1/learn/metro-${step}-toshkent` && r.ok()
			);
			await p.tap(await p.find(card(step, mode)));
			const quiz: { items: { id: string; place?: string }[] } = await (await response).json();
			const practiceMiss = step === 'stations' && mode === 'learn';
			for (let i = 1; i <= (practiceMiss ? 6 : 5); i++) {
				const pill = await p.find(`[data-question="${i}"]`);
				const id = await pill.evaluate((el) => el.getAttribute('data-item'));
				const item = quiz.items.find((item) => item.id === id)!;
				const slug = item.place ?? item.id;
				const line = drawing.lines.find((l) => l.stations.some((s) => s.slug === slug))!;
				await sleep(450);
				await shot(`${step}-${mode}-${i}-ask`);
				await clear('all', `${step}-${mode}-${i}-ask`);
				const wrongTap = practiceMiss && i === 1;
				const missed = wrongTap
					? stops.find(
							(s) => s.slug === (slug === 'metro-turkiston' ? 'metro-paxtakor' : 'metro-turkiston')
						)
					: undefined;
				if (step === 'stations') {
					await pickStation(missed?.slug ?? slug);
					await shot(`${step}-${mode}-${i}-selected`);
					await button(/^Tasdiqlash$/i);
				} else await p.tap(await p.find(`[data-choice="${step === 'lines' ? line.slug : slug}"]`));
				const index = line.stations.findIndex((s) => s.slug === slug);
				if (missed) {
					await p.find(`.metro .wrong [data-slug="${missed.slug}"]`);
					await p.find(`.metro .correct [data-slug="${slug}"]`);
					await p.page.waitForFunction(
						(name: string) => document.querySelector('.caption')?.textContent === 'Bu — ' + name,
						{},
						missed.name.uz
					);
					await sleep(600);
					const pillBox = await pill.boundingBox();
					const keysBox = await (await p.find('.controls')).boundingBox();
					for (const target of [slug, missed.slug]) {
						const dot = await (await p.find(`circle[data-slug="${target}"]`)).boundingBox();
						if (
							!dot ||
							!pillBox ||
							!keysBox ||
							dot.x < 0 ||
							dot.x + dot.width > view.width ||
							dot.y < pillBox.y + pillBox.height ||
							dot.y + dot.height > keysBox.y
						)
							throw new Error(`Station outside the correction view: ${target}`);
					}
					await shot('stations-wrong-reveal');
					await clear('marked', 'stations-wrong-reveal');
				} else {
					for (const named of line.stations.slice(Math.max(0, index - 1), index + 2)) {
						await p.find(`[data-label="${named.slug}"]`);
					}
				}
				await p.page.waitForFunction(
					(text: string) => document.querySelector('.pill b')?.textContent === text,
					{},
					`${line.stations[index].name.uz} · ${line.name.uz}`
				);
				await shot(`${step}-${mode}-${i}-answer`);
				await clear('marked', `${step}-${mode}-${i}-answer`);
				await button(/^Davom etish$/i);
			}
			await p.find('[data-result] .mini svg .metro');
			if (Boolean(await p.page.$('[data-result] .misses')) !== practiceMiss)
				throw new Error(`${step}: unexpected misses on result`);
			await p.page.waitForFunction(
				// five stations gold (a known meeting's capsule is gold too)
				() => document.querySelectorAll('[data-result] .mini .metro g.gold').length === 5
			);
			await shot(`${step}-${mode}-result`);
			await p.tap(await p.find('[data-result] a[href^="/learn?"]'));
			await p.find(card(step));
		}
		// open a step's first level in O‘rganish; its items as the server sends them
		async function open(step: string): Promise<QuizItems> {
			const response = p.page.waitForResponse(
				(r) => new URL(r.url()).pathname === `/v1/learn/metro-${step}-toshkent` && r.ok()
			);
			await p.tap(await p.find(card(step)));
			return await (await response).json();
		}
		async function asked(i: number, quiz: QuizItems) {
			const pill = await p.find(`[data-question="${i}"]`);
			const id = await pill.evaluate((el) => el.getAttribute('data-item')!);
			await sleep(450);
			return quiz.items.find((item) => item.id === id)!;
		}
		const pillIs = (text: string) =>
			p.page.waitForFunction(
				(want: string) => document.querySelector('.pill b')?.textContent === want,
				{},
				text
			);
		// what is known is gold on the result's small map and on the card's map: each known item's
		// stations (a stretch's all, a meeting's two), and a known meeting's capsule
		async function result(step: string, misses: boolean, gold = 0, capsules = 0) {
			await p.find('[data-result] .mini svg .metro');
			if (Boolean(await p.page.$('[data-result] .misses')) !== misses)
				throw new Error(`${step}: unexpected misses on result`);
			const count = (where: string) =>
				p.page.evaluate(
					(where: string) => [
						document.querySelectorAll(`${where} .metro g.gold`).length,
						document.querySelectorAll(`${where} .metro line.gold`).length
					],
					where
				);
			const known = async (where: string, name: string) => {
				const [dots, bars] = await count(where);
				if ((gold && dots !== gold) || bars !== capsules)
					problems.push(
						`${view.name} metro: ${step} ${name}: ${dots} gold stations, ${bars} gold meetings; want ${gold}, ${capsules}`
					);
			};
			if (gold) await known('[data-result] .mini', 'result');
			await shot(`${step}-learn-result`);
			await p.tap(await p.find('[data-result] a[href^="/learn?"]'));
			await p.find(card(step));
			if (gold) {
				await sleep(600);
				// the card's map: in its box, or (the wide map) on the stage under the page
				await known(':is(.atlas, [data-map-stage])', 'card');
				await shot(`${step}-card-known`);
			}
		}
		// Kesishmalar: two lines, tap where they meet; or a meeting station, tap its pair
		async function meetings() {
			const quiz = await open('meetings');
			const met: string[] = []; // a level of five asks five meetings
			for (let i = 1; i <= 5; i++) {
				const item = await asked(i, quiz);
				let pair: string[];
				let answer: string;
				const meet = /^metromeet-([a-z]+)-([a-z]+)$/.exec(item.id);
				if (meet) {
					pair = drawing.meetings.find(
						([a, b]) =>
							metroStop(drawing, a).line.slug === meet[1] &&
							metroStop(drawing, b).line.slug === meet[2]
					)!;
					answer = pair[i % 2];
				} else {
					const a = item.place!;
					pair = drawing.meetings.find((m) => m.includes(a))!;
					if (pair[0] !== a) pair = [pair[1], pair[0]];
					answer = pair[1];
				}
				const meeting = [...pair].sort().join('+');
				if (met.includes(meeting))
					problems.push(`${view.name} metro: Kesishmalar asks ${meeting} again (question ${i})`);
				met.push(meeting);
				await shot(`meetings-learn-${i}-ask`);
				await clear('all', `meetings-learn-${i}-ask`);
				await pickStation(answer);
				if (i === 1) await shot('meetings-learn-1-selected');
				await button(/^Tasdiqlash$/i);
				const [a, b] = pair.map((s) => metroStop(drawing, s).station.name.uz);
				await pillIs(`${a} ↔ ${b}`);
				for (const s of pair) await p.find(`[data-label="${s}"]`);
				await p.find('.metro line.lit');
				await shot(`meetings-learn-${i}-answer`);
				await clear('marked', `meetings-learn-${i}-answer`);
				await button(/^Davom etish$/i);
			}
			await result('meetings', false, 10, 5);
		}
		// Qo‘shnilar: each tap on a neighbour fills it green; the first question taps a wrong one
		async function sides() {
			const quiz = await open('neighbours');
			for (let i = 1; i <= 6; i++) {
				const item = await asked(i, quiz);
				const stop = metroStop(drawing, item.place!);
				const near = stop.neighbours.map((s) => s.slug);
				await p.find(`[data-label="${stop.station.slug}"]`);
				await shot(`neighbours-learn-${i}-ask`);
				// framed as its answer: the station and two each side, clear of the pill and the keys
				await clear('marked', `neighbours-learn-${i}-ask`);
				const astray = await nameAtDot(p, stop.station.slug);
				if (astray) problems.push(`${view.name} metro: Qo‘shnilar ${i} asks: ${astray}`);
				// how many are found: a slot a neighbour under the question, none filled yet
				const slots = await p.page.$$eval('.pill .slots .slot', (els) =>
					els.map((e) => e.classList.contains('on'))
				);
				if (slots.length !== near.length || slots.some(Boolean))
					problems.push(
						`${view.name} metro: Qo‘shnilar ${i} shows ${JSON.stringify(slots)} slots, want ${near.length} empty`
					);
				const found = (s: string) => `.metro .found circle.hit[data-slug="${s}"]`;
				if (i === 1) {
					if (near.length > 1) {
						await tapStation(p, near[0], found(near[0]));
						await p.find(`.slots[data-found="1"] .slot.on`);
						await p.find(`[data-label="${near[0]}"]`);
						await shot('neighbours-learn-1-found');
					}
					const wrong = farStation(drawing, [stop.station.slug, ...near]);
					await tapStation(p, wrong, `.metro .wrong circle.hit[data-slug="${wrong}"]`);
					for (const s of near.slice(near.length > 1 ? 1 : 0))
						await p.find(`.metro .correct circle.hit[data-slug="${s}"]`);
					const name = metroStop(drawing, wrong).station.name.uz;
					await p.page.waitForFunction(
						(want: string) => document.querySelector('.caption')?.textContent === want,
						{},
						'Bu — ' + name
					);
					await sleep(600);
					await shot('neighbours-wrong-reveal');
					await clear('marked', 'neighbours-wrong-reveal');
				} else
					for (const [k, s] of near.entries()) {
						await tapStation(p, s, found(s));
						if (i === 2 && !k) await shot('neighbours-learn-2-found');
					}
				await pillIs(`${stop.station.name.uz} · ${stop.line.name.uz}`);
				for (const s of [stop.station.slug, ...near]) await p.find(`[data-label="${s}"]`);
				await shot(`neighbours-learn-${i}-answer`);
				await clear('marked', `neighbours-learn-${i}-answer`);
				await button(/^Davom etish$/i);
			}
			await result('neighbours', true);
		}
		// Tartib: the first dot is given and named; the names in order from it. The first question
		// taps one out of order: it shakes, the question goes on and fills, and counts as missed.
		async function order() {
			const quiz = await open('order');
			for (let i = 1; i <= 6; i++) {
				const item = await asked(i, quiz);
				const [, slug, from, to] = /^metroorder-([a-z]+)(?:-(\d+)-(\d+))?$/.exec(item.id)!;
				const line = drawing.lines.find((l) => l.slug === slug)!;
				const stretch = line.stations
					.slice(from ? Number(from) - 1 : 0, to ? Number(to) : undefined)
					.map((s) => s.slug);
				const chips = await p.page.$$eval('.order button[data-choice]', (bs) => bs.length);
				if (chips !== stretch.length - 1)
					throw new Error(`order: ${chips} names under the map, want ${stretch.length - 1}`);
				await p.find(`[data-label="${stretch[0]}"]`); // the start, given and named
				const box = await (await p.find('.order')).boundingBox();
				if (!box || box.y < 0 || box.y + box.height > view.height)
					throw new Error('order: the names do not fit on the screen');
				await shot(`order-learn-${i}-ask`);
				await clear('stretch', `order-learn-${i}-ask`);
				const chip = (s: string) => p.find(`.order button[data-choice="${s}"]`);
				if (i === 1) {
					await p.tap(await chip(stretch.at(-1)!));
					await p.find('.order button.no');
					await shot('order-wrong-shake');
					await p.page.waitForFunction(() => !document.querySelector('.order button.no'));
				}
				for (const [k, s] of stretch.slice(1).entries()) {
					await p.tap(await chip(s));
					// the line filled after a wrong name: that name's dot stays red
					const last = k === stretch.length - 2;
					await p.find(
						`.metro .${i === 1 && last ? 'wrong' : 'found'} circle.hit[data-slug="${s}"]`
					);
					if (!last) await p.find(`[data-label="${s}"]`); // named as it fills
					if (i === 2 && k === 1) await shot('order-learn-2-two');
				}
				await pillIs(item.name.uz);
				// a question with a wrong name is a miss: the ✗, as the result lists it
				const verdict = await p.page.$eval('.pill .verdict-mark', (e) =>
					e.classList.contains('miss') ? '✗' : '✓'
				);
				if (verdict !== (i === 1 ? '✗' : '✓'))
					problems.push(`${view.name} metro: Tartib ${i}'s answer shows ${verdict}`);
				for (const s of stretch) await p.find(`[data-label="${s}"]`);
				await sleep(400);
				await shot(i === 1 ? 'order-wrong-reveal' : `order-learn-${i}-answer`);
				await clear('marked', i === 1 ? 'order-wrong-reveal' : `order-learn-${i}-answer`);
				await button(/^Davom etish$/i);
			}
			// the five stretches the level asks, each known: their stations gold
			const known = new Set(
				quiz.items.slice(0, 5).flatMap((it) => {
					const [, slug, from, to] = /^metroorder-([a-z]+)-(\d+)-(\d+)$/.exec(it.id)!;
					return drawing.lines
						.find((l) => l.slug === slug)!
						.stations.slice(Number(from) - 1, Number(to))
						.map((st) => st.slug);
				})
			);
			// and a meeting whose two stations are both known, its capsule
			const capsules = drawing.meetings.filter(([a, b]) => known.has(a) && known.has(b)).length;
			await result('order', true, known.size, capsules);
			// a whole line's answer names every one of its stations, each at its own dot
			const whole = drawing.lines
				.find((l) => l.slug === 'chilonzor')!
				.stations.map((st) => st.slug);
			await p.go('/learn/metro-order-toshkent?mode=learn&items=metroorder-chilonzor');
			await p.find('[data-question="1"][data-item="metroorder-chilonzor"]');
			for (const st of whole.slice(1)) {
				await p.tap(await p.find(`.order button[data-choice="${st}"]`));
				await p.find(`.metro .found circle.hit[data-slug="${st}"]`);
			}
			await pillIs(drawing.lines.find((l) => l.slug === 'chilonzor')!.name.uz);
			await sleep(400);
			const unnamed = [];
			for (const st of whole) if (!(await p.has(`[data-label="${st}"]`))) unnamed.push(st);
			if (unnamed.length)
				problems.push(
					`${view.name} metro: Tartib's whole Chilonzor line leaves ${unnamed.join(', ')} unnamed`
				);
			await shot('order-whole-line-answer');
			await clear('marked', 'order-whole-line-answer');
			await p.go('/learn?at=toshkent&quiz=metro-order-toshkent&size=5');
			await p.find(card('order'));
		}
		await p.find('a.friends[href*="quiz=metro-lines-toshkent"][href*="kind=name"]');
		await play('lines', 'learn');
		await play('lines', 'test');
		for (const size of [10, 20, 50]) {
			await p.tap(await p.find('.level button:last-child'));
			await p.find(card('lines', 'learn', size));
		}
		for (const to of ['stations', 'meetings', 'neighbours', 'order', 'names']) {
			await p.tap(await p.find('.step-title button:last-child'));
			await p.find(card(to));
			await p.find(`a.friends[href*="quiz=metro-${to}-toshkent"]`);
			await shot(`${to}-card`);
			if (to === 'meetings') await meetings();
			else if (to === 'neighbours') await sides();
			else if (to === 'order') await order();
			else await play(to, 'learn');
		}
		await p.go('/learn?at=toshkent&quiz=metro-names-toshkent&size=10');
		await p.find(card('names', 'learn', 10));
		await shot('shared-level');
	} finally {
		await p.page.browserContext().close();
	}
}

// Two friends race at Qo‘shnilar: the host opens its "Do‘stlar bilan", the friend comes by the
// room's link, both answer five; the host all right, the friend misses the second. The podium,
// then that question's review: the right neighbours green, the friend's wrong tap red.
async function metroRace(browser: Browser, view: View, dir: string) {
	const J = 'metro-race';
	const host = new Player(view, 'host', dir);
	const friend = new Player(view, 'friend', dir);
	const both = [host, friend];
	for (const p of both) {
		await p.open(browser, { sg_coach_done: '1' });
		// a race needs no Yandex
		await p.page.setRequestInterception(true);
		p.page.on('request', (r) => {
			if (/(^|\.)(yandex|yastatic|yandexcloud)\./i.test(new URL(r.url()).hostname))
				return r.abort();
			return r.continue();
		});
	}
	const api = (p: Player, path: string) =>
		p.page.evaluate(async (path: string) => {
			const r = await fetch(`${location.protocol}//${location.hostname}:8131${path}`, {
				credentials: 'include'
			});
			return r.json();
		}, path);
	type Run = { player: string; rights: number; done: boolean };
	type State = { you: string; race?: { id: string; questions: string[]; runs: Run[] } };
	const state = (p: Player, code: string) => api(p, `/v1/rooms/${code}`) as Promise<State>;
	try {
		// 1. the host: the metro card's Qo‘shnilar → "Do‘stlar bilan"
		host.begin();
		const response = host.page.waitForResponse(
			(r) => new URL(r.url()).pathname === '/v1/places/toshkent/metro' && r.ok()
		);
		await host.go('/learn?at=toshkent&quiz=metro-neighbours-toshkent&size=5');
		const drawing: MetroDrawing = await (await response).json();
		await host.find('a[href*="/learn/metro-neighbours-toshkent?mode=learn"]');
		await sleep(600);
		await host.shot(J, 'card', 'Qo‘shnilar on the metro card, "Do‘stlar bilan" beside it');
		await host.tap(await host.find('a.friends[href*="quiz=metro-neighbours-toshkent"]'));
		await host.page.waitForFunction(() => location.pathname.startsWith('/room/'), {
			timeout: 20000
		});
		await host.find('.quiz-card');
		await host.find('.quiz-map svg .metro path');
		if (await host.has('.quiz-card .segmented'))
			problems.push(`${view.name} ${J}: the metro's card offers find or name`);
		await sleep(1200);
		await host.shot(J, 'lobby', 'the room on Qo‘shnilar: the metro map, 5 ta savol');
		const code = new URL(host.page.url()).pathname.split('/room/')[1];

		// 2. the friend by the room's link
		friend.begin();
		await friend.go('/room/' + code);
		await friend.find('.quiz-facts');
		await sleep(1500);
		const facts = await friend.page.$eval('.quiz-facts', (el) => (el as HTMLElement).innerText);
		if (!/Qo‘shnilar/.test(facts) || !/5 ta savol/.test(facts))
			problems.push(`${view.name} ${J}: the friend's line says "${facts}"`);
		await friend.shot(J, 'lobby-friend', 'the friend sees the race as one quiet line');

		// 3. Boshlash, and the race
		await host.tap(await host.findText(/^Boshlash$/i));
		await friend.find('.count .beat', 10000);
		await friend.shot(J, 'countdown', 'the 3, 2, 1 over the metro');
		async function run(p: Player, missAt = 0) {
			await p.page.waitForSelector('[data-question="1"][data-item]', { timeout: 20000 });
			for (let n = 1; n <= 5; n++) {
				const pill = await p.find(`[data-question="${n}"][data-item]`, 20000);
				checkAddress(
					p,
					J,
					`/room/${code}?mode=race&quiz=metro-neighbours-toshkent&kind=find#round-${n}`
				);
				const id = await pill.evaluate((el) => el.getAttribute('data-item')!);
				const stop = metroStop(drawing, 'metro-' + id.slice('metroside-'.length));
				const near = stop.neighbours.map((s) => s.slug);
				if (n === 1 && p === host) {
					await sleep(500);
					// framed as its answer: the asked station clear of the pill, the faces and the keys
					const under = await coveredDots(p, 'marked');
					if (under.length)
						problems.push(
							`${view.name} ${J}: ${under.join(', ')} under the pill, the faces or the keys`
						);
				}
				if (n === missAt) {
					const wrong = farStation(drawing, [stop.station.slug, ...near]);
					await tapStation(p, wrong, `.metro .wrong circle.hit[data-slug="${wrong}"]`);
				} else
					for (const s of near)
						await tapStation(p, s, `.metro .found circle.hit[data-slug="${s}"]`);
				if ((p === host && n === 1) || n === missAt) {
					// the reveal names the station and its neighbours at once, and long enough to read
					const t0 = Date.now();
					for (const s of [stop.station.slug, ...near])
						await p.find(`[data-label="${s}"]`, 1500).catch(() => {
							problems.push(`${view.name} ${J}: the race's reveal ${n} does not name ${s}`);
						});
					const late = Date.now() - t0;
					if (late > 800)
						problems.push(
							`${view.name} ${J}: the race's reveal ${n} named its stations after ${late} ms`
						);
					const under = await coveredDots(p, 'marked');
					if (under.length)
						problems.push(
							`${view.name} ${J}: reveal ${n}: ${under.join(', ')} under the pill or the keys`
						);
					if (n === missAt)
						await p.shot(
							J,
							'race-miss',
							'a wrong tap in the race: red and named, the neighbours blink, named'
						);
					else
						await p.shot(J, 'race-answer', 'a right answer: the station and its neighbours named');
					await sleep(Math.max(0, 1300 - (Date.now() - t0)));
					if (
						!(await p.has(`[data-question="${n}"] .verdict-mark`)) ||
						!(await p.has(`[data-label="${stop.station.slug}"]`))
					)
						problems.push(`${view.name} ${J}: the race's reveal ${n} went before 1.3 s`);
				}
			}
		}
		await Promise.all([run(host), run(friend, 2)]);

		// 4. the podium
		for (const p of both) await p.find('.podium', 40000);
		await sleep(3000);
		await host.shot(J, 'podium-host', 'the podium: the host first, 5 of 5');
		await friend.shot(J, 'podium-friend');
		const end = await state(host, code);
		const ids = { host: (await state(host, code)).you, friend: (await state(friend, code)).you };
		const rights = Object.fromEntries(end.race!.runs.map((r) => [r.player, r.rights]));
		if (rights[ids.host] !== 5 || rights[ids.friend] !== 4)
			problems.push(
				`${view.name} ${J}: rights host ${rights[ids.host]}, friend ${rights[ids.friend]}; want 5, 4`
			);

		// 5. the review on the friend's phone: the second question, with its map
		await friend.page.waitForSelector('.review .q', { timeout: 20000 });
		await friend.page.$eval('.review', (el) => el.scrollIntoView());
		await sleep(800);
		const marks = await friend.page.$$eval('.review .q .marks', (els) =>
			els.map((e) => [...e.querySelectorAll('i')].map((i) => i.textContent).join(''))
		);
		if (marks.length !== 5 || marks.filter((m) => m.includes('✗')).length !== 1)
			problems.push(`${view.name} ${J}: the review's marks ${JSON.stringify(marks)}`);
		await friend.shot(J, 'review-list', 'Savollar: every row its station’s face, one ✗');
		const second = end.race!.questions[1];
		const stop = metroStop(drawing, 'metro-' + second.slice('metroside-'.length));
		await friend.tap(await friend.find('.review .q:nth-child(2) .head'));
		await friend.find('.review .q.open .map svg .metro', 15000);
		for (const s of stop.neighbours)
			await friend.find(`.review .q.open .metro .found circle.hit[data-slug="${s.slug}"]`);
		await friend.find('.review .q.open .metro .wrong');
		const line = await friend.page.$eval('.review .q.open .misses li', (e) =>
			(e as HTMLElement).innerText.replace(/\s+/g, ' ').trim()
		);
		if (!/→\s*\S/.test(line)) problems.push(`${view.name} ${J}: the miss reads "${line}"`);
		await sleep(1200);
		await friend.page.$eval('.review .q.open', (el) => el.scrollIntoView());
		await sleep(400);
		await friend.shot(J, 'review-open', 'the missed question: its neighbours green, the tap red');
	} catch (e) {
		// where each phone was when it stopped
		for (const p of both) await p.shot(J, 'stopped').catch(() => {});
		throw e;
	} finally {
		for (const p of both) await p.page.browserContext().close();
	}
}

// P1209 2.1, the wide map's try. One guest sees each map at rest and zoomed in, first "Odatiy"
// (the map in its box), then "Keng" (zoomed in, to the screen's edges, under the page). At rest
// the two must look the same (a few pixels of text smoothing aside); zoomed in, Keng's land
// must leave the frame, its names never under a key, a key still the page's and the land outside
// the frame the map's; "−" brings back the rest. KADASTR: the district's mahallas.
async function wide(browser: Browser, view: View, dir: string) {
	const p = new Player(view, 'wide', dir);
	await p.open(browser);
	// Each screen in a new tab of the same guest: after a page's own pinch and a page change,
	// headless Chrome lets no more touches through to the next page. These maps are the game's own:
	// no Yandex.
	async function tab() {
		const old = p.page;
		const page = await old.browserContext().newPage();
		await page.setViewport(old.viewport()!);
		if (view.phone) await page.setUserAgent({ userAgent: PHONE_UA });
		await page.emulateMediaFeatures([
			{ name: 'prefers-color-scheme', value: view.dark ? 'dark' : 'light' }
		]);
		await page.setRequestInterception(true);
		page.on('request', (r) => {
			if (/(^|\.)(yandex|yastatic|yandexcloud)\./i.test(new URL(r.url()).hostname))
				return r.abort();
			return r.continue();
		});
		page.on('pageerror', (e) => problems.push(`${view.name} wide: page error: ${e}`));
		// The same quiz questions in both ways, and a demo street for the folded play key.
		await page.evaluateOnNewDocument(() => {
			localStorage.setItem('sg_test_providers', 'demo');
			let seed = 7;
			Math.random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
		});
		p.page = page;
		await old.close();
	}
	const fail = (why: string) => {
		throw new Error(why);
	};
	const note = (why: string) => problems.push(`${view.name} wide: ${why}`);
	const frame = () =>
		p.page.$eval('.map', (el) => {
			const r = el.getBoundingClientRect();
			return { x: r.left, y: r.top, w: r.width, h: r.height };
		});
	// pinched in on a phone (two fingers, 3×), the wheel on a laptop, round the frame's middle;
	// again if a glide or the page's own touch swallowed it
	async function zoomIn() {
		for (let attempt = 0; attempt < 3 && !(await p.has('button.zoom')); attempt++) {
			await sleep(500);
			const f = await frame();
			const x = f.x + f.w / 2,
				y = f.y + f.h / 2;
			if (view.phone) {
				const cdp = await p.page.createCDPSession();
				const at = (d: number) => [
					{ x: x - d, y, id: 10 },
					{ x: x + d, y, id: 11 }
				];
				await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(30) });
				for (let i = 1; i <= 15; i++) {
					await cdp.send('Input.dispatchTouchEvent', {
						type: 'touchMove',
						touchPoints: at(30 + i * 4)
					});
					await sleep(16);
				}
				await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
				await cdp.detach();
			} else {
				await p.page.mouse.move(x, y);
				for (let i = 0; i < 6; i++) {
					await p.page.mouse.wheel({ deltaY: -100 });
					await sleep(40);
				}
			}
			await sleep(1200); // the names fade in once the fingers stop
		}
	}
	const zoomed = () => p.has('button.zoom');
	const state = () =>
		p.page.evaluate(() => {
			const stage = document.querySelector('[data-map-stage]');
			// A folded panel contributes only its visible action row.
			const keys = [...document.querySelectorAll('button, a[href], .panel, nav, .ground-tile')]
				.filter((e) => !e.closest('[data-folding]'))
				.map((e) => e.getBoundingClientRect())
				.concat(
					[...document.querySelectorAll<HTMLElement>('[data-folding]')]
						.map((e) => e.dataset.foldTo)
						.filter((to): to is string => !!to)
						.map((to) => {
							const r = JSON.parse(to) as { x: number; y: number; w: number; h: number };
							return new DOMRect(r.x, r.y, r.w, r.h);
						})
				)
				.filter((r) => r.width && r.height);
			const names = [...document.querySelectorAll('svg.names text')].map((t) =>
				t.getBoundingClientRect()
			);
			return {
				spread: stage?.parentElement === document.body,
				folded: document.documentElement.classList.contains('map-folded'),
				names: names.length,
				// A name under a key, card or ground tile.
				covered: names.filter((n) =>
					keys.some(
						(k) => n.left < k.right && k.left < n.right && n.top < k.bottom && k.top < n.bottom
					)
				).length
			};
		});
	// two pictures of the same screen: the pixels apart by more than smoothing (out of 255 a channel)
	async function apart(a: string, b: string) {
		const read = (f: string) => readFile(join(dir, f), 'base64');
		return p.page.evaluate(
			async (one: string, two: string) => {
				const pixels = async (data: string) => {
					const img = new Image();
					img.src = 'data:image/png;base64,' + data;
					await img.decode();
					const c = document.createElement('canvas');
					c.width = img.width;
					c.height = img.height;
					const g = c.getContext('2d')!;
					g.drawImage(img, 0, 0);
					return g.getImageData(0, 0, c.width, c.height).data;
				};
				const [x, y] = await Promise.all([pixels(one), pixels(two)]);
				let n = 0;
				for (let i = 0; i < x.length; i += 4)
					if (
						Math.max(
							Math.abs(x[i] - y[i]),
							Math.abs(x[i + 1] - y[i + 1]),
							Math.abs(x[i + 2] - y[i + 2])
						) > 60
					)
						n++;
				return n / (x.length / 4);
			},
			await read(a),
			await read(b)
		);
	}
	const shots: Record<string, string> = {};
	async function shot(name: string) {
		await p.page.evaluate(() => document.fonts.ready);
		await p.shot('wide', name);
		shots[name] = steps.at(-1)!.file;
	}
	// Keng on a phone folds the panel under a zoomed-in map; never a quiz's, nor on a laptop
	const folds = (way: string, name: string) => way === 'wide' && view.phone && name !== 'quiz';
	// A physical tap at the action's current position. This also catches a hidden action
	// which the general tap helper could otherwise reach by pressing minus first.
	async function tapKept(selector: string) {
		const point = await p.page.$eval(selector, (el) => {
			const r = el.getBoundingClientRect();
			const x = r.x + r.width / 2,
				y = r.y + r.height / 2;
			return el.closest('[data-fold-keep]') && el.contains(document.elementFromPoint(x, y))
				? { x, y }
				: null;
		});
		if (!point) throw new Error(`the folded action is unreachable: ${selector}`);
		await p.tapAt(point.x, point.y);
	}
	async function zoomedShot(way: string, name: string) {
		const stays = folds(way, name) && ['metro', 'mahallas', 'dostlar'].includes(name);
		const rowY = () => p.page.$eval('[data-fold-keep]', (el) => el.getBoundingClientRect().y);
		const restY = stays ? await rowY() : 0;
		await zoomIn();
		if (!(await zoomed())) fail(`${way} ${name}: the map did not zoom in`);
		await sleep(300); // the panel's slide
		const s = await state();
		if (s.spread !== (way === 'wide'))
			fail(`${way} ${name}: the map is ${s.spread ? '' : 'not '}on the whole screen`);
		if (s.folded !== folds(way, name))
			fail(`${way} ${name}: zoomed in, the panel is ${s.folded ? '' : 'not '}folded`);
		if (s.covered) note(`${way} ${name}: ${s.covered} name(s) under a key or a panel`);
		if (stays && Math.abs((await rowY()) - restY) > 1)
			fail(`${name}: bottom action moved during the fold`);
		if (s.folded) {
			const actions: Record<string, string> = {
				mahallas: '.actions a',
				metro: '.actions a',
				oyin: 'button.play',
				dostlar: '.btn-play',
				profil: 'a[href="/games"]'
			};
			const reachable = await p.page.$$eval(
				actions[name],
				(els) =>
					els.length > 0 &&
					els.every((el) => {
						const r = el.getBoundingClientRect();
						return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
					})
			);
			if (!reachable) fail(`${name}: a kept action cannot be tapped`);
		}
		await shot(`${way}-${name}-zoomed`);
		return s;
	}

	const screens: [string, string, () => Promise<void>][] = [
		[
			'quiz',
			'/learn/mahallas-mirzo-ulugbek-tumani?mode=learn&kind=find&size=5',
			() => p.find('[data-question="1"]').then(() => sleep(600))
		],
		[
			'metro',
			'/learn?at=toshkent',
			async () => {
				await p.find('a[href*="uz-toshkent?"]');
				await p.tap(await p.findText(/^metro$/i));
				await p.find('a[href*="/learn/metro-"]');
				await sleep(900);
			}
		],
		['oyin', '/', () => p.find('svg path[data-slug]').then(() => sleep(900))],
		['dostlar', '/friends', () => p.find('svg path[data-slug]').then(() => sleep(900))],
		['profil', '/me', () => p.find('svg path[data-slug]').then(() => sleep(900))]
	];
	const names: Record<string, number> = {};
	for (const way of ['usual', 'wide']) {
		await tab();
		await p.go('/learn');
		await p.page.evaluate((w: string) => localStorage.setItem('sg_map_wide', w), way);
		// O‘rganish → Toshkent viloyati → Toshkent → Mirzo Ulug‘bek's mahallas (70: the most)
		await p.go('/learn');
		await p.find('a[href*="uz-regions?"]');
		await sleep(400);
		await tapTile(p, 'toshkent-viloyati');
		await p.find('a[href*="uz-toshkent-viloyati?"]');
		await tapTile(p, 'toshkent');
		// the city's card opens on the topic seen last (the metro, the second time): its districts
		await p.page.waitForFunction(() => location.search.includes('at=toshkent'));
		await p.tap(await p.findText(/^tumanlar$/i));
		await p.find('a[href*="uz-toshkent?"]');
		await tapTile(p, 'mirzo-ulugbek-tumani');
		await p.find('a[href*="mahallas-mirzo-ulugbek-tumani?"]');
		await sleep(1200);
		await shot(`${way}-mahallas-rest`);
		const s = await zoomedShot(way, 'mahallas');
		names[way] = s.names;
		// the land outside the frame, clear of the page's text and keys: the map's
		if (way === 'wide') {
			const f = await frame();
			const spot = await p.page.evaluate((b) => {
				const keys = [
					...document.querySelectorAll('button, a[href], p, h1, h2, .panel, nav, header *')
				]
					.map((e) => e.getBoundingClientRect())
					.filter((r) => r.width);
				for (let y = 20; y < innerHeight - 20; y += 8)
					for (let x = 20; x < innerWidth - 20; x += 8) {
						if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) continue;
						const el = document.elementFromPoint(x, y);
						const slug = el?.tagName === 'path' ? el.getAttribute('data-slug') : null;
						if (
							slug &&
							!keys.some(
								(r) => x > r.left - 20 && x < r.right + 20 && y > r.top - 20 && y < r.bottom + 20
							)
						)
							return { x, y, slug };
					}
				return null;
			}, f);
			if (spot) {
				await p.tapAt(spot.x, spot.y);
				await sleep(600);
				const picked = await p.page
					.$eval('path.selected', (e) => e.getAttribute('data-slug'))
					.catch(() => '');
				if (picked !== spot.slug)
					fail(`a tap on the land outside the frame picked "${picked}", not ${spot.slug}`);
				await shot('wide-mahallas-land-tap');
			} else if (!view.phone) fail('zoomed in on a laptop, no land outside the frame');
		}
		if (folds(way, 'mahallas')) {
			// KADASTR: the source follows the kept row to the lower right.
			const gap = await p.page.evaluate(
				() =>
					document.querySelector('.actions')!.getBoundingClientRect().top -
					document.querySelector('.credit')!.getBoundingClientRect().bottom
			);
			if (gap < 0 || gap > 36) fail(`folded credit is ${gap}px from the actions`);
			const path = await p.page.evaluate(() => location.pathname + location.search);
			await tapKept('.actions a.btn-primary');
			await p.find('[data-question="1"]');
			await tab();
			await p.go(path);
			await p.find('.actions');
			await zoomIn();
			await p.tap(await p.find('button.zoom'));
			await p.page.waitForFunction(() => !document.querySelector('[data-folding]'));
		}
		// a key on the card: the page's, never the map's
		await p.tap(await p.findText(/^mavzelar$/i));
		await p.page.waitForFunction(
			() =>
				/mavzelar/i.test(
					document.querySelector('.segmented [aria-pressed="true"]')?.textContent ?? ''
				),
			{ timeout: 5000 }
		);
		await p.tap(await p.findText(/^mahallalar$/i));
		await sleep(1200);
		await zoomIn();
		await sleep(300);
		if ((await state()).folded !== folds(way, 'mahallas'))
			fail(`${way}: zoomed in again, the card did not fold again`);
		// "−": back to rest, as before the pinch, the card up
		await p.tap(await p.find('button.zoom'));
		await sleep(4500); // the glide home, and a tapped place's caption gone
		if ((await state()).folded) fail(`${way}: back at rest, the card is still folded`);
		await shot(`${way}-mahallas-back`);
		const back = await apart(shots[`${way}-mahallas-rest`], shots[`${way}-mahallas-back`]);
		if (back > 0.001)
			note(`${way}: "−" leaves ${(back * 100).toFixed(2)}% of the pixels unlike the rest before`);
		for (const [name, path, ready] of screens) {
			await tab();
			await p.go(path);
			await ready();
			await shot(`${way}-${name}-rest`);
			await zoomedShot(way, name);
			if (folds(way, name) && name === 'profil') {
				await tapKept('a[href="/games"]');
				await p.page.waitForFunction(() => location.pathname === '/games');
			}
		}
	}
	// at rest Keng is Odatiy (a breathing key aside; headless Chrome on a laptop smooths text in
	// colour in its box, in grey on the whole screen: up to ~0.8% of the pixels)
	for (const name of ['mahallas', ...screens.map(([n]) => n)]) {
		const d = await apart(shots[`usual-${name}-rest`], shots[`wide-${name}-rest`]);
		if (d > (view.phone ? 0.002 : 0.01))
			note(`${name} at rest: Keng differs from Odatiy in ${(d * 100).toFixed(2)}% of the pixels`);
	}
	// Starting a game changes this guest's history. Take all comparison pictures first.
	if (view.phone) {
		await tab();
		await p.go('/');
		await p.find('button.play:not(:disabled)');
		await zoomIn();
		if (!(await state()).folded) fail('O‘yin did not fold before playing');
		await tapKept('button.play');
		await p.page.waitForFunction(() => location.pathname.startsWith('/game/'));
		await p.roundReady();
	}
	if (names.wide < names.usual)
		note(`zoomed in, Keng names ${names.wide} mahallas, Odatiy ${names.usual}`);
	console.log(
		`  ${view.name} wide: names zoomed in on Mirzo Ulug‘bek: Odatiy ${names.usual}, Keng ${names.wide}`
	);
	await p.page.browserContext().close();
}

// KADASTR: the mahallas and mavzes journeys draw the cadastre's borders.
const JOURNEYS = {
	solo,
	room,
	places,
	challenge,
	missed,
	shop,
	photo,
	duel,
	strangers,
	s6,
	learn,
	mahallas,
	mavzes,
	world,
	metro,
	'metro-race': metroRace,
	race,
	wide
} as const;

// Every journey makes new guests, and the API allows 120 an hour per address: a full run makes
// more. On this laptop the limit is cleared first (Redis database 1, local.md §3).
function clearGuestLimit() {
	try {
		const redis = (...a: string[]) =>
			execFileSync('docker', ['exec', 'redis', 'redis-cli', '-n', '1', ...a], { encoding: 'utf8' });
		const keys = redis('--scan', '--pattern', 'rl:guest:*').split('\n').filter(Boolean);
		if (keys.length) redis('del', ...keys);
	} catch {
		console.warn('could not clear the guest limit; a long run may meet 429s');
	}
}

async function main() {
	const out = args.out!;
	if (new URL(args.url!).hostname === 'localhost') clearGuestLimit();
	const profile = await mkdtemp(join(tmpdir(), 'shafaq-playtest-'));
	const browser = await puppeteer.launch({
		executablePath: args.chrome,
		headless: true,
		userDataDir: profile,
		args: ['--disable-gpu', '--no-first-run', '--no-default-browser-check', '--lang=uz']
	});
	try {
		for (const vn of args.views!.split(',')) {
			const view = VIEWS[vn];
			if (!view) throw new Error(`no view "${vn}": ${Object.keys(VIEWS).join(', ')}`);
			const dir = join(out, view.name);
			await rm(dir, { recursive: true, force: true });
			await mkdir(dir, { recursive: true });
			for (const jn of args.only!.split(',') as (keyof typeof JOURNEYS)[]) {
				const t = Date.now();
				try {
					await JOURNEYS[jn](browser, view, dir);
					console.log(`✓ ${view.name} ${jn} (${Math.round((Date.now() - t) / 1000)} s)`);
				} catch (e) {
					// where in the journey it stopped: this file's lines in the stack (the helper,
					// then the journey's own step)
					const at = (e as Error).stack
						?.split('\n')
						.filter((l) => l.includes('playtest.ts'))
						.slice(0, 3)
						.map((l) => l.trim().replace(/^at /, ''))
						.join(' ← ');
					problems.push(
						`${view.name} ${jn}: FAILED: ${(e as Error).message}${at ? ' at ' + at : ''}`
					);
					console.log(`✗ ${view.name} ${jn}: ${(e as Error).message}`);
					for (const pg of await browser.pages())
						await pg.screenshot({ path: join(dir, `FAIL-${jn}.png`) }).catch(() => {});
				}
			}
		}
	} finally {
		await browser.close();
		await rm(profile, { recursive: true, force: true });
	}

	await writeFile(join(out, 'steps.json'), JSON.stringify(steps, null, 1));
	await writeFile(join(out, 'problems.txt'), problems.join('\n') + '\n');
	console.log(`\n${steps.length} screens in ${out}/<view>/, the numbers in ${out}/steps.json`);
	for (const s of steps.filter((s) =>
		/-(solo-round-1|host-lobby-alone|host-invite|friend-lobby|friend2-lobby-by-code|places-picked-three|places-round-1)\.png$/.test(
			s.file
		)
	))
		console.log(`  ${s.view} ${s.file}: ${s.taps} taps; ${s.note ?? ''}`);
	if (problems.length) console.log(`\n${problems.length} problems: ${out}/problems.txt`);
	process.exit(problems.some((p) => p.includes('FAILED')) ? 1 : 0);
}

main();
