import { foldName } from '../immich/match';

/*
 * Who a proposal is about (docs/dev/02 §2.28.3). The model names a person by the short ref the
 * prompt gave it and by the name it read; neither is trusted unchecked. A ref counts only when
 * it is someone the member may see and the name it came with fits them; otherwise Stella matches
 * the name itself, and a name that fits nobody or several stays open for the member to settle.
 * Pure and client-safe.
 */

/** A person the member may see, with the names they can be called by. */
export interface NameablePerson {
	id: string;
	displayName: string;
	firstName: string | null;
	lastName: string | null;
	nickname: string | null;
	formerName: string | null;
}

/** Who a proposal is about: settled, or open with whoever the name could be. */
export type PersonChoice =
	{ status: 'known'; id: string } | { status: 'open'; said: string; candidateIds: string[] };

/** Every way the person can be called, folded: whole names and single ones. */
function namesOf(person: NameablePerson): Set<string> {
	const fold = (value: string | null) => (value ? foldName(value) : '');
	const [first, last, nick, former, shown] = [
		fold(person.firstName),
		fold(person.lastName),
		fold(person.nickname),
		fold(person.formerName),
		fold(person.displayName)
	];
	return new Set(
		[
			shown,
			first,
			last,
			nick,
			former,
			first && last ? `${first} ${last}` : '',
			nick && last ? `${nick} ${last}` : '',
			first && former ? `${first} ${former}` : '',
			...shown.split(' ')
		].filter(Boolean)
	);
}

/** Whether `said` is one of the person's names. */
export function isCalled(person: NameablePerson, said: string): boolean {
	const folded = foldName(said);
	return folded !== '' && namesOf(person).has(folded);
}

/**
 * Who `said` (with the model's `ref`, if any) is. `refs` maps the prompt's refs to ids;
 * `named` are the people the member already picked in the text, who settle a name that
 * fits them among others.
 */
export function resolvePerson(
	people: readonly NameablePerson[],
	refs: ReadonlyMap<string, string>,
	named: readonly string[],
	said: string,
	ref: string | null
): PersonChoice {
	const byRef = ref ? people.find((p) => p.id === refs.get(ref)) : undefined;
	if (byRef && (said.trim() === '' || isCalled(byRef, said)))
		return { status: 'known', id: byRef.id };

	const fits = people.filter((p) => isCalled(p, said));
	if (fits.length === 1) return { status: 'known', id: fits[0].id };
	const picked = fits.filter((p) => named.includes(p.id));
	if (picked.length === 1) return { status: 'known', id: picked[0].id };
	return { status: 'open', said: said.trim(), candidateIds: fits.map((p) => p.id) };
}
