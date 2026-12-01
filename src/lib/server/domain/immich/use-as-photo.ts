import type { Viewer } from '../../access/visibility';
import type { AvatarUpload, AvatarUploader } from '../media/avatars';
import {
	admitImmichMedia,
	type ImmichMediaAdmissionRefusal,
	type ImmichMediaDeps
} from './glimpse';

// The browser cuts the square, so no EXIF reaches the server; it is taken only on a preview token signed for this person or the household, Immich is never asked, and the date is the signed one.

export interface UseImmichPhotoDeps extends Pick<ImmichMediaDeps, 'links' | 'contacts' | 'signer'> {
	/** Stores a new picture and makes it the person's photo: the path every new avatar takes. */
	setAvatar(uploader: AvatarUploader, contactId: string, upload: AvatarUpload): Promise<string>;
}

export interface ImmichPhotoCopy {
	/** The person whose page the viewer is on. */
	contactId: string;
	/** The token of the preview URL the square was cut from. */
	token: string;
	/** The square, rendered in the browser; its date comes from the token. */
	upload: Omit<AvatarUpload, 'takenAt'>;
}

export type UseImmichPhotoOutcome =
	{ ok: true; photoId: string } | { ok: false; refusal: ImmichMediaAdmissionRefusal };

/** Keeps the square as the new photo, dated as Immich dated it; throws `InvalidAvatarError` for a square that is not a stored image type. */
export async function useImmichPhoto(
	deps: UseImmichPhotoDeps,
	viewer: Viewer,
	copy: ImmichPhotoCopy
): Promise<UseImmichPhotoOutcome> {
	const admitted = await admitImmichMedia(deps, viewer, copy.token);
	if (!admitted.ok) return admitted;
	const { media } = admitted;
	if (media.kind === 'library') {
		// A pick from the whole library (docs/dev/02 §2.24.9) is the household's, for anyone the viewer sees.
		if (media.size !== 'preview') return { ok: false, refusal: 'invalid' };
		if (!(await deps.contacts.findByIdVisibleTo(viewer, copy.contactId)))
			return { ok: false, refusal: 'notVisible' };
	} else if (media.kind === 'newcomer' || media.contactId !== copy.contactId) {
		return { ok: false, refusal: 'invalid' };
	} else if (media.kind === 'face') {
		// A face token is also signed for a mere proposal, so it is taken only while they are linked to that face; Immich does not date a face.
		const link = await deps.links.findForContactVisibleTo(viewer, copy.contactId);
		if (link?.immichPersonId !== media.personId) return { ok: false, refusal: 'notLinked' };
	} else if (media.size !== 'preview') {
		// Only the picture the viewer showed, and only on the page of the person it was listed for.
		return { ok: false, refusal: 'invalid' };
	}

	const photoId = await deps.setAvatar(
		{ userId: viewer.id, householdId: viewer.householdId },
		copy.contactId,
		{ ...copy.upload, takenAt: media.kind === 'face' ? null : (media.takenAt ?? null) }
	);
	return { ok: true, photoId };
}
