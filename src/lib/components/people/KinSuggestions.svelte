<script lang="ts">
	import { enhance } from '#lib/forms/enhance.js';
	import { MediaQuery } from 'svelte/reactivity';
	import Button from '#lib/components/ui/Button.svelte';
	import LinkedNames from '#lib/components/people/LinkedNames.svelte';
	import { dayLabel } from '#lib/dates/labels.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { segmentsOf, textOf, type Segment } from '#lib/i18n/linked.js';
	import type { KinVariant } from '#lib/kinship/kinship.js';
	import type { Relation } from '#lib/suggestions/types.js';
	import { ANSWER_ANCHOR_FIELD, answerAnchor, answerKey } from '#lib/relationships/answer-key.js';
	import {
		focusAfterAnswer,
		owesFocus,
		type AnswerControl,
		type FocusNow
	} from '#lib/relationships/answer-focus.js';
	import {
		wasTakenBack,
		type AnswerState,
		type AnsweredClaims
	} from '#lib/relationships/answered.js';
	import { claimSentence } from '#lib/relationships/claim-sentence.js';
	import { RETURN_TO_FIELD } from '#lib/relationships/review-url.js';
	import { TYPE_KEY_FOR_RELATION } from '#lib/relationships/type-keys.js';
	import { LEAVE_MS, leaving } from '#lib/ui/leaving.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { heldAnswer } from '#lib/undo/held-answer.js';

	// Suggestion rows (docs/dev/02 §2.4.1): confirm, dismiss, or neither, which offers the claim again next time; no bulk accept, as a sweep writes a wrong parent across a tree (*Add all* beside it is one `relationship.addMany` with one Undo); works without script; an answer is held for the undo window (§2.23).
	interface Suggestion {
		ruleId: string;
		confidence: 'certain' | 'likely' | 'possible';
		relation: Relation;
		fromId: string;
		toId: string;
		fromName: string;
		toName: string;
		/** Already said in the reader's language and cut into words and people (docs/dev/02 §2.4.1). */
		reason: readonly Segment[];
		/** Who declined this claim and when; null while it stands unanswered. */
		dismissed: { at: number; by: string } | null;
		/** The gender of the person a worked-out claim names; absent on the other claims. */
		variant?: KinVariant;
	}

	interface Props {
		suggestions: readonly Suggestion[];
		/** Carried back so confirming one row keeps the others; the review panel uses `?review` instead. */
		propose?: string | null;
		/** The member behind a dismissal, for the trail on a declined row. */
		nameOfMember?: (id: string) => string | null;
		/** Open where the log is the page's whole purpose (docs/dev/05 §5.5). */
		declinedOpen?: boolean;
		/** A form action resolves against the current URL, so without this an answer would drop the reader's place. */
		returnTo?: string | null;
		/** Shared with the screen so its count falls as rows are answered; optional. */
		answered?: AnsweredClaims;
	}
	let {
		suggestions,
		propose = null,
		nameOfMember = () => null,
		declinedOpen = false,
		returnTo = null,
		answered = $bindable({})
	}: Props = $props();

	const i18n = useI18n();
	const { t } = i18n;

	/** The word for each confidence, kept as a table so the key is never built from a value. */
	const CONFIDENCE_KEY = {
		certain: 'contact.relationships.confidence.certain',
		likely: 'contact.relationships.confidence.likely',
		possible: 'contact.relationships.confidence.possible'
	} as const;

	const removals = useRemovals();
	const reducedMotion = new MediaQuery('prefers-reduced-motion: reduce');

	/** Under `prefers-reduced-motion` the row simply goes; there is nothing to watch leave. */
	const leaveMs = $derived(reducedMotion.current ? 0 : LEAVE_MS);

	const keyOf = (s: Suggestion) => answerKey(s.relation, s.fromId, s.toId);

	// Set only for a keyboard answer, so a row leaving for any other reason never moves focus; once gone, focus goes to the same button of the next row across the `data-kin-scope` (`#lib/relationships/answer-focus.ts`), else its `data-kin-heading`; plain, as nothing renders from it.
	let owed: { key: string; control: AnswerControl } | null = null;

	// Undo happens in the toast, so a claim the store dropped before sending was taken back and returns.
	const takenBack = $derived(
		Object.keys(answered).filter((key) => wasTakenBack(answered[key], removals.isPending(key)))
	);
	// Reads only the derived list, so dropping its keys runs it once more with nothing to drop.
	$effect(() => {
		for (const key of takenBack) {
			delete answered[key];
			if (owed?.key === key) owed = null;
		}
	});

	/** Runs as the row's exit ends, at once under reduced motion, while the row is still in the page. */
	function settleFocus(row: HTMLElement, key: string) {
		if (owed?.key !== key) return;
		const { control } = owed;
		owed = null;
		const scope = row.closest<HTMLElement>('[data-kin-scope]') ?? row.parentElement;
		if (!scope) return;
		// A row on its way out is `inert` for as long as it stays: Svelte marks it so.
		const rows = [...scope.querySelectorAll<HTMLElement>('[data-kin-row]')];
		const active = document.activeElement;
		const focusNow: FocusNow =
			active === null || active === document.body
				? 'nowhere'
				: row.contains(active)
					? 'leaving-row'
					: 'elsewhere';
		const target = focusAfterAnswer(
			rows.map((el) => ({ key: el.dataset.kinRow ?? '', leaving: el.inert })),
			key,
			control,
			focusNow
		);
		if (target === null) return;
		const element =
			target === 'heading'
				? scope.querySelector<HTMLElement>('[data-kin-heading]')
				: rows
						.find((el) => el.dataset.kinRow === target.row)
						?.querySelector<HTMLElement>(`[data-kin-answer="${target.control}"] button`);
		element?.focus();
	}

	// An answered row leaves at once: the undo window is about what reaches the server, not the screen (docs/dev/02 §2.23).
	const standing = $derived(suggestions.filter((s) => s.dismissed === null && !answered[keyOf(s)]));
	const declined = $derived(suggestions.filter((s) => s.dismissed !== null));

	/** Moves an answer along, if it is still one this visit knows about. */
	function mark(key: string, state: AnswerState) {
		const claim = answered[key];
		if (claim) claim.state = state;
	}

	/** The sentence the toast carries while the answer is held. */
	function answerNotice(s: Suggestion, answer: 'accept' | 'decline'): string {
		if (answer === 'decline') return t('contact.relationships.declinedNotice');
		if (s.relation === 'parent') {
			return t('contact.relationships.acceptedParent', { parent: s.fromName, child: s.toName });
		}
		if (s.relation === 'sibling') {
			return t('contact.relationships.acceptedSibling', { one: s.fromName, other: s.toName });
		}
		return t('contact.relationships.acceptedClaim', {
			claim: textOf(sentenceOf(s))
		});
	}

	/** Marked only after the submit was cancelled: marking first unmounts the form before `use:enhance` intercepts, and the browser posts it. */
	function hold(s: Suggestion, answer: 'accept' | 'decline') {
		const key = keyOf(s);
		const submit = heldAnswer(
			{ holder: removals, fetch: (url, init) => window.fetch(url, init) },
			{
				key,
				label: answerNotice(s, answer),
				onSending: () => void mark(key, 'sending'),
				onCommitted: () => void mark(key, 'sent'),
				// A failed send is reported by the store; here the row simply returns to the list.
				onFailed: () => void delete answered[key]
			}
		);
		return (event: Parameters<typeof submit>[0]) => {
			const result = submit(event);
			// `:focus-visible` says a keyboard reader was on it.
			const active = document.activeElement;
			const owes = owesFocus({
				inAnswer: event.formElement.contains(active),
				visible: active?.matches(':focus-visible') ?? false
			});
			owed = owes ? { key, control: answer } : null;
			answered[key] = { answer, state: 'held' };
			return result;
		};
	}

	/** The sentence the claim makes, in the reader's language. */
	const sentenceOf = (s: Suggestion) =>
		claimSentence(
			s.relation,
			{ id: s.fromId, name: s.fromName },
			{ id: s.toId, name: s.toName },
			s.variant
		)(t);

	/** The same sentence cut into words and people, so both names are followable. */
	const claimOf = (s: Suggestion) => segmentsOf(sentenceOf(s));

	/** "declined on 12 September 2026", with the member who declined it when we know them. */
	function declinedWhen(answer: { at: number; by: string }): string {
		const day = dayLabel(i18n, new Date(answer.at).toLocaleDateString('en-CA'));
		const who = nameOfMember(answer.by);
		return who
			? t('contact.relationships.declinedOnBy', { day, who })
			: t('contact.relationships.declinedOn', { day });
	}
