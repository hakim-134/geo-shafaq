import { api, call, type Schemas } from '#lib/api/client.js';
import { placeDrawing, placeFace, points } from './PlaceInParent.svelte';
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
export async function loadArea(slug: string, browse = false) {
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
	const box = {
		x: frame.x + local.x * kx,
		y: frame.y + local.y * ky,
		w: local.w * kx,
		h: local.h * ky
	};
	const surround = parent.shapes.filter((s) => s.slug !== slug && !(region && s.slug === CITY));
	const surroundAt = `translate(${frame.x} ${frame.y}) scale(${kx} ${ky})`;
	return { slug, drawing, detail, name: detail.place.name, names, box, surround, surroundAt };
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
