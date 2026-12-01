import { api, call, type Schemas } from '#lib/api/client.js';
import { mahallaDrawing, placeDrawing, placeFace, points } from './PlaceInParent.svelte'; // KADASTR: mahallaDrawing
import { COUNTRY } from './picks.js';

export const CITY = 'toshkent';
export const REGION = 'toshkent-viloyati';

type Detail = Schemas['PlaceDetail'];
const details = new Map<string, Promise<Detail>>();

export function placeDetail(slug: string): Promise<Detail> {
	let got = details.get(slug);
	if (!got) {
		got = call(api().GET('/v1/places/{slug}', { params: { path: { slug } } }));
		got.catch(() => details.delete(slug)); // a failed answer is asked again next time
		details.set(slug, got);
	}
	return got;
}

// The city face already draws the city and its surrounding districts in one coordinate system.
// Only browse mode uses this extra tile. District quizzes use their own administrative children.
async function loadParts(slug: string, browse: boolean) {
	const region = browse && slug === REGION;
	const [country, drawing, detail, cityFace] = await Promise.all([
		placeDrawing(COUNTRY),
		region ? placeFace(CITY) : placeDrawing(slug),
		placeDetail(slug),
		slug === CITY ? placeFace(CITY) : undefined
	]);
	const names = Object.fromEntries(detail.children.map((c) => [c.slug, c.name]));
	if ('frame' in drawing) names[CITY] = drawing.name;

	// Keep the camera in country coordinates, including when the city's neighbours
	// come from the finer region drawing that the player just zoomed through.
	const parent = cityFace ?? country;
	const regionShape = cityFace && country.shapes.find((s) => s.slug === cityFace.frame.slug);
	const frame = regionShape
		? bounds(regionShape.d)
		: { x: 0, y: 0, w: parent.width, h: parent.height };
	const kx = frame.w / parent.width,
		ky = frame.h / parent.height;
	const part = parent.shapes.find((s) => s.slug === slug);
	const local = part ? bounds(part.d) : { x: 0, y: 0, w: drawing.width, h: drawing.height };
	const box = frameBox(frame, parent, local);
	const surround = parent.shapes.filter((s) => s.slug !== slug && !(region && s.slug === CITY));
	const surroundAt = `translate(${frame.x} ${frame.y}) scale(${kx} ${ky})`;
	return {
		slug,
		drawing,
		detail,
		name: detail.place.name,
		names,
		box,
		surround,
		surroundAt,
		up: slug === CITY ? REGION : COUNTRY,
		credit: false // KADASTR: only mahalla areas show attribution.
	};
}
// KADASTR: at is in parent drawing units; Atlas cameras share country coordinates.
export function frameBox(
	parent: Schemas['Frame'],
	drawing: { width: number; height: number },
	at: Schemas['Frame']
) {
	const sx = parent.w / drawing.width,
		sy = parent.h / drawing.height;
	return { x: parent.x + at.x * sx, y: parent.y + at.y * sy, w: at.w * sx, h: at.h * sy };
}

// KADASTR: only mahalla cards request this extra level. Keep the entire parent under it,
// including the district's own unassigned ground.
export async function loadArea(slug: string, browse = false, { mahallas = false } = {}) {
	if (!mahallas) return loadParts(slug, browse);
	const [detail, drawing] = await Promise.all([placeDetail(slug), mahallaDrawing(slug)]);
	const up = detail.path.at(-1)?.slug;
	if (!up) throw new Error('Missing district parent');
	const parent = await loadParts(up, true);
	const { box } = parent;
	return {
		slug,
		drawing,
		detail,
		up,
		name: detail.place.name,
		credit: true,
		names: Object.fromEntries(drawing.shapes.map((shape) => [shape.slug, shape.name])),
		box: frameBox(box, parent.drawing, drawing.at),
		surround: parent.drawing.shapes,
		surroundAt: `translate(${box.x} ${box.y}) scale(${box.w / parent.drawing.width} ${box.h / parent.drawing.height})`
	};
}
export type Area = Awaited<ReturnType<typeof loadArea>>;
export function bounds(d: string) {
	let left = Infinity,
		top = Infinity,
		right = -Infinity,
		bottom = -Infinity;
	for (const [x, y] of points(d)) {
		left = Math.min(x, left);
		top = Math.min(y, top);
		right = Math.max(x, right);
		bottom = Math.max(y, bottom);
	}
	return { x: left, y: top, w: right - left, h: bottom - top };
}
