// Which addresses a foreign service may make Stella's server load a picture from; pure.

/** The address when a picture may be asked from it, else null. */
export function pictureAddress(raw: string): URL | null {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:') return null;
	if (url.username !== '' || url.password !== '' || url.port !== '') return null;
	// Two labels or more, none empty: no dot may make a single word such as "localhost.." pass.
	const host = url.hostname.replace(/\.$/, '');
	if (!/^[^.]+(\.[^.]+)+$/.test(host) || /[:[]/.test(host) || /^[0-9.]+$/.test(host)) return null;
	return url;
}

/** Whether an IPv4 address, as text, is one on the public internet; false for anything else, IPv6 too. */
export function isPublicAddress(ip: string): boolean {
	if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
	const parts = ip.split('.');
	if (parts.some((part) => Number(part) > 255 || /^0./.test(part))) return false;
	const [a = 0, b = 0, c = 0] = parts.map(Number);
	const reserved =
		a === 0 ||
		a === 10 ||
		a === 127 ||
		(a === 100 && b >= 64 && b <= 127) ||
		(a === 169 && b === 254) ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 168) ||
		(a === 192 && b === 0 && (c === 0 || c === 2)) ||
		(a === 198 && (b === 18 || b === 19)) ||
		(a === 198 && b === 51 && c === 100) ||
		(a === 203 && b === 0 && c === 113) ||
		a >= 224;
	return !reserved;
}
