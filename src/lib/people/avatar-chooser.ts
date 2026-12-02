// Tapping a picture (docs/dev/02 §2.14, §2.24.6): only a file opens the picker at once; group photos or Immich open a chooser.

export interface AvatarChoiceInput {
	/** How many group photos their picture can be cut from. */
	groupPhotos: number;
	/** Immich as the page has it now; null without Immich, or offline, where none of it is shown. */
	immich: { linked: boolean } | null;
}

export interface AvatarChoices {
	/** Whether the tap opens the chooser, rather than the file picker at once. */
	chooser: boolean;
	/** The chooser's Immich section: their photos, the face picker, or none. */
	immich: 'photos' | 'find' | null;
}

export function avatarChoices({ groupPhotos, immich }: AvatarChoiceInput): AvatarChoices {
	const section = immich === null ? null : immich.linked ? 'photos' : 'find';
	return { chooser: groupPhotos > 0 || section !== null, immich: section };
}