</script>

<ul class="flex list-none flex-col gap-2 p-0">
	{#each standing as suggestion (keyOf(suggestion))}
		<li
			class="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1 rounded-md border border-border-subtle bg-card p-2 max-[34rem]:grid-cols-1"
			id={answerAnchor(suggestion.relation, suggestion.fromId, suggestion.toId)}
			data-testid="kin-suggestion"
			data-kin-row={keyOf(suggestion)}
			out:leaving={{ duration: leaveMs }}
			onoutroend={(event) => settleFocus(event.currentTarget, keyOf(suggestion))}
		>
			<span class="min-w-0 text-sm font-medium text-fg">
				<LinkedNames segments={claimOf(suggestion)} />
			</span>
			<!-- Both cells placed explicitly, or the claim is pushed right; an answered row keeps its shape so the page does not move under the next tap. -->
			<span
				class="col-start-2 row-start-1 flex shrink-0 items-center gap-1.5 justify-self-end max-[34rem]:col-start-1 max-[34rem]:row-auto max-[34rem]:justify-self-start"
			>
				<form
					method="POST"
					action="?/addProposedRelationship"
					data-kin-answer="accept"
					use:enhance={hold(suggestion, 'accept')}
				>
					<input type="hidden" name="fromId" value={suggestion.fromId} />
					<input type="hidden" name="toId" value={suggestion.toId} />
					<input type="hidden" name="typeId" value={TYPE_KEY_FOR_RELATION[suggestion.relation]} />
					{#if propose}<input type="hidden" name="propose" value={propose} />{/if}
					{#if returnTo}<input type="hidden" name={RETURN_TO_FIELD} value={returnTo} />{/if}
					<input
						type="hidden"
						name={ANSWER_ANCHOR_FIELD}
						value={answerAnchor(suggestion.relation, suggestion.fromId, suggestion.toId)}
					/>
					<Button variant="primary" size="sm">{t('contact.relationships.accept')}</Button>
				</form>
				<form
					method="POST"
					action="?/dismissSuggestion"
					data-kin-answer="decline"
					use:enhance={hold(suggestion, 'decline')}
				>
					<input type="hidden" name="relation" value={suggestion.relation} />
					<input type="hidden" name="fromId" value={suggestion.fromId} />
					<input type="hidden" name="toId" value={suggestion.toId} />
					{#if returnTo}<input type="hidden" name={RETURN_TO_FIELD} value={returnTo} />{/if}
					<input
						type="hidden"
						name={ANSWER_ANCHOR_FIELD}
						value={answerAnchor(suggestion.relation, suggestion.fromId, suggestion.toId)}
					/>
					<Button variant="danger" size="sm">{t('contact.relationships.decline')}</Button>
				</form>
			</span>
			<span
				class="col-span-full flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-fg-subtle"
			>
				<!-- Confidence as a word in `--fg`, the outline carrying colour, as green and yellow text fell below AA on Latte (docs/dev/05 §5.9). -->
				<span
					class="rounded-full border px-1.5 text-[0.6875rem] font-semibold tracking-wide text-fg"
					class:border-success={suggestion.confidence === 'certain'}
					class:border-warning={suggestion.confidence !== 'certain'}
				>
					{t(CONFIDENCE_KEY[suggestion.confidence])}
				</span>
				<span class="min-w-0"><LinkedNames segments={suggestion.reason} /></span>
			</span>
		</li>
	{/each}
</ul>

<!-- A *no* is never a silent veto: declined claims stay one disclosure away with *Ask again*. -->
{#if declined.length > 0}
	<details class="mt-1" open={declinedOpen} data-testid="kin-declined">
		<summary class="cursor-pointer text-sm text-fg-subtle hover:text-fg">
			{t('contact.relationships.declinedCount', { count: declined.length })}
		</summary>
		<ul class="flex list-none flex-col gap-1.5 border-t border-dashed border-border pt-2">
			{#each declined as suggestion (suggestion.relation + suggestion.fromId + suggestion.toId)}
				<!-- A grid so *Ask again* stays at the row's end. -->
				<li class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 text-sm text-fg-muted">
					<span class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
						<span><LinkedNames segments={claimOf(suggestion)} /></span>
						{#if suggestion.dismissed}
							<span class="text-xs text-fg-subtle">{declinedWhen(suggestion.dismissed)}</span>
						{/if}
					</span>
					<form method="POST" action="?/restoreSuggestion">
						<input type="hidden" name="relation" value={suggestion.relation} />
						<input type="hidden" name="fromId" value={suggestion.fromId} />
						<input type="hidden" name="toId" value={suggestion.toId} />
						{#if returnTo}<input type="hidden" name={RETURN_TO_FIELD} value={returnTo} />{/if}
						<Button variant="ghost" size="sm">{t('contact.relationships.askAgain')}</Button>
					</form>
				</li>
			{/each}
		</ul>
	</details>
{/if}
