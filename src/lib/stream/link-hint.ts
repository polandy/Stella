// The pair travels in the URL so the offer survives navigation and reload; Home's load shows it only for people the viewer may see.

/** Query param carrying the hint: `?link=<a>,<b>`. */
export const LINK_PARAM = 'link';

/** Home, offering to link `pair` when there is one. */
export function linkHintHref(pair: readonly [string, string] | null): string {
	return pair ? `/?${LINK_PARAM}=${pair.join(',')}` : '/';
}
