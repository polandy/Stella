import { immichMediaUrl } from '../../../immich/media-url';
import type { GlimpsePhoto, GlimpseScope, ImmichGlimpse } from '../../../immich/strip';
import { immichPhotoUrl } from '../../../immich/web-link';
import type { Viewer } from '../../access/visibility';
import {
	isAssetCursor,
	type ImmichFailure,
	type ImmichGateway,
	type ImmichImage,
	type ImmichPeopleFilter
} from './gateway';
import type { ImmichLinkRepository, LinkVisibleContacts } from './links';
import type { ImmichCompanion, ImmichMediaSigner, SignedImmichMedia } from './signed-media';

// Every image URL is signed after the access check; the proxy checks signature, viewer and link again per request, so a token outlives none of them.

/** How many photos the strip shows at first, and how many more each *Show more* adds. */
export const GLIMPSE_PAGE_SIZE = 12;

export interface ImmichGlimpseDeps {
	links: Pick<ImmichLinkRepository, 'findForContactVisibleTo'>;
	/** Whether the viewer sees a contact that need not be linked: the page of someone else's photos. */
	contacts: LinkVisibleContacts;
	gateway: Pick<ImmichGateway, 'latestAssets'>;
	signer: ImmichMediaSigner;
	/** Where links into Immich point (`IMMICH_PUBLIC_URL`). */
	publicUrl: string;
}

/** Whose Immich person the strip lists, and what each photo's token is signed for. */
interface GlimpseSource {
	people: ImmichPeopleFilter;
	signedFor: { contactId: string; personId: string; together?: ImmichCompanion; heldBy?: string };
}

/** The person's latest photos a page at a time, null when not visible or not linked; `with` lists only photos both are in, `of` the other's for a picture, which adds no exposure since the viewer could open their page. */
export async function readImmichGlimpse(
	deps: ImmichGlimpseDeps,
	viewer: Viewer,
	contactId: string,
	cursor: string | null,
	scope: GlimpseScope = null
): Promise<ImmichGlimpse | null> {
	const source = await glimpseSource(deps, viewer, contactId, scope);
	if (!source) return null;
	// A cursor comes back from the browser; one that is not Immich's ends the strip.
	if (cursor !== null && !isAssetCursor(cursor))
		return { state: 'photos', photos: [], nextCursor: null };

	const page = await deps.gateway.latestAssets(source.people, GLIMPSE_PAGE_SIZE, cursor);
	if (!page.ok) return { state: page.failure === 'notFound' ? 'personGone' : 'unreachable' };

	const photos = await Promise.all(
		page.value.assets.map(async ({ id, takenAt }): Promise<GlimpsePhoto> => {
			const photo = { kind: 'photo', ...source.signedFor, assetId: id } as const;
			const [thumbnail, preview] = await Promise.all([
				deps.signer.sign({ ...photo, size: 'thumbnail' }),
				// The preview is what *Use as photo* cuts from, so it carries the date the copy keeps.
				deps.signer.sign({ ...photo, size: 'preview', ...(takenAt === null ? {} : { takenAt }) })
			]);
			return {
				id,
				takenOn: takenAt === null ? null : takenAt.slice(0, 10),
				thumbnailUrl: immichMediaUrl(thumbnail),
				previewUrl: immichMediaUrl(preview),
				openUrl: immichPhotoUrl(deps.publicUrl, id)
			};
		})
	);
	return { state: 'photos', photos, nextCursor: page.value.nextCursor };
}

/** Whose photos `scope` asks for, or null when the viewer may not have them. Asks Immich nothing. */
async function glimpseSource(
	deps: Pick<ImmichGlimpseDeps, 'links' | 'contacts'>,
	viewer: Viewer,
	contactId: string,
	scope: GlimpseScope
): Promise<GlimpseSource | null> {
	if (scope === null) {
		const link = await deps.links.findForContactVisibleTo(viewer, contactId);
		if (!link) return null;
		return {
			people: { personIds: [link.immichPersonId], match: 'any' },
			signedFor: { contactId, personId: link.immichPersonId }
		};
	}

	const otherId = 'with' in scope ? scope.with : scope.of;
	if (otherId === contactId) return null;
	const other = await deps.links.findForContactVisibleTo(viewer, otherId);
	if (!other) return null;

	if ('of' in scope) {
		// The page's own person need not be linked here, only someone the viewer sees.
		if (!(await deps.contacts.findByIdVisibleTo(viewer, contactId))) return null;
		return {
			people: { personIds: [other.immichPersonId], match: 'any' },
			signedFor: { contactId, personId: other.immichPersonId, heldBy: otherId }
		};
	}
	const link = await deps.links.findForContactVisibleTo(viewer, contactId);
	if (!link) return null;
	return {
		people: { personIds: [link.immichPersonId, other.immichPersonId], match: 'all' },
		signedFor: {
			contactId,
			personId: link.immichPersonId,
			together: { contactId: otherId, personId: other.immichPersonId }
		}
	};
}

