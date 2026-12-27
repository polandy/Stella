// Who a gift command names as giving (docs/dev/02 §2.28.14).

type Person = { contactId: string };

/** The first giver and those beside: the household says so only when the member did. */
export function giversOf(first: Person | null, beside: readonly Person[], withUs = false) {
	const all: (Person | { household: true })[] = [
		...(first ? [first] : []),
		...beside.filter((one) => one.contactId !== first?.contactId),
		...(withUs ? [{ household: true as const }] : [])
	];
	const [giver = null, ...coGivers] = all;
	return { giver, coGivers };
}
