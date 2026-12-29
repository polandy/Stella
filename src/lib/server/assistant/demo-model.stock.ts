import { playSlowOn } from './demo-model.text';
import { DEMO_NONSENSE_CUE } from './demo-model.uniform';

const MATCHES_MOST = 3;

const blockOf = (user: string, name: 'people' | 'presents') =>
	new RegExp(`<${name}>\\n([\\s\\S]*?)\\n</${name}>`).exec(user)?.[1] ?? '';
const refsIn = (block: string) =>
	[...block.matchAll(/^([PS]\d+): ([^,\n]*)/gm)].map(([, ref, name]) => ({ ref, name }));

/** The stand-in's matches from the gift stock (docs/dev/02 §2.28.18): the first three offered; its failures play only on a cue in what is asked about. */
export function matchesOf(user: string): unknown {
	const [people, presents] = [blockOf(user, 'people'), blockOf(user, 'presents')];
	const subject = user.includes('could S1 suit') ? presents : people;
	playSlowOn(subject);
	if (subject.includes(DEMO_NONSENSE_CUE)) return 'nonsense';
	const german = user.endsWith('in German.');
	return {
		matches: refsIn(people)
			.flatMap((person) => refsIn(presents).map((item) => ({ person, item })))
			.slice(0, MATCHES_MOST)
			.map(({ person, item }) => ({
				person: person.ref,
				item: item.ref,
				reason: german ? `Könnte ${person.name} gefallen.` : `Could suit ${person.name}.`,
				occasion: null
			}))
	};
}