/** Of `candidates`, those visible and linked, in order; none when the page's person is unlinked. The strip's own request checks again. */
export async function readTogetherOffers(
	deps: Pick<ImmichGlimpseDeps, 'links'>,
	viewer: Viewer,
	contactId: string,
	candidates: readonly string[]
): Promise<string[]> {
	if (!(await deps.links.findForContactVisibleTo(viewer, contactId))) return [];
	const linked = await Promise.all(
		candidates.map(async (id) =>
			id !== contactId && (await deps.links.findForContactVisibleTo(viewer, id)) ? id : null
		)
	);
	return linked.filter((id): id is string => id !== null);
}

/** A face the picker offers; faces go through the photo proxy (ADR-097), which checks visibility again. */
export async function faceUrlFor(
	signer: ImmichMediaSigner,
	contactId: string,
	personId: string
): Promise<string> {
	return immichMediaUrl(await signer.sign({ kind: 'face', contactId, personId }));
}

/** A face on *New from Immich*: no contact to sign for, so signed for the household and served only while nobody holds it. */
export async function newcomerFaceUrl(
	signer: ImmichMediaSigner,
	householdId: string,
	personId: string
): Promise<string> {
	return immichMediaUrl(await signer.sign({ kind: 'newcomer', householdId, personId }));
}

/** Why the proxy serves nothing: the token, the viewer, the link, or Immich. */
export type ImmichMediaRefusal = ImmichMediaAdmissionRefusal | ImmichFailure;

export type ImmichMediaOutcome =
	{ ok: true; image: ImmichImage } | { ok: false; refusal: ImmichMediaRefusal };

export interface ImmichMediaDeps {
	links: Pick<ImmichLinkRepository, 'findForContactVisibleTo' | 'holdersOf'>;
	contacts: LinkVisibleContacts;
	gateway: Pick<ImmichGateway, 'assetImage' | 'personThumbnail'>;
	signer: ImmichMediaSigner;
}

/** Each check refuses before Immich is asked: signature and expiry, visibility, then the link, so an unlink or relink ends earlier URLs. */
export async function openImmichMedia(
	deps: ImmichMediaDeps,
	viewer: Viewer,
	token: string
): Promise<ImmichMediaOutcome> {
	const admitted = await admitImmichMedia(deps, viewer, token);
	if (!admitted.ok) return admitted;
	const { media } = admitted;
	if (media.kind === 'face' || media.kind === 'newcomer')
		return served(await deps.gateway.personThumbnail(media.personId));
	return served(await deps.gateway.assetImage(media.assetId, media.size));
}

/** Why a token is turned away before Immich is asked anything. */
export type ImmichMediaAdmissionRefusal = 'invalid' | 'expired' | 'notVisible' | 'notLinked';

/** Whether a token still names something this viewer may have, asking Immich nothing; the proxy asks before serving, *Use as photo* before copying. */
export async function admitImmichMedia(
	deps: Pick<ImmichMediaDeps, 'links' | 'contacts' | 'signer'>,
	viewer: Viewer,
	token: string
): Promise<
	{ ok: true; media: SignedImmichMedia } | { ok: false; refusal: ImmichMediaAdmissionRefusal }
> {
	const verified = await deps.signer.verify(token);
	if (!verified.ok) return { ok: false, refusal: verified.reason };
	const { media } = verified;

	// Any member browses the whole library (ADR-129): the household is the only question.
	if (media.kind === 'library')
		return media.householdId === viewer.householdId
			? { ok: true, media }
			: { ok: false, refusal: 'notVisible' };
	if (media.kind === 'newcomer') {
		// Another household, or someone holds the face now: it is shown through them, and no longer anybody's to add.
		if (media.householdId !== viewer.householdId) return { ok: false, refusal: 'notVisible' };
		const held = await deps.links.holdersOf(viewer, [media.personId]);
		return held.size > 0 ? { ok: false, refusal: 'notVisible' } : { ok: true, media };
	}
	if (!(await deps.contacts.findByIdVisibleTo(viewer, media.contactId)))
		return { ok: false, refusal: 'notVisible' };
	if (media.kind === 'face') return { ok: true, media };

	const { together, heldBy } = media;
	if (heldBy !== undefined) {
		// Someone else's photo for this page rests on the other person's link alone (docs/dev/02 §2.24.2).
		if (!(await deps.contacts.findByIdVisibleTo(viewer, heldBy)))
			return { ok: false, refusal: 'notVisible' };
		const holderLink = await deps.links.findForContactVisibleTo(viewer, heldBy);
		return holderLink?.immichPersonId === media.personId
			? { ok: true, media }
			: { ok: false, refusal: 'notLinked' };
	}
	if (together && !(await deps.contacts.findByIdVisibleTo(viewer, together.contactId))) {
		return { ok: false, refusal: 'notVisible' };
	}
	const link = await deps.links.findForContactVisibleTo(viewer, media.contactId);
	if (link?.immichPersonId !== media.personId) return { ok: false, refusal: 'notLinked' };
	// A photo of two people together is theirs only while both links hold (docs/dev/02 §2.24.8).
	if (together) {
		const otherLink = await deps.links.findForContactVisibleTo(viewer, together.contactId);
		if (otherLink?.immichPersonId !== together.personId) return { ok: false, refusal: 'notLinked' };
	}
	return { ok: true, media };
}

function served(
	outcome: { ok: true; value: ImmichImage } | { ok: false; failure: ImmichFailure }
): ImmichMediaOutcome {
	return outcome.ok ? { ok: true, image: outcome.value } : { ok: false, refusal: outcome.failure };
}
