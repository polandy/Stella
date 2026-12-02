import { DEMO_ADMIN_EMAIL } from '../db/demo-constants';
import {
	fakeAssetId,
	type FakeImmichAlbum,
	type FakeImmichGroupPhotos,
	type FakeImmichLibrary,
	type FakeImmichPerson
} from './fake-gateway';

// The demo household's Immich (`IMMICH_DEMO=true`), faces named like the seed's people; one hidden and one unnamed, never offered; namesakes and a first name alone give the matching list a maybe of each kind; the key belongs to the demo admin, as a household's key belongs to its admin (docs/dev/04 ADR-102).

const face = (
	id: string,
	name: string,
	assets: number,
	color: string,
	hidden = false
): FakeImmichPerson => ({
	id,
	name,
	assets,
	color,
	hidden
});

/** A fresh copy each call, so nothing one server changes leaks into another's. */
export function demoImmichLibrary(): FakeImmichLibrary {
	return {
		version: { major: 3, minor: 2, patch: 4 },
		owner: { name: 'Demo', email: DEMO_ADMIN_EMAIL },
		together: demoTogether(),
		albums: demoAlbums(),
		people: [
			face('d0000000-0000-4000-8000-000000000001', 'Markus Brunner', 2841, '#1e66f5'),
			face('d0000000-0000-4000-8000-000000000002', 'Sandra Brunner', 2310, '#8839ef'),
			face('d0000000-0000-4000-8000-000000000003', 'Lena Brunner', 1764, '#ea76cb'),
			face('d0000000-0000-4000-8000-000000000004', 'Noah Brunner', 1502, '#40a02b'),
			face('d0000000-0000-4000-8000-000000000005', 'Elias Brunner', 893, '#df8e1d'),
			face('d0000000-0000-4000-8000-000000000006', 'Hans Brunner', 312, '#179299'),
			face('d0000000-0000-4000-8000-000000000007', 'Rosa Brunner', 287, '#d20f39'),
			face('d0000000-0000-4000-8000-000000000008', 'Thomas Widmer', 96, '#209fb5'),
			face('d0000000-0000-4000-8000-000000000009', 'Mia Widmer', 1, '#fe640b'),
			face('d0000000-0000-4000-8000-00000000000a', 'Corinne Keller', 154, '#7287fd', true),
			face('d0000000-0000-4000-8000-00000000000b', '', 41, '#6c6f85'),
			// For *Find your people*: two faces with one name and one first name alone, both asked about rather than linked in one tap.
			face('d0000000-0000-4000-8000-00000000000c', 'Luca Widmer', 210, '#04a5e5'),
			face('d0000000-0000-4000-8000-00000000000d', 'Luca Widmer', 3, '#e64553'),
			face('d0000000-0000-4000-8000-00000000000e', 'Timo', 58, '#dd7878'),
			// For *New from Immich*: Ursula and Thomas have namesakes to compare with first; Andrea and Pius go straight to the form.
			face('d0000000-0000-4000-8000-00000000000f', 'Grosi Ursula', 420, '#40a02b'),
			face('d0000000-0000-4000-8000-000000000010', 'Thomas W.', 12, '#df8e1d'),
			face('d0000000-0000-4000-8000-000000000011', 'Andrea Meier', 77, '#8839ef'),
			face('d0000000-0000-4000-8000-000000000012', 'Pius', 5, '#179299'),
			// For e2e/immich-person-match.spec.ts: named like nobody in the seed or another spec's picker search; Ortwin's double last name makes a maybe.
			face('d0000000-0000-4000-8000-000000000013', 'Waltraud Vorschlag', 12, '#1e66f5'),
			face('d0000000-0000-4000-8000-000000000014', 'Wigbert Vorschlag', 7, '#ea76cb'),
			face('d0000000-0000-4000-8000-000000000015', 'Ortwin Vorschlag', 4, '#40a02b'),
			// For e2e/immich-face-photos.spec.ts: held only by that spec's people; Gisbert has more than a page, for *Show more*.
			face('d0000000-0000-4000-8000-000000000016', 'Gisbert Bilderbogen', 20, '#8839ef'),
			face('d0000000-0000-4000-8000-000000000017', 'Gertrud Bilderbogen', 3, '#04a5e5'),
			face('d0000000-0000-4000-8000-000000000018', 'Konrad Schattenwurf', 2, '#d20f39'),
			face('d0000000-0000-4000-8000-000000000019', 'Lorenz Schattenwurf', 2, '#209fb5')
		]
	};
}

