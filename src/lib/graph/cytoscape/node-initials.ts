// A person's initials as an SVG data URI, because the canvas draws no DOM (docs/dev/05 §5.8).

const SIZE = 40;
const FONT_SIZE = 16;

/** The initials centred in a transparent square, so the disc's accent shows through. */
export function initialsImage(text: string, colour: string): string {
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">` +
		`<text x="${SIZE / 2}" y="${SIZE / 2}" text-anchor="middle" dominant-baseline="central" ` +
		`font-family="system-ui, sans-serif" font-size="${FONT_SIZE}" font-weight="600" fill="${colour}">${escapeXml(text)}</text>` +
		`</svg>`;
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function escapeXml(text: string): string {
	return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
