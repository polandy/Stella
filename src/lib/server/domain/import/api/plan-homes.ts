import { isSameAddress } from '../../../../people/same-address';
import type { NewContactField } from '../../contact-fields/contact-fields';
import type { NewHome } from '../../homes/homes';
import { homeIdFor, isExistingPerson, type ApiImportDocument, type ApiPerson } from './document';
import type { ApiImportContext, ApiImportProblem, ApiImportReport, PlannedResident } from './plan';

// The holder must have exactly one address to share, refused rather than guessed; a home made of a ref's address is keyed by source and ref, so a second sending changes nothing.

/** The home a holder's housemates move into, or why there is none. */
type Settled =
	{ homeId: string; value: string } | { problem: 'homeNoAddress' | 'homeAmbiguous' | 'idTaken' };

/** What the people half of the plan hands over: the refs' ids, their new fields, the report. */
interface PlannedPeople {
	idByRef: ReadonlyMap<string, string>;
	fields: readonly NewContactField[];
	report: ApiImportReport['people'];
}

export function planHomes(
	document: ApiImportDocument,
	context: ApiImportContext,
	people: PlannedPeople,
	problems: ApiImportProblem[]
) {
	const entryByRef = new Map<string, ApiPerson>();
	for (const entry of document.people) {
		if (!entryByRef.has(entry.ref)) entryByRef.set(entry.ref, entry);
	}
	let fields = [...people.fields];
	const homes: NewHome[] = [];
	const droppedFields: { contactId: string; fieldId: string }[] = [];
	const residents: PlannedResident[] = [];
	const fieldsLeftOut = new Map<string, number>();
	let fieldsAlreadyThere = 0;
	let residentsAlreadyThere = 0;
	const settledByRef = new Map<string, Settled>();

	const resident = (homeId: string, contactId: string): PlannedResident => ({
		homeId,
		contactId,
		createdBy: context.actorId,
		createdAt: context.now
	});
	const isAddress = (field: { kind: string }) => field.kind === 'address';

	/** Leaves out the new address fields of someone that `gone` matches, counting them as there. */
	function leaveOut(ref: string, contactId: string, gone: (value: string) => boolean) {
		const out = fields.filter((f) => f.contactId === contactId && isAddress(f) && gone(f.value));
		if (out.length === 0) return;
		fields = fields.filter((f) => !out.includes(f));
		fieldsAlreadyThere += out.length;
		fieldsLeftOut.set(ref, (fieldsLeftOut.get(ref) ?? 0) + out.length);
	}

	/** The holder's one address, made a home when it is not one yet. */
	function settle(ref: string, holderId: string): Settled {
		// The home an earlier sending made stays the one meant, wherever the holder lives now.
		const homeId = homeIdFor(document.source, ref);
		if (context.hiddenIds.has(homeId)) return { problem: 'idTaken' };
		const made = context.derivedHomes.get(homeId);
		if (made !== undefined) {
			// The address the holder sent became this home, so it is never their own line.
			leaveOut(ref, holderId, () => true);
			return { homeId, value: made };
		}
		const held = context.homesOf.get(holderId) ?? [];
		if (held.length > 1) return { problem: 'homeAmbiguous' };
		if (held.length === 1) return { homeId: held[0].id, value: held[0].value };

		const own = (context.fieldsOf.get(holderId) ?? []).filter(isAddress);
		const sent = fields.filter((f) => f.contactId === holderId && isAddress(f));
		if (own.length + sent.length === 0) return { problem: 'homeNoAddress' };
		if (own.length + sent.length > 1) return { problem: 'homeAmbiguous' };

		const address = own[0] ?? sent[0];
		homes.push({
			id: homeId,
			householdId: context.householdId,
			label: address.label,
			value: address.value,
			meta: address.meta,
			createdBy: context.actorId,
			createdAt: context.now,
			updatedAt: context.now
		});
		if (own.length === 1) droppedFields.push({ contactId: holderId, fieldId: own[0].id });
		else fields = fields.filter((f) => f.id !== sent[0].id);
		residents.push(resident(homeId, holderId));
		return { homeId, value: address.value };
	}

	/** Someone an earlier sending has dealt with stays where they are now: a move out leaves no trace to read. */
	const staysPut = (entry: ApiPerson, contactId: string, homeId: string) =>
		context.people.has(contactId) && (!isExistingPerson(entry) || context.derivedHomes.has(homeId));
	const stayers: { entry: ApiPerson; contactId: string; holder: ApiPerson; holderId: string }[] =
		[];

	document.people.forEach((entry, index) => {
		if (!entry.home) return;
		const path = `people[${index}].home.with`;
		const ref = entry.home.with;
		const holder = entryByRef.get(ref);
		if (!holder) {
			problems.push({ code: 'unknownRef', path, ref });
			return;
		}
		if (ref === entry.ref) {
			problems.push({ code: 'homeSelf', path, ref });
			return;
		}
		if (holder.home) {
			problems.push({ code: 'homeChain', path, ref });
			return;
		}
		const contactId = people.idByRef.get(entry.ref);
		const holderId = people.idByRef.get(ref);
		// Either entry was refused already, for a reason named at its own path.
		if (contactId === undefined || holderId === undefined) return;
		if (staysPut(entry, contactId, homeIdFor(document.source, ref))) {
			stayers.push({ entry, contactId, holder, holderId });
			return;
		}

		let settled = settledByRef.get(ref);
		if (!settled) {
			settled = settle(ref, holderId);
			settledByRef.set(ref, settled);
		}
		if ('problem' in settled) {
			problems.push({ code: settled.problem, path, ref });
			return;
		}

		const { homeId, value } = settled;
		if ((context.homesOf.get(contactId) ?? []).some((h) => h.id === homeId)) {
			residentsAlreadyThere++;
			return;
		}
		residents.push(resident(homeId, contactId));
		for (const own of context.fieldsOf.get(contactId) ?? []) {
			if (isAddress(own) && isSameAddress(own.value, value)) {
				droppedFields.push({ contactId, fieldId: own.id });
			}
		}
		leaveOut(entry.ref, contactId, (sent) => isSameAddress(sent, value));
	});

	// After the movers, so a home they need can still be made of the holder's sent address.
	for (const { entry, contactId, holder, holderId } of stayers) {
		residentsAlreadyThere++;
		const made = context.derivedHomes.get(homeIdFor(document.source, holder.ref));
		const lines = holder.fields.filter(isAddress).map((f) => f.value);
		if (made !== undefined) lines.push(made);
		leaveOut(entry.ref, contactId, (sent) => lines.some((line) => isSameAddress(sent, line)));
		const dealtWith = made !== undefined || !context.homesOf.has(holderId);
		if (dealtWith && context.people.has(holderId)) {
			leaveOut(holder.ref, holderId, () => true);
		}
	}

	const report = people.report.map((p) => {
		const leftOut = fieldsLeftOut.get(p.ref) ?? 0;
		return leftOut === 0 ? p : { ...p, fieldsAdded: p.fieldsAdded - leftOut };
	});
	return {
		fields,
		homes,
		droppedFields,
		residents,
		report,
		fieldsAlreadyThere,
		residentsAlreadyThere
	};
}
