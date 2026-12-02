import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import { allowedForAudience } from '../../../mentions/audience';
import type { Visibility } from '../../access/visibility';

// The day slot is keyed by the set of an entry's subjects, the anchor first as `contact_id` (docs/dev/02 §2.20.3, docs/dev/04 ADR-131).

/** An entry is about somebody; dropping the last person is removing it. */
export class NoJournalSubjectError extends TranslatableError {
	constructor() {
		super(phrase('errors.journal.noSubject'), 'NoJournalSubjectError');
	}
}

/** A subject the entry's audience may not see — a private person in a shared moment. */
export class JournalSubjectNotAllowedError extends TranslatableError {
	constructor() {
		super(phrase('errors.journal.subjectNotAllowed'), 'JournalSubjectNotAllowedError');
	}
}

/** The slot key of a set of people: their ids sorted and `,`-joined (docs/dev/03 `subject_key`). */
export function subjectKeyOf(subjectIds: readonly string[]): string {
	return [...new Set(subjectIds)].sort().join(',');
}

/** The subjects once, in the order given, so the first stays the anchor. */
export function distinctSubjects(subjectIds: readonly string[]): string[] {
	return [...new Set(subjectIds)];
}

/** The subjects an entry of this visibility may have, anchor first: each already on it, or one its audience sees (`allowedForAudience`); throws rather than drop anyone, so an edit never loses a person silently. */
export function subjectsForAudience(
	visible: readonly { id: string; visibility: Visibility }[],
	visibility: Visibility,
	subjectIds: readonly string[],
	already: readonly string[] = []
): string[] {
	const subjects = distinctSubjects(subjectIds);
	if (subjects.length === 0) throw new NoJournalSubjectError();
	const allowed = new Set([
		...already,
		...allowedForAudience(visible, visibility).map((c) => c.id)
	]);
	if (subjects.some((id) => !allowed.has(id))) throw new JournalSubjectNotAllowedError();
	return subjects;
}

/** The posted subjects plus those on the entry the author does not see: the editor could not show them, so their absence is no removal. */
export function withUnseenSubjects(
	posted: readonly string[],
	already: readonly string[],
	visible: readonly { id: string }[]
): string[] {
	const seen = new Set(visible.map((c) => c.id));
	return distinctSubjects([...posted, ...already.filter((id) => !seen.has(id))]);
}
