// How smoothly the map pans on a slow phone, the usual map against the wide one (P1209 2.1):
//
//   node scripts/playtest/pan-speed.ts --url http://localhost:5183 --out /tmp/pan-speed
//
// Headless Chrome as a phone (390 × 844, touch, DPR 3), the CPU slowed 4×, on O‘rganish → a
// district's mahallas (Mirzo Ulug‘bek: 70, the most). Each run pinches in ~3×, then drags for two
// seconds and pinches again, with touch events, while the page counts its animation frames.
// "Odatiy" and "Keng", three runs each, the same steps. Prints frames per second and the slowest
// frames; writes runs.json and a screenshot of each run's zoomed map to --out.
//
// Use a production build (`npm run build && npx vite preview --port 5183`): the dev server's
// extra checks slow the page down.

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer, { type Browser, type CDPSession, type Page } from 'puppeteer-core';

const { values: args } = parseArgs({
	options: {
		url: { type: 'string', default: 'http://localhost:5183' },
		out: { type: 'string', default: 'scripts/playtest/out/pan-speed' },
		runs: { type: 'string', default: '3' },
		district: { type: 'string', default: 'mirzo-ulugbek-tumani' },
		slow: { type: 'string', default: '4' },
		ways: { type: 'string', default: 'usual,wide' },
		css: { type: 'string', default: '' }, // a style to try (what costs what): added to every page
		chrome: { type: 'string', default: process.env.CHROME ?? '/usr/bin/google-chrome' }
	}
});

const PHONE_UA =
	'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Mobile Safari/537.36';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Stats = { fps: number; p50: number; p95: number; worst: number; over50: number };
// what the browser drew (its trace): frames on screen per second, and the time spent painting
// the pixels (raster) per frame, where a bigger map costs more
type Drawn = { fps: number; rasterPerFrame: number; paintPerFrame: number };
type Run = {
	way: string;
	run: number;
	drag: Stats;
	pinch: Stats;
	dragDrawn: Drawn;
	pinchDrawn: Drawn;
	longFrames: number;
};
type TraceEvent = {
	name: string;
	ph: string;
	ts: number;
	dur?: number;
	args?: { data?: { message?: string } };
};

/** From the trace: frames drawn between two marks, and raster and paint time per frame. */
function drawn(events: TraceEvent[], from: string, to: string): Drawn {
	const mark = (m: string) =>
		events.find((e) => e.name === 'TimeStamp' && e.args?.data?.message === m)?.ts ?? 0;
	const a = mark(from),
		b = mark(to);
	const inside = (e: TraceEvent) => e.ts >= a && e.ts <= b;
	const frames = events.filter((e) => e.name === 'DrawFrame' && inside(e)).length;
	const total = (name: string) =>
		events
			.filter((e) => e.name === name && e.ph === 'X' && inside(e))
			.reduce((s, e) => s + (e.dur ?? 0), 0) / 1000;
	const round = (n: number) => Math.round(n * 10) / 10;
	return {
		fps: round((frames * 1e6) / Math.max(1, b - a)),
		rasterPerFrame: round(total('RasterTask') / Math.max(1, frames)),
		paintPerFrame: round(total('Paint') / Math.max(1, frames))
	};
}

/** Frame times between `from` and `to` (the page's clock): frames per second and the slow ones. */
function stats(frames: number[], from: number, to: number): Stats {
	const inside = frames.filter((t) => t >= from && t <= to);
	const gaps = inside.slice(1).map((t, i) => t - inside[i]);
	const sorted = [...gaps].sort((a, b) => a - b);
	const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
	const round = (n: number) => Math.round(n * 10) / 10;
	return {
		fps: round((Math.max(0, inside.length - 1) * 1000) / Math.max(1, to - from)),
		p50: round(at(0.5)),
		p95: round(at(0.95)),
		worst: round(sorted.at(-1) ?? 0),
		over50: gaps.filter((g) => g > 50).length
	};
}

/** Touch moves on a fixed schedule, so a gesture lasts as long as planned however slow the page. */
async function gesture(
	cdp: CDPSession,
	ms: number,
	points: (u: number) => { x: number; y: number }[]
) {
	const touch = (u: number) => points(u).map((p, id) => ({ ...p, id }));
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch(0) });
	const start = Date.now();
	for (let step = 1; ; step++) {
		const due = start + step * 16;
		if (due > start + ms) break;
		await sleep(Math.max(0, due - Date.now()));
		await cdp.send('Input.dispatchTouchEvent', {
			type: 'touchMove',
			touchPoints: touch(Math.min(1, (Date.now() - start) / ms))
		});
	}
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch(1) });
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const pinch = (cdp: CDPSession, x: number, y: number, from: number, to: number, ms: number) =>
	gesture(cdp, ms, (u) => {
		const d = (from + (to - from) * u) / 2;
		return [
			{ x: x - d, y },
			{ x: x + d, y }
		];
	});

const now = (page: Page) => page.evaluate(() => performance.now());

