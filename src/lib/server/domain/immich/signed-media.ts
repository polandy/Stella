import type { Clock } from '../../clock';
import { isTakenAt } from '../../../media/taken-at';
import { isImmichId, type ImmichImageSize } from './gateway';

// A token is `payload.mac`, base64url JSON with an HMAC-SHA256 under `SESSION_SECRET`, so the proxy serves only what Stella chose to show (ADR-097).

/** What a token may name. */
export type SignableImmichMedia =
	| {
			/** A photo of a linked contact, from their Immich person's latest. */
			kind: 'photo';
			contactId: string;
			/** The Immich person the contact was linked to when the token was issued. */
			personId: string;
			assetId: string;
			size: ImmichImageSize;
			/** Signed into a preview so *Use as photo* dates the copy by Immich, not by the browser; absent when unknown and on a thumbnail. */
			takenAt?: string;
			/** A together photo (docs/dev/02 §2.24.8): served only while the viewer sees both and both links hold. */
			together?: ImmichCompanion;
			/** Someone else's photo browsed from a face they hold: `heldBy` holds `personId`, `contactId` is still the page's person; served only while both hold. */
			heldBy?: string;
	  }
	| {
			/** A face the picker offers while linking `contactId`. */
			kind: 'face';
			contactId: string;
			personId: string;
	  }
	| {
			/** No contact holds the face, so it is signed for the household and served only while nobody holds it. */
			kind: 'newcomer';
			householdId: string;
			personId: string;
	  }
	| {
			/** Any library photo, signed for the household whoever is in it; `takenAt` as on a `photo`. */
			kind: 'library';
			householdId: string;
			assetId: string;
			size: ImmichImageSize;
			takenAt?: string;
	  };

/** The second person of a together photo. */
export interface ImmichCompanion {
	contactId: string;
	personId: string;
}

/** What a token names, and until when it does. */
export type SignedImmichMedia = SignableImmichMedia & { expiresAt: number };

/** An expired token still says what it was signed for: a reference outlives the page (ADR-132). */
export type VerifiedImmichMedia =
	| { ok: true; media: SignedImmichMedia }
	| { ok: false; reason: 'invalid' }
	| { ok: false; reason: 'expired'; media: SignedImmichMedia };

export interface ImmichMediaSigner {
	/** A token for `media`, valid for `IMMICH_MEDIA_TTL_MS` from now. */
	sign(media: SignableImmichMedia): Promise<string>;
	/** What the token was signed for, or why it is refused. Never throws. */
	verify(token: string): Promise<VerifiedImmichMedia>;
}

/** A day: the proxy answers `no-store`, so the expiry bounds a page left open or a leaked URL, not a cache. */
export const IMMICH_MEDIA_TTL_MS = 24 * 60 * 60 * 1000;

/** Longer than any token Stella issues; anything longer is refused before it is decoded. */
const MAX_TOKEN_LENGTH = 1024;

const BASE64URL = /^[A-Za-z0-9_-]+$/;

/** Separates this use of the secret from any other it may be put to (sessions, later). */
const PURPOSE = 'stella.immich-media.v1.';

const IMAGE_SIZES: ReadonlySet<string> = new Set<ImmichImageSize>(['thumbnail', 'preview']);

/** Bounds length, not shape: an imported contact keeps its source's id (`monica:contact:3`), and the signature vouches for it. */
const MAX_CONTACT_ID_LENGTH = 128;

const isSignedContactId = (value: unknown): value is string =>
	typeof value === 'string' && value.length > 0 && value.length <= MAX_CONTACT_ID_LENGTH;

const encoder = new TextEncoder();

const toBase64Url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');

