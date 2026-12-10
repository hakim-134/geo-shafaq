// The map's two ways (P1209 2.1, a try on its own branch): "Keng" runs the zoomed map to the
// screen's own edges under the page, "Odatiy" keeps it in its box. Per device; Keng first here,
// so the owner opening this branch tries it.
import { load, save } from '#lib/storage.js';

type Way = 'wide' | 'usual';

export const mapWide = $state({ on: load('map_wide', 'wide') !== 'usual' });

export function setMapWide(way: Way) {
	mapWide.on = way === 'wide';
	save('map_wide', way);
}
