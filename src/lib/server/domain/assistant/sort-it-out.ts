import type { Viewer } from '../../access/visibility';
import { readAnswer } from '../../../assistant/answer';
import { buildPrompt } from '../../../assistant/prompt';
import type { PersonChoice } from '../../../assistant/people';
import { settleAnswer, type Settled } from '../../../assistant/proposals';
import type { ContactDirectoryReads } from '../contacts/directory';
import { AssistantAnswerUnreadableError, type LanguageModel } from './ports';

/*
 * *Sort it out* (docs/dev/02 §2.28): the moment's text in, proposals out. Nothing is written —
 * the member ticks what to keep and the composer saves it through the ordinary commands, so
 * the model only ever proposes (§2.28.5). The people it may name are the ones the member may
 * browse, read through the access layer.
 */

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

export interface SortedOut extends Settled {
	/** Suggestions that did not read, so the member learns something was left out. */
	unread: number;
	/** The shown name of everyone the answer points at, settled or as a candidate. */
	names: Record<string, string>;
}

/** The ids a choice points at. */
const idsOf = (choice: PersonChoice) =>
	choice.status === 'known' ? [choice.id] : choice.candidateIds;

export async function sortItOut(
	deps: SortItOutDeps,
	viewer: Viewer,
	{ text, named, today }: SortItOutInput
): Promise<SortedOut> {
	if (!text.trim()) return { people: [], proposals: [], unread: 0, names: {} };
	const people = await deps.directory.listVisibleTo(viewer);
	const prompt = buildPrompt({ text, today, people, named });
	const answer = readAnswer(
		await deps.model.complete({ system: prompt.system, user: prompt.user, schema: prompt.schema })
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
