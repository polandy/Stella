import type { RestoreContext } from './restore-context';
import { ms, records, str, type Row } from './restore-fields';

// The hand-made Christmas list (docs/dev/02 §2.25.18): an entry needs its person and an occasion Stella knows.

export function planOccasionList(
	document: Row,
	knownPeople: ReadonlySet<string>,
	ctx: RestoreContext
): Row[] {
	const written = records(document, 'occasionPeople');
	const rows = written.flatMap((entry) => {
		const contactId = str(entry, 'contactId');
		const known = contactId !== null && knownPeople.has(contactId);
		const onList = entry.onList;
		if (!known || str(entry, 'occasion') !== 'christmas' || typeof onList !== 'boolean') return [];
		return [
			{
				household_id: ctx.householdId,
				occasion: 'christmas',
				contact_id: contactId,
				on_list: onList ? 1 : 0,
				updated_at: ms(entry, 'updatedAt') ?? ctx.now
			}
		];
	});
	const count = written.length - rows.length;
	if (count > 0) ctx.warn({ code: 'rowsWithoutParent', table: 'gift_occasion_person', count });
	return rows;
}