/** The signed fields, or null when the decoded payload is not exactly a token's. */
function readPayload(payload: string): SignedImmichMedia | null {
	let body: unknown;
	try {
		body = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
	} catch {
		return null;
	}
	if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
	const { k, c, h, p, a, s, e, t, w, q, o } = body as Record<string, unknown>;
	if (typeof e !== 'number' || !Number.isSafeInteger(e)) return null;
	if (t !== undefined && (typeof t !== 'string' || !isTakenAt(t))) return null;
	// The one kind that names no Immich person: any photo of the library, for a household.
	if (k === 'l')
		return isSignedContactId(h) && isImmichId(a) && typeof s === 'string' && IMAGE_SIZES.has(s)
			? {
					kind: 'library',
					householdId: h,
					assetId: a,
					size: s as ImmichImageSize,
					...(t === undefined ? {} : { takenAt: t }),
					expiresAt: e
				}
			: null;
	if (!isImmichId(p)) return null;
	// The one kind that names a household rather than a contact.
	if (k === 'n')
		return isSignedContactId(h)
			? { kind: 'newcomer', householdId: h, personId: p, expiresAt: e }
			: null;
	if (!isSignedContactId(c)) return null;
	if (k === 'f') return { kind: 'face', contactId: c, personId: p, expiresAt: e };
	if (k !== 'p' || !isImmichId(a) || typeof s !== 'string' || !IMAGE_SIZES.has(s)) return null;
	if ((w !== undefined || q !== undefined) && (!isSignedContactId(w) || !isImmichId(q)))
		return null;
	// A photo is one person's, two people's together, or someone else's — never two of these.
	if (o !== undefined && (!isSignedContactId(o) || w !== undefined)) return null;
	return {
		kind: 'photo',
		contactId: c,
		personId: p,
		assetId: a,
		size: s as ImmichImageSize,
		...(t === undefined ? {} : { takenAt: t }),
		...(w === undefined ? {} : { together: { contactId: w as string, personId: q as string } }),
		...(o === undefined ? {} : { heldBy: o as string }),
		expiresAt: e
	};
}

/** The payload's JSON: short keys, because it travels in every image URL. */
function writePayload(media: SignedImmichMedia): string {
	const fields =
		media.kind === 'library'
			? {
					k: 'l',
					h: media.householdId,
					a: media.assetId,
					s: media.size,
					t: media.takenAt,
					e: media.expiresAt
				}
			: media.kind === 'newcomer'
				? { k: 'n', h: media.householdId, p: media.personId, e: media.expiresAt }
				: media.kind === 'face'
					? { k: 'f', c: media.contactId, p: media.personId, e: media.expiresAt }
					: {
							k: 'p',
							c: media.contactId,
							p: media.personId,
							a: media.assetId,
							s: media.size,
							t: media.takenAt,
							w: media.together?.contactId,
							q: media.together?.personId,
							o: media.heldBy,
							e: media.expiresAt
						};
	return toBase64Url(encoder.encode(JSON.stringify(fields)));
}

export function createImmichMediaSigner({
	secret,
	clock
}: {
	secret: string;
	clock: Clock;
}): ImmichMediaSigner {
	// Imported once and reused; Web Crypto's verify compares in constant time.
	const key = crypto.subtle.importKey(
		'raw',
		encoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign', 'verify']
	);
	const signed = (payload: string) => encoder.encode(PURPOSE + payload);

	return {
		async sign(media) {
			const payload = writePayload({ ...media, expiresAt: clock.now() + IMMICH_MEDIA_TTL_MS });
			const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await key, signed(payload)));
			return `${payload}.${toBase64Url(mac)}`;
		},

		async verify(token) {
			const invalid = { ok: false, reason: 'invalid' } as const;
			if (token.length > MAX_TOKEN_LENGTH) return invalid;
			const parts = token.split('.');
			if (parts.length !== 2 || !parts.every((part) => BASE64URL.test(part))) return invalid;
			const [payload, mac] = parts;

			const genuine = await crypto.subtle.verify(
				'HMAC',
				await key,
				Buffer.from(mac, 'base64url'),
				signed(payload)
			);
			if (!genuine) return invalid;
			const media = readPayload(payload);
			if (!media) return invalid;
			if (clock.now() >= media.expiresAt) return { ok: false, reason: 'expired', media };
			return { ok: true, media };
		}
	};
}
