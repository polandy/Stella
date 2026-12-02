import type { Viewer } from '../../access/visibility';
import {
	buildAskPrompt,
	MAX_LOOKUPS_PER_ROUND,
	MAX_ROUNDS,
	readAskStep,
	type Finding,
	type Lookup
} from '../../../assistant/ask-prompt';
import type { AskAnswer } from '../../../assistant/ask-answer';
import { askable } from '../../../assistant/ask-link';
import {
	RecordRefs,
	recordLine,
	sourcesOf,
	withoutRefs,
	type AskRecord
} from '../../../assistant/ask-records';
import type { Locale } from '../../../i18n/locales';
import { AssistantAnswerUnreadableError, type LanguageModel } from './ports';

/*
 * *Ask* (docs/dev/02 §2.28.8): a question in, an answer from the records out. The model only asks
 * for lookups; Stella runs each as the member through the access layer, so it reads nothing the
 * member could not open. Nothing is written, stored or logged — the answer goes back once.
 */

/** The lookups the model may ask for, each read as `viewer`. */
export interface AskLookups {
	person(viewer: Viewer, name: string, today: string): Promise<AskRecord[]>;
	upcoming(viewer: Viewer, days: number, today: string): Promise<AskRecord[]>;
	search(viewer: Viewer, words: string): Promise<AskRecord[]>;
}

export interface AskDeps {
	model: LanguageModel;
	lookups: AskLookups;
}

export interface AskInput {
	question: string;
	/** Today in the household zone, `YYYY-MM-DD`. */
	today: string;
	/** The member's interface language, the one the answer is written in. */
	language: Locale;
}

/** How far ahead *upcoming* looks when the model gives no number, and at most. */
const DEFAULT_DAYS = 30;
const MAX_DAYS = 366;

function daysOf(argument: string): number {
	const days = Number.parseInt(argument, 10);
	return Number.isFinite(days) && days > 0 ? Math.min(days, MAX_DAYS) : DEFAULT_DAYS;
}

/** A lookup as it is run, and said back: *upcoming* with the days it reads. */
const asRun = (lookup: Lookup): Lookup =>
	lookup.tool === 'upcoming' ? { ...lookup, argument: String(daysOf(lookup.argument)) } : lookup;

function run(lookups: AskLookups, viewer: Viewer, lookup: Lookup, today: string) {
	switch (lookup.tool) {
		case 'person':
			return lookups.person(viewer, lookup.argument, today);
		case 'upcoming':
			return lookups.upcoming(viewer, Number(lookup.argument), today);
		case 'search':
			return lookups.search(viewer, lookup.argument);
	}
}

const sameLookup = (a: Lookup, b: Lookup) =>
	a.tool === b.tool && a.argument.toLowerCase() === b.argument.toLowerCase();

export async function ask(
	deps: AskDeps,
	viewer: Viewer,
	{ question, today, language }: AskInput
): Promise<AskAnswer | null> {
	const asked = askable(question);
	if (!asked) return null;
	const refs = new RecordRefs();
	const findings: Finding[] = [];
	let final = false;
	for (let round = 1; round <= MAX_ROUNDS; round++) {
		final ||= round === MAX_ROUNDS;
		const prompt = buildAskPrompt({ question: asked, today, findings, final, language });
		const step = readAskStep(await deps.model.complete(prompt));
		if (!step) throw new AssistantAnswerUnreadableError();
		const fresh: Lookup[] = [];
		for (const lookup of step.lookups.map(asRun)) {
			const had = [...findings.map((done) => done.lookup), ...fresh];
			if (!had.some((seen) => sameLookup(seen, lookup))) fresh.push(lookup);
		}
		fresh.splice(MAX_LOOKUPS_PER_ROUND);
		if (!final && step.lookups.length > 0) {
			// Asking only for what it already has would loop: the next round must answer.
			if (fresh.length === 0) final = true;
			for (const lookup of fresh) {
				const records = await run(deps.lookups, viewer, lookup, today);
				findings.push({ lookup, lines: records.map((r) => recordLine(refs.refOf(r), r)) });
			}
			continue;
		}
		const text = withoutRefs(step.answer);
		if (!text) throw new AssistantAnswerUnreadableError();
		return {
			text,
			sources: sourcesOf(step.sources, refs),
			lookedUp: findings.map((finding) => finding.lookup)
		};
	}
	throw new AssistantAnswerUnreadableError();
}
