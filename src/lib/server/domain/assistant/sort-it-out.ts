import type { Viewer } from '../../access/visibility';
import { readAnswer } from '../../../assistant/answer';
import { buildPrompt } from '../../../assistant/prompt';
import { peopleTheTextMayMean, type PersonChoice } from '../../../assistant/people';
import { settleAnswer, type SortedOut } from '../../../assistant/proposals';
import type { ContactDirectoryReads } from '../contacts/directory';
import { AssistantAnswerUnreadableError, type LanguageModel } from './ports';

// *Sort it out* (docs/dev/02 §2.28): nothing is written, the member ticks what to keep and the composer saves it through the ordinary commands (§2.28.5); people come from the access layer.

export interface SortItOutDeps {
	directory: Pick<ContactDirectoryReads, 'listVisibleTo'>;
	model: LanguageModel;
}

export interface SortItOutInput {
	text: string;
	/** Ids the member already linked: mentions, the anchor, the subjects. */
	named: readonly string[];
	/** Today in the household zone, `YYYY-MM-DD`. */
	today: string;
}

const idsOf = (choice: PersonChoice) =>
	choice.status === 'known' ? [choice.id] : choice.candidateIds;

export async function sortItOut(
	deps: SortItOutDeps,
	viewer: Viewer,
	{ text, named, today }: SortItOutInput
): Promise<SortedOut> {
	if (!text.trim()) return { people: [], proposals: [], unread: 0, names: {} };
	const people = await deps.directory.listVisibleTo(viewer);
	// Only the people the text may mean go to the model; the answer is still settled against everyone.
	const prompt = buildPrompt({
		text,
		today,
		people: peopleTheTextMayMean(people, text, named),
		named
	});
	const answer = readAnswer(
		await deps.model.complete({ system: prompt.system, user: prompt.user, schema: prompt.schema }),
		today
	);
	if (!answer) throw new AssistantAnswerUnreadableError();
	const settled = settleAnswer(answer, people, prompt.refs, named);
	const pointedAt = new Set(
		[...settled.people, ...settled.proposals.map((p) => p.person)].flatMap(idsOf)
	);
	const names = Object.fromEntries(
		people.filter((p) => pointedAt.has(p.id)).map((p) => [p.id, p.displayName])
	);
	return { ...settled, unread: answer.unread, names };
}
