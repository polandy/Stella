// Relative import: the domain uses `exclusionLabel` and carries no SvelteKit alias (docs/dev/08 §8.3).
import { hasMessage, type Translate } from '../i18n/translate';
import { MAX_PARENTS, type Exclusion } from './exclusions';

/** What a relationship type needs to carry to be named. */
export interface NameableType {
	key: string;
	forwardLabel: string;
	reverseLabel: string;
	/** Null for the built-in, global types. */
	householdId?: string | null;
}

/** The label of one side of a type: the translation when Stella owns it, the stored text otherwise. */
export function relationshipTypeLabel(
	t: Translate,
	type: NameableType,
	side: 'forward' | 'reverse' = 'forward'
): string {
	const stored = side === 'forward' ? type.forwardLabel : type.reverseLabel;
	const key = `relationships.type.${type.key}.${side}`;
	return hasMessage(key) ? t(key) : stored;
}

/** Who the other person is to `subjectName`, read from their end, before the link exists (docs/dev/02 §2.2.3). */
export function towardsSubject(
	t: Translate,
	type: NameableType,
	subjectSide: 'forward' | 'reverse',
	subjectName: string
): string {
	const theirSide = subjectSide === 'forward' ? 'reverse' : 'forward';
	return `${relationshipTypeLabel(t, type, theirSide)} ${subjectName}`;
}

/** One row of a person's relationships, as the reads hand it over. */
export interface LabelledRelationship {
	/** The type's machine key; empty for a row that does not carry one. */
	typeKey: string;
	/** Which of the type's two labels this row reads; forward when it does not say. */
	side?: 'forward' | 'reverse';
	/** The label as stored, and the fallback for a household's own type. */
	label: string;
}

/** Built-in types translated by key, a household's own as typed. */
export function relationshipRowLabel(t: Translate, row: LabelledRelationship): string {
	const key = `relationships.type.${row.typeKey}.${row.side ?? 'forward'}`;
	return hasMessage(key) ? t(key) : row.label;
}

/** What a relationship category is called. */
export function relationshipCategoryLabel(t: Translate, category: string): string {
	const key = `relationships.category.${category}`;
	return hasMessage(key) ? t(key) : category;
}

/** The short reason beside a refused picker entry; what to do instead is the write's refusal. */
export function exclusionLabel(
	t: Translate,
	exclusion: Exclusion,
	nameOf: (contactId: string) => string
): string {
	const name = nameOf(exclusion.personId);
	switch (exclusion.reason) {
		case 'alreadyRomantic':
			// Naming the link is the whole point of the reason; "linked to" is the fallback for
			// a refusal that reaches here without one rather than a wording anybody should see.
			return exclusion.tie
				? t('relationships.blocked.alreadyTied', {
						tie: relationshipRowLabel(t, exclusion.tie),
						name
					})
				: t('relationships.blocked.alreadyRomantic', { name });
		case 'romanticTaken':
			return t('relationships.blocked.romanticTaken', {
				name,
				partner: exclusion.partnerId ? nameOf(exclusion.partnerId) : ''
			});
		case 'parentsComplete':
			return exclusion.parentKind === 'adoptive'
				? t('relationships.blocked.adoptiveParentsComplete', { name, max: MAX_PARENTS })
				: t('relationships.blocked.parentsComplete', { name, max: MAX_PARENTS });
	}
}

/** Whether a tie still holds: *current* or *former* — there is no third answer. */
export function relationshipStatusLabel(t: Translate, status: string): string {
	const key = `relationships.status.${status}`;
	return hasMessage(key) ? t(key) : status;
}
