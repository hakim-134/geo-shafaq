/** "Chilonzor tumani" → "Chilonzor": on a map of districts the word is everywhere. A city keeps
 * "shahri": "Samarqand shahri" stands beside "Samarqand tumani". */
export function shortName(name: string): string {
	// KADASTR: a mahalla label keeps just its name in each language.
	const mahalla = name.replace(/^махалля\s+|\s+(?:mahallasi|mahalla)$/gi, '');
	if (mahalla !== name) return mahalla;
	const short = name.replace(
		/\s+(tumani|viloyati|Respublikasi|район|область|District|Region|Republic)$/i,
		''
	);
	// the district beside the capital stays "Toshkent tumani": it never reads as the city
	return short === 'Toshkent' || short === 'Ташкентский' || short === 'Tashkent' ? name : short;
}
