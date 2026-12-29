import { describe, expect, it } from 'bun:test';
import {
	createImmichMediaSigner,
	IMMICH_MEDIA_TTL_MS,
	type SignableImmichMedia
} from './signed-media';
import { BERT_ID, CARL_ID } from './test-library';
import { fixedClock } from '../testing';

const SECRET = 'test-secret-not-a-real-one';
const ASSET_ID = '00000000-4d5e-4f60-8a1b-2c3d4e5f6a70';

const photo: SignableImmichMedia = {
	kind: 'photo',
	contactId: 'c-bert',
	personId: BERT_ID,
	assetId: ASSET_ID,
	size: 'thumbnail'
};
const face: SignableImmichMedia = { kind: 'face', contactId: 'c-bert', personId: CARL_ID };

describe('createImmichMediaSigner', () => {
	it('answers without letting another request run, as it is asked inside a transaction', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		let hasOtherRun = false;
		const other = setImmediate(() => (hasOtherRun = true));
		const token = await signer.sign({
			kind: 'library',
			householdId: 'h1',
			assetId: '11111111-1111-4111-8111-111111111111',
			size: 'thumbnail'
		});
		expect(await signer.verify(token)).toMatchObject({ ok: true });
		expect(hasOtherRun).toBe(false);
		clearImmediate(other);
	});

	it('reads back exactly what a photo token was signed for, with its expiry', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		const token = await signer.sign(photo);
		expect(await signer.verify(token)).toEqual({
			ok: true,
			media: { ...photo, expiresAt: clock.now() + IMMICH_MEDIA_TTL_MS }
		});
	});

	it('reads back when a photo was taken, so *Use as photo* dates it by what Immich said', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		for (const takenAt of ['2019-05-03T14:22:01', '2019-05-03T12:22:01Z']) {
			const preview = { ...photo, size: 'preview', takenAt } as const;
			expect(await signer.verify(await signer.sign(preview))).toEqual({
				ok: true,
				media: { ...preview, expiresAt: clock.now() + IMMICH_MEDIA_TTL_MS }
			});
		}
	});

	it('refuses a signed capture date that does not read as one', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		const token = await signer.sign({ ...photo, takenAt: '2019-02-30T10:00:00' });
		expect(await signer.verify(token)).toEqual({ ok: false, reason: 'invalid' });
	});

	it('reads back a together photo, with the second person and their Immich person', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		const together = { ...photo, together: { contactId: 'monica:contact:9', personId: CARL_ID } };
		expect(await signer.verify(await signer.sign(together))).toEqual({
			ok: true,
			media: { ...together, expiresAt: clock.now() + IMMICH_MEDIA_TTL_MS }
		});
	});

	it('refuses a together photo whose second person is not one', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		for (const together of [
			{ contactId: '', personId: CARL_ID },
			{ contactId: 'x'.repeat(129), personId: CARL_ID },
			{ contactId: 'c-carl', personId: '../users/me' }
		]) {
			expect(await signer.verify(await signer.sign({ ...photo, together }))).toEqual({
				ok: false,
				reason: 'invalid'
			});
		}
	});

	it('reads back a photo of someone else, naming whose Immich person it was listed from', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		const borrowed: SignableImmichMedia = {
			...photo,
			personId: CARL_ID,
			heldBy: 'monica:contact:9'
		};
		expect(await signer.verify(await signer.sign(borrowed))).toEqual({
			ok: true,
			media: { ...borrowed, expiresAt: clock.now() + IMMICH_MEDIA_TTL_MS }
		});
	});

	it('refuses a photo of someone else whose holder is not one, or that is a together photo too', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		const together = { contactId: 'c-cleo', personId: CARL_ID };
		for (const odd of [
			{ heldBy: '' },
			{ heldBy: 'x'.repeat(129) },
			{ heldBy: 'c-carl', together }
		]) {
			expect(await signer.verify(await signer.sign({ ...photo, ...odd }))).toEqual({
				ok: false,
				reason: 'invalid'
			});
		}
	});

	it('reads back a face token', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		expect(await signer.verify(await signer.sign(face))).toEqual({
			ok: true,
			media: { ...face, expiresAt: clock.now() + IMMICH_MEDIA_TTL_MS }
		});
	});

	it('reads back the face of someone not in Stella yet, signed for the household', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		const newcomer: SignableImmichMedia = {
			kind: 'newcomer',
			householdId: 'h-1',
			personId: CARL_ID
		};
		expect(await signer.verify(await signer.sign(newcomer))).toEqual({
			ok: true,
			media: { ...newcomer, expiresAt: clock.now() + IMMICH_MEDIA_TTL_MS }
		});
	});

	it('reads back a photo of the whole library, signed for the household, with when it was taken', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		const library: SignableImmichMedia = {
			kind: 'library',
			householdId: 'h-1',
			assetId: ASSET_ID,
			size: 'preview',
			takenAt: '2026-08-14T18:30:00'
		};
		expect(await signer.verify(await signer.sign(library))).toEqual({
			ok: true,
			media: { ...library, expiresAt: clock.now() + IMMICH_MEDIA_TTL_MS }
		});
		const { takenAt: _, ...thumbnail } = { ...library, size: 'thumbnail' as const };
		expect(await signer.verify(await signer.sign(thumbnail))).toEqual({
			ok: true,
			media: { ...thumbnail, expiresAt: clock.now() + IMMICH_MEDIA_TTL_MS }
		});
	});

	it('reads back a token for a contact whose id is not a ULID, as an imported one is', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		for (const contactId of ['monica:contact:3', 'vcard:anna@example.org']) {
			expect(await signer.verify(await signer.sign({ ...photo, contactId }))).toEqual({
				ok: true,
				media: { ...photo, contactId, expiresAt: clock.now() + IMMICH_MEDIA_TTL_MS }
			});
		}
	});

	it('keeps a token URL-safe, so it can travel as one path segment', async () => {
		const signer = createImmichMediaSigner({
			secret: SECRET,
			clock: fixedClock(1_700_000_000_000)
		});
		expect(await signer.sign(photo)).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
	});

	it('works until its expiry and not from that moment on', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const signer = createImmichMediaSigner({ secret: SECRET, clock });
		const token = await signer.sign(photo);

		clock.advance(IMMICH_MEDIA_TTL_MS - 1);
		expect((await signer.verify(token)).ok).toBe(true);
		clock.advance(1);
		expect(await signer.verify(token)).toEqual({
			ok: false,
			reason: 'expired',
			media: { ...photo, expiresAt: 1_700_000_000_000 + IMMICH_MEDIA_TTL_MS }
		});
	});

	it('refuses a token whose content was changed, even into a well-formed one', async () => {
		const signer = createImmichMediaSigner({
			secret: SECRET,
			clock: fixedClock(1_700_000_000_000)
		});
		const [, mac] = (await signer.sign(photo)).split('.');
		const other = (await signer.sign({ ...photo, size: 'preview' })).split('.')[0];
		expect(await signer.verify(`${other}.${mac}`)).toEqual({ ok: false, reason: 'invalid' });
	});

	it('refuses a token with a changed signature', async () => {
		const signer = createImmichMediaSigner({
			secret: SECRET,
			clock: fixedClock(1_700_000_000_000)
		});
		const token = await signer.sign(photo);
		const flipped = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A');
		expect(await signer.verify(flipped)).toEqual({ ok: false, reason: 'invalid' });
	});

	it('refuses a token signed with another secret', async () => {
		const clock = fixedClock(1_700_000_000_000);
		const elsewhere = createImmichMediaSigner({ secret: 'another-secret', clock });
		const here = createImmichMediaSigner({ secret: SECRET, clock });
		expect(await here.verify(await elsewhere.sign(photo))).toEqual({
			ok: false,
			reason: 'invalid'
		});
	});

	it('refuses a signature over the same payload made without this use of the secret', async () => {
		const signer = createImmichMediaSigner({
			secret: SECRET,
			clock: fixedClock(1_700_000_000_000)
		});
		const [payload] = (await signer.sign(photo)).split('.');
		const key = await crypto.subtle.importKey(
			'raw',
			new TextEncoder().encode(SECRET),
			{ name: 'HMAC', hash: 'SHA-256' },
			false,
			['sign']
		);
		const bare = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
		const token = `${payload}.${Buffer.from(bare).toString('base64url')}`;
		expect(await signer.verify(token)).toEqual({ ok: false, reason: 'invalid' });
	});

	it('refuses anything that is not a token, without reading it', async () => {
		const signer = createImmichMediaSigner({
			secret: SECRET,
			clock: fixedClock(1_700_000_000_000)
		});
		const token = await signer.sign(photo);
		for (const raw of [
			'',
			'.',
			'abc',
			`${token}.x`,
			token.replace('.', ''),
			`${'a'.repeat(5000)}.b`,
			'../x.y'
		]) {
			expect(await signer.verify(raw)).toEqual({ ok: false, reason: 'invalid' });
		}
	});
});