const MARKUS = 'd0000000-0000-4000-8000-000000000001';
const SANDRA = 'd0000000-0000-4000-8000-000000000002';
const LENA = 'd0000000-0000-4000-8000-000000000003';
const NOAH = 'd0000000-0000-4000-8000-000000000004';
const ELIAS = 'd0000000-0000-4000-8000-000000000005';
const HANS = 'd0000000-0000-4000-8000-000000000006';
const ROSA = 'd0000000-0000-4000-8000-000000000007';

/** The Brunners' shared photos for *You and Sandra* and *Together* (docs/dev/02 §2.24.8); ids under `e…-9000-…`, apart from every face's. */
function demoTogether(): FakeImmichGroupPhotos[] {
	const group = (
		n: number,
		personIds: string[],
		assets: number,
		color: string
	): FakeImmichGroupPhotos => ({
		id: `e0000000-0000-4000-9000-${n.toString(16).padStart(12, '0')}`,
		personIds,
		assets,
		color
	});
	return [
		group(1, [MARKUS, SANDRA], 48, '#7287fd'),
		group(2, [MARKUS, SANDRA, LENA, NOAH, ELIAS], 120, '#04a5e5'),
		group(3, [SANDRA, LENA], 36, '#dd7878'),
		group(4, [MARKUS, NOAH], 30, '#179299'),
		group(5, [SANDRA, ELIAS], 22, '#fe640b'),
		group(6, [HANS, ROSA], 40, '#e64553'),
		group(7, [HANS, ROSA, MARKUS], 15, '#8839ef')
	];
}

/** Albums for the name filter, one longer than a page, one with a non-timeline cover, one empty the list leaves out (docs/dev/02 §2.24.9); each a run of one face's photos. */
function demoAlbums(): FakeImmichAlbum[] {
	const album = (
		n: number,
		name: string,
		source: string,
		first: number,
		count: number,
		coverAssetId?: string | null
	): FakeImmichAlbum => ({
		id: `a0000000-0000-4000-a000-${n.toString(16).padStart(12, '0')}`,
		name,
		assetIds: Array.from({ length: count }, (_, index) => fakeAssetId(source, first + index)),
		...(coverAssetId === undefined ? {} : { coverAssetId })
	});
	return [
		album(1, 'Sommerferien Engadin', MARKUS, 10, 24),
		album(2, 'Lenas Geburtstag', LENA, 40, 9),
		album(3, 'Weihnachten bei Grosi', ROSA, 60, 14),
		album(4, 'Skiweekend Davos', NOAH, 200, 18),
		album(5, 'Hochzeit Hans & Rosa', HANS, 280, 30),
		album(6, 'Garten', SANDRA, 0, 150),
		album(7, 'Elias erste Schritte', ELIAS, 700, 12),
		album(8, 'Velotour Bodensee', MARKUS, 400, 16),
		album(9, 'Fasnacht', SANDRA, 520, 11),
		album(10, 'Herbstwanderung', LENA, 900, 20),
		album(11, 'Zoo Zürich', NOAH, 1100, 8),
		album(12, 'Umzug', MARKUS, 1500, 7, fakeAssetId(MARKUS, 99_999)),
		album(13, 'Silvester', ELIAS, 300, 5),
		album(14, 'Leer', MARKUS, 0, 0)
	];
}
