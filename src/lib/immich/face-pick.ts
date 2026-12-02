// One Immich person is one contact, so a held face is never linked again; if the holder is seen, their photos open instead, as a group photo may hold this person and become their picture (docs/dev/02 §2.24.2, §2.24.6).

/** Who holds a face: contact and name when the member sees them, neither when not. */
export type FaceHolder = { contactId: string; name: string } | { contactId: null; name: null };

export type FaceChoice =
	/** Nobody holds it: a tap links it to the person the picker is for. */
	| { kind: 'link' }
	/** Someone the member sees holds it: a tap opens that person's photos in the picker. */
	| { kind: 'browse'; contactId: string; name: string }
	/** Held out of the member's reach, or by the picker's own person: nothing to tap. */
	| { kind: 'taken'; name: string | null };

/** What the face `holder` holds offers in the picker opened for `pickerFor`. */
export function faceChoice(holder: FaceHolder | null, pickerFor: string): FaceChoice {
	if (holder === null) return { kind: 'link' };
	if (holder.contactId === null || holder.contactId === pickerFor)
		return { kind: 'taken', name: holder.name };
	return { kind: 'browse', contactId: holder.contactId, name: holder.name };
}
