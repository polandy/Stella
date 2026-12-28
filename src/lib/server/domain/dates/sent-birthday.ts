import type { CommandPayloads } from '../../../commands/commands';
import type { Viewer } from '../../access/visibility';
import type { IdGenerator } from '../../id';
import { checkedDay, storedBirthdayOf, writeOver, type BirthdayDeps } from '../contacts/birthday';
import { ContactGoneError } from '../contacts/require-visible';
import { moveBirthdayRows, type OtherBirthdayName } from './birthday-move';
import type { ImportantDateRepository } from './important-dates';

// A birthday an older app sends as a date (docs/dev/02 §2.13.2, ADR-152).

export interface SentBirthdayDeps extends BirthdayDeps {
	dates: Pick<ImportantDateRepository, 'listForContactVisibleTo'>;
	ids: IdGenerator;
}

/** Takes the birthday in by the migration's rule: a value that loses stays as a muted date named by `name`, and one already taken in writes nothing. */
export async function addSentBirthday(
	deps: SentBirthdayDeps,
	viewer: Viewer,
	sent: CommandPayloads['date.add'],
	name: OtherBirthdayName
): Promise<void> {
	const { contactId } = sent;
	const contact = await deps.contacts.findByIdVisibleTo(viewer, contactId);
	if (!contact) throw new ContactGoneError();
	const stored = storedBirthdayOf(contact);
	const row = {
		id: deps.ids.next(),
		date: checkedDay(sent.date),
		label: sent.label?.trim() || null,
		recursYearly: sent.recursYearly,
		remind: sent.remind,
		updatedAt: deps.clock.now()
	};
	const { profile, others } = moveBirthdayRows(stored, [row], name);
	const known = await deps.dates.listForContactVisibleTo(viewer, contactId);
	const kept = others.filter(
		(other) =>
			!known.some(
				(one) =>
					one.kind === 'custom' &&
					one.label === other.label &&
					one.date === other.date &&
					one.recursYearly === other.recursYearly
			)
	);
	const isSame =
		profile.birthDate === stored.birthDate &&
		profile.birthDatePrecision === stored.birthDatePrecision &&
		profile.birthYearEstimate === stored.birthYearEstimate &&
		profile.birthdayMuted === stored.birthdayMuted;
	if (isSame && kept.length === 0) return;
	await writeOver(deps, viewer, contactId, stored, profile, kept);
}
