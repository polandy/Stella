import type { PersonContext } from '../people/context';
import { tellApart, type Distinction, type Distinguishable } from '../people/namesakes';
import { createHandleResolver, resolveMentions, type MentionCandidate } from './mentions';

// Asked while writing, the same question the server refuses the text with (docs/dev/02 §2.2.3).

/** A handle in the text that could be several people, and who each of them is. */
export interface UnclearHandle<P> {
	handle: string;
	people: { person: P; line: Distinction | null }[];
}

/** Among `audience`, the people the text may name, each told apart by the pickers' line, `contexts` included. */
export function unclearHandles<P extends MentionCandidate & Distinguishable>(
	stored: string,
	audience: readonly P[],
	contexts: ReadonlyMap<string, PersonContext>
): UnclearHandle<P>[] {
	const { ambiguous } = resolveMentions(stored, createHandleResolver([...audience]));
	return ambiguous.map(({ handle, ids }) => {
		const people = audience.filter((p) => ids.includes(p.id));
		const lines = tellApart(people, contexts);
		return {
			handle,
			people: people.map((person) => ({ person, line: lines.get(person.id) ?? null }))
		};
	});
}
