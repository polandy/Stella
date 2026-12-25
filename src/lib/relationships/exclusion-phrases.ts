import { phrase, type Phrase } from '../i18n/phrase';
import { MAX_PARENTS, type Exclusion, type ExclusionReason } from './exclusions';
import { relationshipRowLabel } from './labels';

// The sentence of each refusal, said alike by the write and by the assistant's preview.

/** `alreadyRomantic` names the link in the way, from the subject's side: the person's name alone reads as a claim about the refused tie. */
type NameOf = (contactId: string) => string;

const PHRASE_FOR_REASON: Record<ExclusionReason, (e: Exclusion, nameOf: NameOf) => Phrase> = {
	alreadyRomantic: (exclusion, nameOf) => {
		const name = nameOf(exclusion.personId);
		const tie = exclusion.tie;
		if (!tie) return phrase('errors.relationship.alreadyRomantic', { name });
		return (t) => t('errors.relationship.alreadyTied', { tie: relationshipRowLabel(t, tie), name });
	},
	// Both people: naming only the partner reads as being about whoever's page the sentence arrives on.
	romanticTaken: (exclusion, nameOf) =>
		phrase('errors.relationship.romanticTaken', {
			name: nameOf(exclusion.personId),
			partner: exclusion.partnerId ? nameOf(exclusion.partnerId) : ''
		}),
	parentsComplete: (exclusion, nameOf) =>
		phrase(
			exclusion.parentKind === 'adoptive'
				? 'errors.relationship.adoptiveParentsComplete'
				: 'errors.relationship.parentsComplete',
			{ name: nameOf(exclusion.personId), max: MAX_PARENTS }
		)
};

export const exclusionPhrase = (exclusion: Exclusion, nameOf: NameOf): Phrase =>
	PHRASE_FOR_REASON[exclusion.reason](exclusion, nameOf);
