import { foldName } from '../immich/match';

// A ref counts only for someone the member may see whose name fits; else Stella matches the name, and none or several stays open for the member (docs/dev/02 §2.28.3).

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

/** Every way the person can be called, folded: whole names and single ones, and each whole name run together as a mention handle (`@AnnaMuster`) writes it. */
function namesOf(person: NameablePerson): Set<string> {
	const fold = (value: string | null) => (value ? foldName(value) : '');
	const [first, last, nick, former, shown] = [
		fold(person.firstName),
		fold(person.lastName),
		fold(person.nickname),
		fold(person.formerName),
		fold(person.displayName)
	];
	const names = [
		shown,
		first,
		last,
		nick,
		former,
		first && last ? `${first} ${last}` : '',
		nick && last ? `${nick} ${last}` : '',
		first && former ? `${first} ${former}` : '',
		...shown.split(' ')
	].filter(Boolean);
	return new Set([...names, ...names.map((name) => name.replaceAll(' ', ''))]);
}

/** Shortest name a word of the text may begin with and still count, so *Annas* keeps Anna in. */
const MIN_PREFIX_NAME = 3;

/** The single words a person may be called by, folded. */
function wordsOf(person: NameablePerson): Set<string> {
	return new Set([...namesOf(person)].flatMap((name) => name.split(' ')));
}

/**
 * The people the text may mean: those already linked, and those one of whose names a word of the
 * text is or begins with. The prompt carries only them, so a household's whole roster never
 * reaches a slow local model (docs/dev/02 §2.28.3).
 */
export function peopleTheTextMayMean<P extends NameablePerson>(
	people: readonly P[],
	text: string,
	named: readonly string[]
): P[] {
	const words = new Set(foldName(text).split(' ').filter(Boolean));
	const said = (name: string) =>
		words.has(name) ||
		(name.length >= MIN_PREFIX_NAME && [...words].some((word) => word.startsWith(name)));
	return people.filter((person) => named.includes(person.id) || [...wordsOf(person)].some(said));
}

/** Whether `said` is one of the person's names. */
export function isCalled(person: NameablePerson, said: string): boolean {
	const folded = foldName(said);
	return folded !== '' && namesOf(person).has(folded);
}

/** `refs` maps prompt refs to ids; `named` are people already picked in the text, who settle a name that fits several. */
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
