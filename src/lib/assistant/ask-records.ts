/*
 * What *Ask* reads (docs/dev/02 §2.28.8): the records a lookup found, each under a short ref the
 * model may cite. The model sees the record's text; the member sees a link Stella builds from the
 * record itself, so a cited ref can point only at something the member was allowed to read in
 * this very run. Pure and client-safe.
 */

import type { ImportantDateKind } from '../dates/kinds';

/** What a record is, which is also the icon its source link carries. */
export const RECORD_KINDS = ['person', 'note', 'gift', 'moment', 'todo', 'plan', 'date'] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

/** One record a lookup found, read as the member may read it. */
export interface AskRecord {
	/** Stable across lookups (`note:<id>`), so a record found twice keeps one ref. */
	key: string;
	kind: RecordKind;
	/** The person it is on. */
	person: string;
	/** What the model reads: the record's words with its facts, in English. */
	text: string;
	/** What the member's source link says: the record's own words, `''` for a date without any. */
	label: string;
	/** A date's kind, which the link names when the date has no words of its own. */
	occasion?: ImportantDateKind;
	/** ISO `YYYY-MM-DD` it is about or due, if any. */
	day: string | null;
	/** Where the source link opens. */
	href: string;
	/** The member's own private entry: its link carries the Private mark. */
	private: boolean;
}

/** A source link under the answer. */
export interface AskSource {
	kind: RecordKind;
	/** The record's own words, cut short; `''` for a date that has none. */
	label: string;
	occasion?: ImportantDateKind;
	person: string;
	href: string;
	private: boolean;
}

/** How long a record's text may run for the model, and a source label for the member. */
const TEXT_LIMIT = 300;
const LABEL_LIMIT = 60;

/** `text` flattened to one line and cut at `limit` characters. */
export function cut(text: string, limit: number): string {
	const line = text.replace(/\s+/g, ' ').trim();
	return line.length > limit ? `${line.slice(0, limit - 1).trimEnd()}…` : line;
}

/** The refs given out so far, by record key; a record found again keeps its ref. */
export class RecordRefs {
	readonly #byKey = new Map<string, string>();
	readonly #byRef = new Map<string, AskRecord>();

	/** The record's ref, given out the first time it is seen. */
	refOf(record: AskRecord): string {
		const known = this.#byKey.get(record.key);
		if (known) return known;
		const ref = `S${this.#byKey.size + 1}`;
		this.#byKey.set(record.key, ref);
		this.#byRef.set(ref, record);
		return ref;
	}

	/** The record a ref was given to in this run, if any. */
	recordOf(ref: string): AskRecord | undefined {
		return this.#byRef.get(
			ref
				.trim()
				.replace(/^\[|\]$/g, '')
				.toUpperCase()
		);
	}
}

/** Text for the prompt with its angle brackets turned harmless, so it cannot close a fence. */
export function fenced(text: string): string {
	return text.replaceAll('<', '‹').replaceAll('>', '›');
}

/** How the model reads one record: `S3 [note · Lea · 2026-03-02]: moved to Bern`. */
export function recordLine(ref: string, record: AskRecord): string {
	const facts = [record.kind, record.person, record.day, record.private ? 'private' : null];
	const head = facts.filter((fact): fact is string => !!fact).join(' · ');
	return fenced(`${ref} [${head}]: ${cut(record.text, TEXT_LIMIT)}`);
}

/**
 * The source links for the refs the model cited: only refs given out in this run count, each
 * once, in the order cited. A ref the model made up is dropped.
 */
export function sourcesOf(cited: readonly string[], refs: RecordRefs): AskSource[] {
	const seen = new Set<string>();
	return cited.flatMap((ref) => {
		const record = refs.recordOf(ref);
		if (!record || seen.has(record.key)) return [];
		seen.add(record.key);
		return [
			{
				kind: record.kind,
				label: cut(record.label, LABEL_LIMIT),
				...(record.occasion ? { occasion: record.occasion } : {}),
				person: record.person,
				href: record.href,
				private: record.private
			}
		];
	});
}

/** The answer's text without the refs a model writes inline (`[S2]`, `(S1, S3)`). */
export function withoutRefs(text: string): string {
	return text
		.replace(/\s*[[(]\s*S\d+(?:\s*,\s*S\d+)*\s*[\])]/gi, '')
		.replace(/[ \t]+([.,;:!?])/g, '$1')
		.trim();
}
