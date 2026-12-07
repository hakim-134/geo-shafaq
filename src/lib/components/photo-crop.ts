export interface Point {
	x: number;
	y: number;
}

/** Source pixels for a square crop. Keep the source anchor under the given
 * point in the window (0..1), until an image edge stops the gesture. */
export function photoCrop(
	width: number,
	height: number,
	size = Math.min(width, height),
	anchor: Point = { x: width / 2, y: height / 2 },
	windowPoint: Point = { x: 0.5, y: 0.5 }
) {
	const shortest = Math.min(width, height);
	size = Math.max(shortest / 4, Math.min(shortest, size));
	return {
		size,
		x: Math.max(0, Math.min(width - size, anchor.x - windowPoint.x * size)),
		y: Math.max(0, Math.min(height - size, anchor.y - windowPoint.y * size))
	};
}