async function run(browser: Browser, way: string, n: number, out: string): Promise<Run> {
	const ctx = await browser.createBrowserContext();
	const page = await ctx.newPage();
	await page.setViewport({
		width: 390,
		height: 844,
		deviceScaleFactor: 3,
		isMobile: true,
		hasTouch: true
	});
	await page.setUserAgent({ userAgent: PHONE_UA });
	await page.evaluateOnNewDocument((w: string) => {
		localStorage.setItem('sg_map_wide', w);
		localStorage.setItem('sg_test_providers', 'demo');
		localStorage.setItem('sg_theme', 'light');
	}, way);
	await page.goto(`${args.url}/learn?at=${args.district}`, {
		waitUntil: 'networkidle2',
		timeout: 60000
	});
	await page.waitForSelector('path[data-slug^="mahalla-"]', { timeout: 30000 });
	if (args.css) await page.addStyleTag({ content: args.css });
	await sleep(1500);
	const frame = await page.$eval('.map', (el) => {
		const r = el.getBoundingClientRect();
		return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
	});
	const cdp = await page.createCDPSession();
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(args.slow) });

	// pinched in ~3× round the district's middle, then left to settle (names, the mask)
	await pinch(cdp, frame.x, frame.y, 50, 150, 700);
	await sleep(2000);
	await page.evaluate(() => {
		const w = window as unknown as { frames_: number[]; long_: number[]; raf_: number };
		w.frames_ = [];
		w.long_ = [];
		const tick = (t: number) => {
			w.frames_.push(t);
			w.raf_ = requestAnimationFrame(tick);
		};
		w.raf_ = requestAnimationFrame(tick);
		// long animation frames (Chrome): main-thread work over 50 ms, render included
		try {
			new PerformanceObserver((list) => {
				for (const e of list.getEntries()) w.long_.push(e.duration);
			}).observe({ type: 'long-animation-frame' });
		} catch {
			/* not this browser */
		}
	});
	await page.tracing.start({
		categories: [
			'devtools.timeline',
			'disabled-by-default-devtools.timeline',
			'disabled-by-default-devtools.timeline.frame'
		]
	});
	const stamp = (m: string) => page.evaluate((s: string) => console.timeStamp(s), m);
	await sleep(300);
	await stamp('drag');
	const dragFrom = await now(page);
	await gesture(cdp, 2000, (u) => [{ x: frame.x + 90 - 180 * u, y: frame.y + 110 - 220 * u }]);
	const dragTo = await now(page);
	await stamp('drag-end');
	await sleep(400);
	await stamp('pinch');
	const pinchFrom = await now(page);
	await pinch(cdp, frame.x, frame.y, 160, 90, 1000);
	const pinchTo = await now(page);
	await stamp('pinch-end');
	await sleep(300);
	const trace = JSON.parse(new TextDecoder().decode(await page.tracing.stop())) as {
		traceEvents: TraceEvent[];
	};
	const { frames, long } = await page.evaluate(() => {
		const w = window as unknown as { frames_: number[]; long_: number[]; raf_: number };
		cancelAnimationFrame(w.raf_);
		return { frames: w.frames_, long: w.long_ };
	});
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
	await page.screenshot({ path: join(out, `${way}-${n}.png`) });
	await ctx.close();
	return {
		way,
		run: n,
		drag: stats(frames, dragFrom, dragTo),
		pinch: stats(frames, pinchFrom, pinchTo),
		dragDrawn: drawn(trace.traceEvents, 'drag', 'drag-end'),
		pinchDrawn: drawn(trace.traceEvents, 'pinch', 'pinch-end'),
		longFrames: long.length
	};
}

async function main() {
	const out = args.out!;
	await mkdir(out, { recursive: true });
	const profile = await mkdtemp(join(tmpdir(), 'shafaq-pan-speed-'));
	const browser = await puppeteer.launch({
		executablePath: args.chrome,
		headless: true,
		userDataDir: profile,
		args: ['--disable-gpu', '--no-first-run', '--no-default-browser-check', '--lang=uz']
	});
	const runs: Run[] = [];
	try {
		for (let n = 1; n <= Number(args.runs); n++)
			for (const way of args.ways!.split(',')) {
				const r = await run(browser, way, n, out);
				runs.push(r);
				console.log(
					`${way.padEnd(5)} #${n}  drag ${r.drag.fps} fps (drawn ${r.dragDrawn.fps}), p95 ${r.drag.p95} ms, worst ${r.drag.worst} ms, >50 ms ×${r.drag.over50}, raster ${r.dragDrawn.rasterPerFrame} ms/frame` +
						`  ·  pinch ${r.pinch.fps} fps (drawn ${r.pinchDrawn.fps}), worst ${r.pinch.worst} ms, raster ${r.pinchDrawn.rasterPerFrame} ms/frame  ·  long frames ${r.longFrames}`
				);
			}
	} finally {
		await browser.close();
		await rm(profile, { recursive: true, force: true });
	}
	const mean = (way: string, pick: (r: Run) => number) => {
		const of = runs.filter((r) => r.way === way).map(pick);
		return Math.round((of.reduce((a, b) => a + b, 0) / of.length) * 10) / 10;
	};
	console.log('\nmean of the runs:');
	for (const way of args.ways!.split(','))
		console.log(
			`${way.padEnd(5)}  drag ${mean(way, (r) => r.drag.fps)} fps (drawn ${mean(way, (r) => r.dragDrawn.fps)}), p95 ${mean(way, (r) => r.drag.p95)} ms, worst ${mean(way, (r) => r.drag.worst)} ms, raster ${mean(way, (r) => r.dragDrawn.rasterPerFrame)} ms/frame` +
				`  ·  pinch ${mean(way, (r) => r.pinch.fps)} fps (drawn ${mean(way, (r) => r.pinchDrawn.fps)}), worst ${mean(way, (r) => r.pinch.worst)} ms, raster ${mean(way, (r) => r.pinchDrawn.rasterPerFrame)} ms/frame`
		);
	await writeFile(join(out, 'runs.json'), JSON.stringify(runs, null, 1));
}

main();
