<script lang="ts">
	import { deviceClock } from '#lib/dates/device-clock.svelte.js';
	import FormError from '#lib/components/ui/FormError.svelte';
	import { browser } from '$app/env';
	import { goto, refreshAll } from '$app/navigation';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import CaretList from '#lib/components/ui/CaretList.svelte';
	import DayPill from '#lib/components/ui/DayPill.svelte';
	import FocusDialog from '#lib/components/ui/FocusDialog.svelte';
	import FocusOpen from '#lib/components/ui/FocusOpen.svelte';
	import FocusTop from '#lib/components/ui/FocusTop.svelte';
	import SignButtons from '#lib/components/ui/SignButtons.svelte';
	import { fitToText, keepCaretClear, keepHeadClear } from '#lib/components/ui/caret.js';
	import { browserPage, typeSignInto } from '#lib/components/ui/caret-page.svelte.js';
	import ShareSwitch from '#lib/components/ui/ShareSwitch.svelte';
	import ImmichLibraryPicker from '#lib/components/immich/ImmichLibraryPicker.svelte';
	import CreatePersonPanel from '#lib/components/people/CreatePersonPanel.svelte';
	import ComposerPeopleList from '#lib/components/stream/ComposerPeopleList.svelte';
	import ComposerPhotos from '#lib/components/stream/ComposerPhotos.svelte';
	import ChangeList from '#lib/components/assistant/ChangeList.svelte';
	import AboutQuestion from '#lib/components/stream/AboutQuestion.svelte';
	import ComposerSaveHint from '#lib/components/stream/ComposerSaveHint.svelte';
	import ComposerSortStatus from '#lib/components/stream/ComposerSortStatus.svelte';
	import Spinner from '#lib/components/ui/Spinner.svelte';
	import ComposerSubjects from '#lib/components/stream/ComposerSubjects.svelte';
	import QuickForms from '#lib/components/stream/QuickForms.svelte';
	import TagListbox from '#lib/components/ui/TagListbox.svelte';
	import TagsLine from '#lib/components/ui/TagsLine.svelte';
	import type { KnownTag } from '#lib/hashtags/picker.js';
	import { TagPicker } from '#lib/hashtags/tag-picker.svelte.js';
	import WhichNamesake from '#lib/components/ui/WhichNamesake.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { isNewPersonId } from '#lib/assistant/people.js';
	import {
		isStale,
		momentPeople,
		newPeopleOf,
		unwritten,
		withReviewAnchor,
		suggestionCount
	} from '#lib/assistant/review.js';
	import {
		MAX_SET_ITEMS,
		aloneIn,
		countOf,
		dayOf,
		mergeNamesOf,
		openQuestionsOf,
		previewOf,
		wantsOnlyAPerson,
		savesRowsAlone,
		photosUnkept,
		setCountOf,
		rowsSent,
		setItemsOf,
		wordsOf,
		type PreviewRow
	} from '#lib/assistant/preview.js';
	import {
		Sorter,
		postChangeSet,
		postRemoveMoment
	} from '#lib/components/stream/sort-it-out.svelte.js';
	import type { SetLine } from '#lib/stream/composer-send.js';
	import { askable } from '#lib/assistant/ask-link.js';
	import { waitingOf } from '#lib/assistant/waiting.js';
	import AskAnswer from './AskAnswer.svelte';
	import { AskHeld } from './ask-held.svelte.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { fullDay } from '#lib/assistant/when.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import { usePeopleContext } from '#lib/people/context.svelte.js';
	import { tellApart } from '#lib/people/namesakes.js';
	import { isKnownByMoreThanAFirstName, type TypedName } from '#lib/people/new-person.js';
	import type { MomentDraft } from '#lib/people/story-forms.js';
	import type { SelectablePerson } from '#lib/people/select.js';
	import type { KeptOf } from '#lib/pwa/outbox.js';
	import { reachability } from '#lib/pwa/reachability.svelte.js';
	import { createPanelKey, keyupAsksPicker, textKey } from '#lib/stream/composer-keys.js';
	import { giveBack } from '#lib/stream/given-back.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { deviceDay, writersDay } from '#lib/dates/today.js';
	import {
		composerPeople,
		composerReading,
		draftOf,
		pickerRows
	} from '#lib/stream/composer-reading.js';
	import {
		composerAtOpen,
		type ComposerCandidate,
		type ComposerError,
		type ComposerState,
		type Creating
	} from '#lib/stream/composer-state.js';
	import { subjectsUnfit, type HomeMembers } from '#lib/stream/composer-subjects.js';
	import { ComposerController, type SavedDraft } from '#lib/stream/composer.svelte.js';
	import { postUndoChangeSet } from '#lib/undo/undo-change-set.svelte.js';
	import { sayMoment } from '#lib/undo/moment-toast.svelte.js';
	import { leftComposer, type LeftComposer } from '#lib/stream/left-composer.js';
	import { onMount, tick, untrack } from 'svelte';
	import { ulid } from 'ulid';

	// "What happened?" (docs/dev/02 §2.22.1): posts natively; with script a named outbox command, kept on the device out of reach, and a lost answer's resend is recognised (ADR-076); picks save as id tokens; with an `anchor` it saves in place on that person's page; the preview's ticked rows after *Continue* are applied as one change set, then the moment is saved.

	interface Props {
		/** People the author may see; the picker narrows to the moment's audience itself. */
		candidates: ComposerCandidate[];
		me: { id: string; name: string; avatarPhotoId?: string | null };
		today: string;
		error?: string | null;
		/** Body to start from: after a failed submit, or a person to write about, as stored. */
		draft?: string | null;
		autofocus?: boolean;
		/** A moment kept on this device, open for editing before it is sent. */
		editing?: KeptOf<'moment.capture'> | null;
		/** The edit was saved or abandoned. */
		onEditDone?: () => void;
		/** A moment was kept on this device for later. */
		onKept?: () => void;
		/** The person whose page this is: the moment lands in their journal without an `@`. */
		anchor?: SelectablePerson | null;
		/** A draft to start from, as `onDraft` or `onCancel` handed it over. */
		held?: MomentDraft | null;
		/** The composer as it was left, reopened on *Back*; it wins over any other start. */
		left?: LeftComposer | null;
		/** The composer has started from `left`. */
		onStarted?: () => void;
		/** A short form saved a gift idea or a to-do; without it the page's data is only reloaded. */
		onFormSaved?: () => Promise<void>;
		/** Stella took the moment; without it the composer goes back to the stream. */
		onSaved?: () => void;
		/** *Undo* took the save back: the draft to go on with; without it Home's composer gets it. */
		onTakenBack?: (draft: ComposerState) => Promise<void>;
		/** Cancel or Esc, with what was typed; without it the composer has no Cancel. */
		onCancel?: (draft: MomentDraft) => void;
		/** What is typed, as it changes. */
		onDraft?: (draft: MomentDraft) => void;
		/** The tags the author can see, for the `#` list. */
		tags?: readonly KnownTag[];
		/** Immich is on the instance: the photo button offers *From Immich* (docs/dev/02 §2.24.9). */
		immichLibrary?: boolean;
		/** The households the author can see, offered in one tap beside the moment's person. */
		homes?: readonly HomeMembers[];
		/** The household's model answers: the primary is *Continue*, beside it *Save as a moment* (docs/dev/02 §2.28). */
		assistant?: boolean;
		/** What *Ask* holds, kept by the page; without it a question is asked and forgotten with the composer. */
		ask?: AskHeld | null;
		/** The time limit of one answer, as the household set it, for the status line. */
		assistantSeconds?: number;
		/** A phone's sheet: the proposals take the field's place rather than following it. */
		stepped?: boolean;
	}
	let {
		candidates,
		me,
		today,
		error = null,
		draft = null,
		autofocus = false,
		editing = null,
		onEditDone,
		onKept,
		anchor = null,
		held = null,
		left = null,
		onStarted,
		onFormSaved,
		onSaved,
		onTakenBack,
		onCancel,
		onDraft,
		tags = [],
		immichLibrary = false,
		homes = [],
		assistant = false,
		ask = null,
		assistantSeconds = 60,
		stepped = false
	}: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();
	const uid = $props.id();
	const errorId = `${uid}-error`;
	const listboxId = `${uid}-people`;
	const optionId = (i: number) => `${uid}-person-${i}`;
	const tagListId = `${uid}-tags`;
	const tagOptionId = (i: number) => `${uid}-tag-${i}`;
	const tagPicker = new TagPicker(() => tags);
	// A short form stands in the field's place, which stays mounted with its text.
	let quickForm = $state<'gift' | 'todo' | 'person' | null>(null);
	let typedName = $state<TypedName | null>(null);
	const quickPeople = $derived(
		(anchor && !candidates.some((c) => c.id === anchor.id)
			? [anchor, ...candidates]
			: candidates
		).map((c) => ({ nickname: null, description: null, ...c }))
	);

	// svelte-ignore state_referenced_locally -- the toast outlives the composer, so it keeps what it needs
	const takenBack =
		onTakenBack ?? ((undone: ComposerState) => giveBack(me.id, undone, () => goto('/?compose')));
	const tell = (what: 'saved' | 'keptOffline', saved: SavedDraft) =>
		sayMoment({ removals, t }, { what, setId: saved.changeSetId, ...saved }, () =>
			takenBack(saved.draft)
		);

	// The transitions are `composer-state.ts`; `composer.svelte.ts` carries out their commands.
	// svelte-ignore state_referenced_locally -- the kept moment is only a starting value on purpose
	const kept = editing?.command.payload ?? null;
	const controller = new ComposerController(
		untrack(
			() =>
				left?.state ??
				composerAtOpen({
					candidates,
					// Plain objects: the payload is kept in IndexedDB, which cannot clone a state proxy.
					kept: $state.snapshot(kept),
					held: $state.snapshot(held),
					draft,
					anchorId: anchor?.id ?? null,
					commandId: ulid()
				})
		),
		{
			async focusText(caret) {
				await tick();
				textarea?.focus();
				if (caret !== null) textarea?.setSelectionRange(caret, caret);
				showCaret();
			},
			async focusCreate() {
				clearTimeout(closingPicker);
				await tick();
				createFirstName?.focus();
			},
			async backToStream(href, saved) {
				await goto(href, { refreshAll: true });
				// The sheet is gone and the moment somewhere in the stream: point to it (§2.22.1).
				tell('saved', saved);
			},
			savesInPlace: () => onSaved !== undefined,
			onSaved(saved) {
				onSaved?.();
				tell('saved', saved);
			},
			applySet: postChangeSet,
			undoSet: postUndoChangeSet,
			setApplied: () => sorter.reset(),
			setUnwritten(rows) {
				if (sorter.review) sorter.review = unwritten(sorter.review, rows);
				sorter.onSuggestions = stepped;
				// Somebody added meanwhile has to be among those the question can name.
				if (rows.stale.some(({ key }) => isNewPersonId(key))) void refreshAll();
			},
			async onSetSaved(href) {
				// Going anywhere closes a phone's sheet, and the list with its undo.
				if (href && !stepped) await goto(href, { refreshAll: true });
				else await refreshAll();
			},
			// Sent at once: held back, it would also take a moment saved in the meantime.
			async removeMoment(entryId, contactId, written) {
				const outcome = await postRemoveMoment(entryId, contactId, written);
				if (outcome === 'removed') {
					removals.notify(t('story.entryRemoved'));
					await refreshAll();
				}
				return outcome;
			},
			keptDiscarded(gone) {
				if (!gone) removals.notify(t('assistant.momentOnItsWay'));
			},
			onKept(saved) {
				onKept?.();
				tell('keptOffline', saved);
			},
			onEditDone: () => onEditDone?.(),
			onCancel: (held) => onCancel?.(held)
		},
		untrack(() => left?.undo ?? null)
	);
	const ui = $derived(controller.state);
	const dispatch = controller.dispatch;
	const body = $derived(ui.body);
	const picks = $derived(ui.picks);
	const newPeople = $derived(ui.newPeople);
	const visibility = $derived(ui.visibility);
	const anchorId = $derived(ui.anchorId);
	const subjectIds = $derived(ui.subjectIds);
	const fresh = $derived(ui.fresh);
	const photoCount = $derived(ui.photos.length + ui.immichTokens.length);
	// *From Immich* opens on the day the day field says now (docs/dev/02 §2.24.9).
	let libraryOpen = $state(false);
	let libraryDay = $state('');
	function dayChosen(): string {
		const entryDate = composer ? new FormData(composer).get('entryDate') : null;
		return typeof entryDate === 'string' && entryDate !== '' ? entryDate : day;
	}
	function openLibrary() {
		libraryDay = dayChosen();
		libraryOpen = true;
	}
	const active = $derived(ui.active);
	const selected = $derived(ui.highlighted);
	const creating = $derived(ui.creating);
	const sending = $derived(ui.sending);
	const saving = $derived(sending !== null);
	const localError = $derived(errorText(ui.error));

	const anchorPerson = $derived(anchor ?? candidates.find((c) => c.id === anchorId) ?? null);
	/** Set by the field's focus only: a button of the bar brings no line. */
	let inUse = $state(false);
	onMount(() => {
		inUse = document.activeElement === textarea;
	});
	/** A click or a Tab elsewhere ends it, not a blur: Safari's buttons take no focus. */
	function outside(path: (EventTarget | null)[]) {
		if (composer && !path.includes(composer)) inUse = false;
	}

	const day = $derived(writersDay(today, browser ? deviceDay() : null));
	const startDay = $derived(ui.startDay ?? kept?.entryDate ?? day);
	let textarea: HTMLTextAreaElement | undefined = $state();
	let composer: HTMLFormElement | undefined = $state();
	let bar: HTMLElement | undefined = $state();
	/** The suggestions, the saved list or an answer. */
	let below: HTMLElement | undefined = $state();
	/** The way between text and suggestions in a phone's sheet, which sticks to the top. */
	let stepRow: HTMLElement | undefined = $state();
	let focus: ReturnType<typeof FocusDialog> | undefined = $state();
	let isFull = $state(false);

	// It grows with its text; again when its width changes, which wraps the text anew, and none while it is hidden.
	let width = $state(0);
	$effect(() => {
		void body;
		if (textarea && width) fitToText(textarea, browserPage);
	});

	// In Focus the bar stands under what scrolls, else it sticks over it.
	const stuckBar = () => (isFull ? undefined : bar);
	const showCaret = () =>
		textarea && showText && keepCaretClear(textarea, stuckBar(), browserPage, stepRow);
	/** So little height in Focus, as on a phone on its side with its keyboard up, that the bar takes one row. */
	const LOW_PX = 272;
	let height = $state(0);
	const isLow = $derived(isFull && height > 0 && height < LOW_PX);

	/** The cursor back in the text where it was, once the form was laid out anew around it. */
	function resumeText() {
		clearTimeout(closingPicker);
		tagPicker.close();
		void dispatch({ type: 'pickerClosed' });
		if (creating) return createFirstName?.focus();
		// A phone's sheet shows the suggestions in its place.
		if (!textarea || !showText) return;
		fitToText(textarea, browserPage);
		textarea.focus({ preventScroll: true });
		showCaret();
	}

	/** Back in the page as a save goes through; the cursor returns only if it was in the text, as a phone would else bring its keyboard up. */
	function leaveFocus() {
		if (!isFull) return;
		const wasInText = document.activeElement === textarea;
		focus?.leaveNow();
		if (!wasInText) textarea?.blur();
	}

	/** What *Continue* brought may start below a long text. */
	async function showBelow() {
		await tick();
		if (below) keepHeadClear(below, stuckBar(), browserPage, stepRow);
	}

	/** The Tab key may lead to a control under the bar or the row on top, which the browser takes for visible. */
	function showFocused({ target }: FocusEvent) {
		if (!(target instanceof HTMLElement) || target === textarea || stepRow?.contains(target))
			return;
		if (target.matches(':focus-visible')) keepHeadClear(target, stuckBar(), browserPage, stepRow);
	}

	/** A saved text takes its height with it: the page may stand far below the form then. */
	async function showSaved() {
		// Not at once: leaving Focus flushes, which an effect may not.
		await tick();
		leaveFocus();
		if (composer) keepHeadClear(composer, undefined, browserPage);
		if (ui.result) await showBelow();
	}

	const people = $derived(
		composerPeople({ pageAnchorId: ui.pageAnchorId, visibility, newPeople }, candidates)
	);
	const audience = $derived(people.audience);
	const createdIds = $derived(new Set(people.created.map((c) => c.id)));
	const known = $derived(people.known);
	const rows = $derived(pickerRows(active, known));
	const listOpen = $derived(active !== null && rows.length > 0);
	// The second line counts everyone the list could offer, not only what the query left.
	const peopleContext = usePeopleContext();
	const namesakes = $derived(tellApart(audience, peopleContext()));
	const reading = $derived(
		composerReading(
			{
				body,
				picks,
				anchorId,
				subjectIds,
				sending,
				photos: ui.photos,
				immichTokens: ui.immichTokens
			},
			known,
			peopleContext(),
			subjectsUnfit(
				anchorId && !anchor ? [anchorId, ...subjectIds] : subjectIds,
				visibility,
				candidates
			)
		)
	);
	// Without a chosen chip the moment is the first @'s (§2.20.3).
	const subjectsAnchor = $derived(
		anchorPerson ?? candidates.find((c) => c.id === reading.referenced[0]?.id) ?? null
	);
	const unclear = $derived(reading.unclear);
	const chosenPerson = $derived(
		anchor
			? null
			: (anchorPerson ??
					(reading.referenced.length === 0
						? (candidates.find((c) => c.id === subjectIds[0]) ?? null)
						: null))
	);
	/** Beside an @ that already anchors the moment, a chip only adds; else it may anchor. */
	function addAbout(ids: string[]) {
		const first = reading.referenced[0]?.id;
		if (!anchorId && first) void dispatch({ type: 'subjectsAdded', ids, anchorId: first });
		else for (const id of ids) void dispatch({ type: 'aboutChosen', id });
	}

	const sorter = new Sorter(untrack(() => left));
	// svelte-ignore state_referenced_locally -- the page's holder is kept for the composer's life
	const asks = ask ?? new AskHeld();
	const asker = $derived(asks.asker);
	onMount(() => onStarted?.());
	/** What the next composer starts from; on *Back* (not `remount`) a kept moment's edit is left to the device. */
	export const leaving = (remount = false): LeftComposer | null => {
		if (editing && !remount) return null;
		// A day nobody picked stays unset, so it moves on past midnight.
		const picked = dayChosen() === startDay ? null : dayChosen();
		const undo = remount ? controller.undo : null;
		return leftComposer(ui, { day: picked, review, onSuggestions: sorter.onSuggestions, undo });
	};
	let underWay: Promise<unknown> = Promise.resolve();
	const track = (step: Promise<void>) => (underWay = Promise.allSettled([underWay, step]));
	/** Once no save or undo is on its way, and the page has been told of it. */
	export const settled = async (): Promise<void> => void (await underWay);
	// A composer that goes away mid-wait leaves no request or ticker behind.
	$effect(() => () => sorter.cancel());
	// A page-held *Ask* outlives the remount at 48rem (§2.22.1); only the composer's own one stops.
	$effect(() => () => {
		if (!ask) untrack(() => asker).cancel();
	});
	const review = $derived(sorter.review);
	// Proposals for a text the field no longer says are shown, greyed, but never filed.
	const stale = $derived(review !== null && isStale(review, body));
	const taking = $derived(review !== null && !stale && !editing ? review : null);
	const momentAt = $derived({
		anchorId,
		referenced: reading.referenced.map((c) => c.id),
		subjectIds,
		locale: i18n.locale,
		visibility,
		allowed: (id: string) => audience.some((c) => c.id === id)
	});
	const preview = $derived(review ? previewOf(review, { ...momentAt, photos: photoCount }) : null);
	const momentSaved = $derived(
		preview?.some((row) => row.action === 'moment' && row.ticked && !row.blockedBy) ?? false
	);
	const takenPeople = $derived(taking ? momentPeople(taking, momentAt) : null);
	// Null while Save files the moment alone, as it does without a preview.
	const count = $derived(taking && preview ? countOf(preview) : null);
	/** The ticked delete or merge, which Save names. */
	const alone = $derived(taking && preview ? aloneIn(preview) : null);
	const aloneLabel = $derived.by(() => {
		if (!alone) return null;
		const merged = mergeNamesOf(alone);
		return merged
			? t('assistant.mergeInto', { name: merged.goes, into: merged.stays })
			: t('assistant.deleteForGood', { name: lineOf(alone).name ?? '' });
	});
	const questions = $derived(taking && preview ? openQuestionsOf(preview) : 0);
	// Rows filed without the moment need no person for it.
	const rowsAlone = $derived(taking && preview ? savesRowsAlone(preview, photoCount) : false);
	const saveReading = $derived(
		withReviewAnchor(
			reading,
			(takenPeople?.anchorId ?? (ui.people?.body === body ? ui.people.anchorId : null)) !== null ||
				rowsAlone
		)
	);
	const setCount = $derived(taking && preview ? setCountOf(preview) : 0);
	const tooMany = $derived(setCount > MAX_SET_ITEMS);
	// A change set is applied while Stella answers; nothing of it waits on the device.
	const offline = $derived(setCount > 0 && !reachability.reachable);
	const undoing = $derived(ui.result?.status === 'undoing');
	// Nothing is ticked only because the moment has nobody: Save asks.
	const asksInPreview = $derived(taking !== null && preview !== null && wantsOnlyAPerson(preview));
	const photosWait = $derived(taking && preview ? photosUnkept(preview, photoCount) : false);
	const sendable = $derived(
		(count !== 0 || asksInPreview) && !photosWait && !tooMany && !offline && !undoing
	);
	const canSave = $derived(saveReading.canSave && sendable);
	const saveLabel = $derived.by(() => {
		if (offline) return t('assistant.needsConnection');
		if (!reachability.reachable) return t('composer.saveForLater');
		if (count === 0 && !asksInPreview) return t('assistant.nothingTicked');
		return aloneLabel ?? (count ? t('assistant.saveItems', { count }) : t('common.save'));
	});
	// With only the person missing Save is pressable and asks for them.
	const canPress = $derived((saveReading.canSave || saveReading.asksAbout) && sendable);
	const showProposals = $derived(review !== null && (!stepped || sorter.onSuggestions));
	const showText = $derived(!stepped || !sorter.onSuggestions || review === null);
	const sortable = $derived(body.trim() !== '' && !saving);
	const busy = $derived(sorter.reading || asker.reading);
	// Where Continue is the primary button: the text is not yet read, or the reading went stale.
	const continuing = $derived(assistant && !editing && taking === null);
	const canContinue = $derived(sortable && reachability.reachable && !busy);
	const waiting = $derived(
		waitingOf(asker.reading ? asker.elapsed : sorter.elapsed, assistantSeconds)
	);
	const statusError = $derived(
		asker.error !== null
			? asker.error || t('assistant.ask.failed')
			: sorter.error !== null
				? sorter.error || t('assistant.error.failed')
				: null
	);

	/** Reads the text; a question goes on to Ask, anything else to the preview. */
	async function continueWith() {
		if (!canContinue) return;
		const text = body;
		asker.close();
		const named = [
			...reading.referenced.map((c) => c.id),
			...(anchorId ? [anchorId] : []),
			...subjectIds
		];
		if ((await sorter.run(text, [...new Set(named)], stepped)) === 'ask') askIt(text);
		else if (sorter.review) await showBelow();
	}

	/** Asks the text as a question, leaving the field as it is. */
	function askIt(text = body) {
		if (!reachability.reachable || asker.reading || !askable(text)) return;
		// A reading still in flight would bring the preview back beside the answer.
		sorter.reset();
		void asker.run(askable(text)).then(() => asker.answer && showBelow());
	}

	function cancelWaiting() {
		sorter.cancel();
		asker.cancel();
	}

	// A question from the palette or a link fills the field and is answered already.
	$effect(() => {
		const question = asks.question;
		if (!question) return;
		asks.question = '';
		untrack(() => sorter.reset());
		void dispatch({ type: 'typed', text: question, caret: question.length });
	});

	/** A row without words is named by its day, as a birthday is. */
	function valueOf(row: PreviewRow): string | null {
		// The new person's line already names them.
		if (row.action === 'contact.add') return null;
		const words = wordsOf(row);
		if (words) return words;
		const day = dayOf(row);
		if (/^\d{4}-\d{2}-\d{2}$/.test(day)) return fullDay(i18n, day);
		return /^--\d{2}-\d{2}$/.test(day) ? dayLabel(i18n, day) : day || null;
	}

	function lineOf(row: PreviewRow): SetLine {
		const merged = mergeNamesOf(row);
		if (merged)
			return { action: row.action, changes: false, name: merged.goes, value: merged.stays };
		const id = row.person?.choice.status === 'known' ? row.person.choice.id : null;
		const added = taking ? newPeopleOf(taking).find((one) => one.key === id) : undefined;
		return {
			action: row.action,
			changes: row.fields.some((field) => field.before !== null),
			name: added
				? `${added.firstName} ${added.lastName}`.trim()
				: id
					? (review?.sorted.names[id] ?? candidates.find((c) => c.id === id)?.displayName ?? null)
					: null,
			value: valueOf(row)
		};
	}

	/** What Save brings from the suggestions: the moment's people and the ticked rows as one set. */
	function extrasOf() {
		if (!taking || !takenPeople || !preview) return undefined;
		const items = setItemsOf(taking, preview, {
			visibility,
			issuedAt: deviceClock.now(),
			newId: ulid
		});
		const lines = rowsSent(items, preview).map(lineOf);
		if (momentSaved) lines.push({ action: 'moment', changes: false, name: null, value: null });
		return {
			...takenPeople,
			moment: momentSaved,
			set: {
				id: ulid(),
				items: items.map(({ command, expect, as }) => ({ command, expect, ...(as && { as }) })),
				keys: items.map((item) => item.key),
				lines,
				review: taking
			}
		};
	}

	function editAgain() {
		const saved = ui.result?.review ?? null;
		void dispatch({ type: 'resultDismissed' });
		sorter.review = saved;
		sorter.onSuggestions = stepped;
	}

	// A saved or kept moment starts the field afresh, and its proposals and answer go with the old text.
	$effect(() => {
		if (fresh > 0)
			untrack(() => {
				sorter.reset();
				asker.close();
				void showSaved();
			});
	});

	const ERRORS = {
		couldNotKeep: 'composer.couldNotKeep',
		alreadySending: 'composer.alreadySending',
		saveFailed: 'composer.saveFailed'
	} as const;
	function errorText(error: ComposerError | null): string | null {
		if (!error) return null;
		return error.kind === 'refused' ? error.reason : t(ERRORS[error.kind]);
	}

	// Coming back cancels the pending close, or a post-save focus return would shut the picker under the next moment's typing.
	let closingPicker: ReturnType<typeof setTimeout> | undefined;
	function closePickerSoon() {
		closingPicker = setTimeout(() => {
			tagPicker.close();
			void dispatch({ type: 'pickerClosed' });
		}, 120);
	}

	function onInput(event: Event) {
		const field = event.currentTarget as HTMLTextAreaElement;
		clearTimeout(closingPicker);
		void dispatch({ type: 'typed', text: field.value, caret: field.selectionStart });
		tagPicker.follow(field.value, field.selectionStart);
		// Once the field has grown.
		void tick().then(showCaret);
	}

	function onKeyup(event: KeyboardEvent) {
		if (!keyupAsksPicker(event.key, listOpen || tagPicker.open)) return;
		refreshPicker();
		showCaret();
	}

	function refreshPicker() {
		clearTimeout(closingPicker);
		if (!textarea) return;
		void dispatch({ type: 'caretMoved', caret: textarea.selectionStart });
		tagPicker.follow(textarea.value, textarea.selectionStart);
	}

	function typeSign(sign: '@' | '#') {
		if (textarea && !typeSignInto(textarea, sign)) refreshPicker();
	}

	async function chooseTag(index: number) {
		if (!textarea) return;
		const r = tagPicker.choose(textarea.value, textarea.selectionStart, index);
		if (!r) return;
		await dispatch({ type: 'typed', text: r.text, caret: r.caret });
		await tick();
		textarea.focus();
		textarea.setSelectionRange(r.caret, r.caret);
		showCaret();
	}

	function choose(index: number) {
		const row = rows[index];
		if (!row || !textarea) return;
		void dispatch({ type: 'rowChosen', row, caret: textarea.selectionStart, audience });
	}

	let createFirstName: HTMLInputElement | undefined = $state();
	const addCreated = () => void dispatch({ type: 'createAdded', key: ulid() });
	const cancelCreate = () => void dispatch({ type: 'createCancelled' });
	const editCreating = (field: keyof Omit<Creating, 'at' | 'caret'>, value: string) =>
		void dispatch({ type: 'createEdited', field, value });

	function onCreateKeydown(event: KeyboardEvent) {
		const key = createPanelKey(event.key);
		if (!key) return;
		event.preventDefault();
		if (key === 'add') addCreated();
		else cancelCreate();
	}

	function onKeydown(event: KeyboardEvent) {
		if (tagPicker.key(event, (i) => void chooseTag(i))) return;
		const key = textKey(
			{ key: event.key, mod: event.metaKey || event.ctrlKey },
			{
				listOpen,
				// In Focus Escape leads back to the page, which discards nothing.
				cancellable: onCancel !== undefined && !isFull,
				canSave: continuing ? canContinue : canPress
			}
		);
		if (!key) return;
		if (key.consumed) event.preventDefault();
		switch (key.intent) {
			case 'next':
				return void dispatch({ type: 'highlightMoved', by: 1, rows: rows.length });
			case 'previous':
				return void dispatch({ type: 'highlightMoved', by: -1, rows: rows.length });
			case 'choose':
				return choose(selected);
			case 'closePicker':
				return void dispatch({ type: 'pickerClosed' });
			case 'cancel':
				return cancel();
			case 'save':
				if (continuing) return void continueWith();
				return (event.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
		}
	}

	const cancel = () => void dispatch({ type: 'cancelled', nextCommandId: ulid() });

	// Picks change only with the text, so the text and the chips say when the draft has changed.
	$effect(() => {
		if (!onDraft) return;
		onDraft(
			draftOf({
				body,
				visibility,
				newPeople,
				anchorId,
				pageAnchorId: ui.pageAnchorId,
				subjectIds,
				picks: untrack(() => picks),
				planId: untrack(() => ui.planId),
				startDay: untrack(() => ui.startDay)
			})
		);
	});

	/** *Who is it about?* is open, to hand the focus back to what was pressed. */
	let asking = $state<{ from: HTMLElement | null } | null>(null);
	async function closeQuestion() {
		const from = asking?.from;
		asking = null;
		await tick();
		(from ?? composer?.querySelector<HTMLElement>('[data-testid="composer-save"]'))?.focus();
	}
	async function chooseAbout(id: string) {
		asking = null;
		addAbout([id]);
		await tick();
		// A private person in a shared moment holds it back, under the usual hint.
		if (canSave) composer?.requestSubmit();
	}
	function addNewAbout(name: TypedName) {
		asking = null;
		leaveFocus();
		typedName = name;
		quickForm = 'person';
	}

	async function onSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (saveReading.asksAbout) {
			asking = { from: event.submitter };
			return;
		}
		const data = new FormData(event.currentTarget as HTMLFormElement);
		let failed = false;
		try {
			await dispatch({
				type: 'submitted',
				entryDate: String(data.get('entryDate') ?? day),
				editing: editing?.command.id ?? null,
				extras: extrasOf(),
				namesNobody: reading.referenced.length === 0
			});
		} catch {
			failed = true;
		}
		void dispatch({ type: 'settled', failed });
	}

	$effect(() => {
		if (autofocus) textarea?.focus();
	});
</script>

<svelte:window
	onclick={(event) => outside(event.composedPath())}
	onkeyup={(event) => {
		if (event.key === 'Tab') outside([document.activeElement?.closest('form') ?? null]);
	}}
/>

{#snippet share()}
	<ShareSwitch
		shared={visibility === 'shared'}
		onchange={(shared) =>
			dispatch({ type: 'visibilitySet', visibility: shared ? 'shared' : 'private' })}
	/>
{/snippet}
{#snippet hints()}
	<ComposerSaveHint
		reading={saveReading}
		anchored={anchor !== null}
		chosen={chosenPerson}
		terse={isLow}
	/>
	{#if questions > 0}
		<span class="text-xs text-fg-muted" data-testid="open-questions">
			{t('assistant.questionsOpen', { count: questions })}
		</span>
	{/if}
	{#if photosWait}
		<div class="order-last flex w-full flex-wrap items-center gap-x-2">
			<span class="text-xs text-fg-muted" role="status" data-testid="photos-unkept">
				{t('assistant.moment.photosUnkept')}
			</span>
			<Button
				variant="ghost"
				size="sm"
				type="button"
				onclick={() => dispatch({ type: 'photosRemoved' })}
			>
				{t('assistant.moment.removePhotos')}
			</Button>
		</div>
	{/if}
	{#if tooMany}
		<span class="text-xs text-danger" role="status" data-testid="too-many-rows">
			{t('assistant.tooMany', { count: setCount, max: MAX_SET_ITEMS })}
		</span>
	{/if}
{/snippet}
{#snippet saveAsMoment()}
	{#if continuing && !asker.answer}
		<Button variant="ghost" type="submit" disabled={!canPress} data-testid="composer-save">
			{t('assistant.saveMoment')}
		</Button>
	{/if}
{/snippet}
{#snippet primary()}
	{#if continuing}
		<Button
			variant="primary"
			type="button"
			disabled={!busy && !(sortable && reachability.reachable)}
			onclick={continueWith}
			aria-busy={busy}
			aria-disabled={busy}
			data-testid="sort-it-out"
		>
			<!-- Busy, it stays at full strength and sends nothing more: the run ignores a second tap. -->
			{#if busy}<Spinner />{:else}<Icon name="sparkle" size={16} />{/if}
			{reachability.reachable ? t('assistant.continue') : t('assistant.needsConnection')}
			<!-- A keyboard's shortcut; a touch screen has no keys to press (docs/dev/05 §5.7). -->
			<kbd
				class="rounded border border-primary-fg/40 px-1 text-xs font-medium opacity-75 pointer-coarse:hidden"
			>
				⌘⏎
			</kbd>
		</Button>
	{:else}
		<Button
			variant={alone ? 'secondary' : 'primary'}
			disabled={!canPress}
			class="min-w-0"
			data-testid="composer-save"
		>
			<!-- A person's name may be longer than a phone is wide. -->
			<span class="min-w-0 wrap-anywhere whitespace-normal {alone ? 'text-danger' : ''}">
				{#if isFull}
					<!-- Both labels in one place: the button keeps the wider one's width. -->
					<span class="grid justify-items-center">
						<span class="[grid-area:1/1] {saving ? 'invisible' : ''}">{saveLabel}</span>
						<span class="[grid-area:1/1] {saving ? '' : 'invisible'}">{t('common.saving')}</span>
					</span>
				{:else}
					{saving ? t('common.saving') : saveLabel}
				{/if}
			</span>
			<!-- A keyboard's shortcut; a touch screen has no keys to press (docs/dev/05 §5.7). -->
			<kbd
				class="rounded border border-current/40 px-1 text-xs font-medium opacity-75 pointer-coarse:hidden"
			>
				⌘⏎
			</kbd>
		</Button>
	{/if}
{/snippet}

<FocusDialog
	bind:this={focus}
	bind:isFull
	label={t('journal.focus.open')}
	onswitched={resumeText}
	onfitted={() => document.activeElement === textarea && showCaret()}
>
	<form
		method="POST"
		action="/?/capture"
		enctype="multipart/form-data"
		onsubmit={(event) => void track(onSubmit(event))}
		bind:this={composer}
		bind:clientHeight={height}
		class="relative {quickForm ? 'hidden' : 'flex'} flex-col bg-card {isFull
			? 'h-full'
			: 'rounded-app shadow-card transition-shadow focus-within:ring-2 focus-within:ring-primary/40 has-[[data-moment-body]:focus-visible]:ring-focus-ring'}"
	>
		{#if isFull}
			<FocusTop onleave={() => (isFull = false)}>{@render primary()}</FocusTop>
		{/if}
		<!-- Boxes around the field only where it is laid out for the window: it is never drawn anew. -->
		<div class={isFull ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain px-1' : 'contents'}>
			<div class={isFull ? 'mx-auto w-full max-w-[37.5rem]' : 'contents'} onfocusin={showFocused}>
				<!-- One row for whom it is about and *Focus*, so the people arriving with the cursor move nothing. -->
				<div
					class="gap-2 px-3 {showText && !isFull
						? 'grid grid-cols-[minmax(0,1fr)_auto] pb-1'
						: 'flex flex-col'}"
				>
					{#if subjectsAnchor || subjectIds.length > 0 || body.trim() || inUse}
						<ComposerSubjects
							anchor={subjectsAnchor}
							anchorChosen={!anchor && anchorPerson !== null}
							onPersonPage={anchor !== null}
							{body}
							referencedIds={reading.referenced.map((c) => c.id)}
							{subjectIds}
							{candidates}
							{homes}
							{visibility}
							onadd={addAbout}
							onremove={(id) => void dispatch({ type: 'aboutRemoved', id })}
						/>
					{/if}
					{#if showText && !isFull}
						<!-- Its icon, not its padding, ends where the field ends; `z-1` keeps a finger's square over the field. -->
						<div class="relative z-1 col-start-2 row-start-1 -mr-1.75 -mb-0.75 pt-2.25">
							<FocusOpen iconOnly onopen={() => (isFull = true)} />
						</div>
					{/if}
				</div>
				{#if stepped && review}
					<!-- A phone's sheet holds either the text or the proposals; this switches between them. -->
					<div
						bind:this={stepRow}
						class="flex min-w-0 items-center gap-2 bg-card px-3 pt-2 text-sm [@media(min-height:36rem)]:sticky [@media(min-height:36rem)]:top-0 [@media(min-height:36rem)]:z-10"
					>
						{#if sorter.onSuggestions}
							<button
								type="button"
								onclick={() => (sorter.onSuggestions = false)}
								class="tap-target inline-flex shrink-0 items-center gap-1 font-semibold text-link"
							>
								<Icon name="back" size={16} />{t('assistant.backToText')}
							</button>
							<span class="min-w-0 truncate font-serif text-fg-muted">{body}</span>
						{:else}
							<button
								type="button"
								onclick={() => (sorter.onSuggestions = true)}
								class="tap-target ml-auto inline-flex items-center gap-1 font-semibold text-link"
							>
								<Icon name="sparkle" size={16} />{t('assistant.suggestionsCount', {
									count: suggestionCount(review)
								})}
							</button>
						{/if}
					</div>
				{/if}

				<div
					class="{showText ? 'flex' : 'hidden'} items-start gap-3 px-3 pb-2 {isFull
						? 'pt-3'
						: 'pt-1'}"
				>
					{#if !anchor && !isFull}
						<Avatar id={me.id} name={me.name} avatarPhotoId={me.avatarPhotoId ?? null} size={40} />
					{/if}
					<div class="relative min-w-0 flex-1">
						<!-- svelte-ignore a11y_autofocus -- the sheet's dialog gives focus to this, not to the buttons above -->
						<textarea
							bind:this={textarea}
							bind:clientWidth={width}
							{autofocus}
							value={body}
							name="body"
							rows="2"
							required
							readonly={saving}
							data-moment-body
							placeholder={anchor
								? t('composer.placeholderAbout', {
										name: anchor.firstName ?? anchor.displayName
									})
								: t('composer.placeholder')}
							aria-label={anchor
								? t('composer.placeholderAbout', {
										name: anchor.firstName ?? anchor.displayName
									})
								: t('composer.label')}
							aria-autocomplete="list"
							aria-controls={tagPicker.open ? tagListId : listboxId}
							aria-activedescendant={tagPicker.open
								? tagOptionId(tagPicker.highlighted)
								: !creating && active && rows[selected]
									? optionId(selected)
									: undefined}
							aria-describedby={(error ?? localError) ? errorId : undefined}
							onkeydown={onKeydown}
							oninput={onInput}
							onclick={refreshPicker}
							onkeyup={onKeyup}
							onfocus={() => {
								inUse = true;
								clearTimeout(closingPicker);
							}}
							onblur={closePickerSoon}
							class="block min-h-14 w-full resize-none overflow-hidden bg-transparent font-serif text-fg outline-none! placeholder:text-fg-subtle focus-visible:outline-hidden! {isFull
								? 'text-[1.1875rem] leading-[1.6]'
								: 'text-[17px] leading-relaxed'}"></textarea>
						{#if creating || !textarea}
							<!-- The new person's panel stands below. -->
						{:else if tagPicker.open && tagPicker.active}
							<CaretList
								field={textarea}
								start={tagPicker.active.start}
								query={tagPicker.active.query}
							>
								{#snippet children({ place, maxHeight })}
									<TagListbox
										id={tagListId}
										rows={tagPicker.rows}
										highlighted={tagPicker.highlighted}
										optionId={tagOptionId}
										onchoose={(i) => void chooseTag(i)}
										onhighlight={(i) => (tagPicker.highlighted = i)}
										class={place}
										{maxHeight}
									/>
								{/snippet}
							</CaretList>
						{:else if active && rows.length > 0}
							<CaretList field={textarea} start={active.start} query={active.query}>
								{#snippet children({ place, maxHeight })}
									<ComposerPeopleList
										id={listboxId}
										{rows}
										highlighted={selected}
										{optionId}
										{namesakes}
										{createdIds}
										onchoose={(i) => void choose(i)}
										onhighlight={(index) => dispatch({ type: 'highlighted', index })}
										class={place}
										{maxHeight}
									/>
								{/snippet}
							</CaretList>
						{/if}
					</div>
				</div>
				{#if body.trim() && showText}
					<div class="px-3 pb-2 {anchor || isFull ? '' : 'pl-16'}">
						<TagsLine {body} known={tags} />
					</div>
				{/if}

				{#if creating}
					<!-- In the card, not floating, so on a phone it grows the sheet. -->
					<CreatePersonPanel
						bind:firstName={() => creating?.firstName ?? '', (v) => editCreating('firstName', v)}
						bind:lastName={() => creating?.lastName ?? '', (v) => editCreating('lastName', v)}
						bind:description={
							() => creating?.description ?? '', (v) => editCreating('description', v)
						}
						bind:firstNameInput={createFirstName}
						onkeydown={onCreateKeydown}
						data-testid="composer-create"
						class="mx-3 mb-2 rounded-app border border-border bg-bg p-3"
					>
						<div class="flex justify-end gap-2">
							<!-- `type="button"`: inside the moment's form, these must never save it. -->
							<Button type="button" variant="ghost" size="sm" onclick={cancelCreate}>
								{t('components.personSearch.cancel')}
							</Button>
							<Button
								type="button"
								variant="primary"
								size="sm"
								disabled={!creating.firstName.trim() || !isKnownByMoreThanAFirstName(creating)}
								onclick={addCreated}
							>
								{t('composer.addPerson')}
							</Button>
						</div>
					</CreatePersonPanel>
				{/if}

				<div bind:this={below}>
					{#if asker.answer}
						<AskAnswer answer={asker.answer} onclose={() => asker.close()} canSave={canPress} />
					{/if}
					{#if ui.result || (review && preview && showProposals)}
						<ChangeList
							review={showProposals ? review : null}
							rows={preview ?? []}
							result={ui.result}
							busy={saving}
							onundo={() => void track(dispatch({ type: 'undoAsked' }))}
							ondismiss={() => void dispatch({ type: 'resultDismissed' })}
							onedit={editAgain}
							{stale}
							candidates={audience}
							onchange={(next) => (sorter.review = next)}
							onresort={continueWith}
							onask={reachability.reachable && askable(body) ? () => askIt() : undefined}
						/>
					{/if}
				</div>
			</div>
		</div>

		<!-- It sticks to the foot of the page or sheet under a long text; on a phone on its side it would leave no room. In use it lies over what follows, as its menus open there. -->
		<div
			bind:this={bar}
			data-toasts-above={isFull ? undefined : ''}
			data-testid="composer-bar"
			class={isFull
				? 'shrink-0 px-1'
				: 'rounded-b-app border-t border-border-subtle bg-card focus-within:z-30 [@media(min-height:36rem)]:sticky [@media(min-height:36rem)]:bottom-0'}
		>
			<div class={isFull ? 'mx-auto max-w-[37.5rem] border-t border-border-subtle' : 'contents'}>
				<!-- In the bar, so nothing said about the text is out of view under a long one. -->
				<div class="max-h-[40dvh] overflow-y-auto [&>*:not(:empty)]:mt-2">
					<FormError message={error ?? localError} id={errorId} class="mx-3 mb-2" />
					{#if unclear.length}
						<div class="mx-3 mb-2"><WhichNamesake {unclear} /></div>
					{/if}
					<ComposerSortStatus
						reading={busy}
						asking={asker.reading}
						{waiting}
						error={statusError}
						canSaveWithout={review === null && canPress}
						canRetry={sortable && reachability.reachable}
						oncancel={cancelWaiting}
						onretry={asker.error !== null ? () => askIt() : continueWith}
					/>
				</div>
				<div class={isLow ? 'flex flex-wrap items-center' : 'contents'}>
					{#if isFull}
						<div
							class="flex items-center justify-between gap-2 px-3 {isLow
								? ''
								: `pt-2 ${assistant ? 'min-h-11 pointer-coarse:min-h-13' : 'min-h-7'}`}"
						>
							<div class="flex min-w-0 flex-wrap items-center gap-2">
								{@render hints()}
							</div>
							{@render saveAsMoment()}
						</div>
					{/if}
					<div
						class="flex flex-wrap items-center gap-2 px-3 {isLow
							? 'min-w-0 flex-1 py-0.5'
							: 'py-2'} {isFull ? 'pointer-coarse:gap-3' : ''}"
					>
						{#if !isFull}{@render share()}{/if}
						<input type="hidden" name="visibility" value={visibility} />
						{#key fresh}
							{#if !editing}
								<ComposerPhotos
									count={photoCount}
									{immichLibrary}
									disabled={saving}
									onfiles={(files) => dispatch({ type: 'photosPicked', files })}
									onimmich={openLibrary}
								/>
							{/if}
							{#if isFull}<SignButtons ontype={typeSign} />{/if}
							<DayPill name="entryDate" value={startDay} today={day} />
						{/key}
						{#if isFull}
							<!-- Last, so its label's length moves nothing. -->
							<div class="ml-auto">{@render share()}</div>
						{:else}
							{@render hints()}
							<div class="ml-auto flex max-w-full min-w-0 items-center gap-2">
								{#if editing}
									<Button variant="ghost" type="button" onclick={() => onEditDone?.()}>
										{t('common.cancel')}
									</Button>
								{:else if onCancel}
									<Button variant="ghost" type="button" onclick={cancel}>
										{t('common.cancel')}
									</Button>
								{/if}
								{@render saveAsMoment()}
								{@render primary()}
							</div>
						{/if}
					</div>
				</div>
			</div>
		</div>
	</form>
</FocusDialog>

{#if asking}
	<AboutQuestion
		{candidates}
		{visibility}
		{body}
		memberId={me.id}
		onchoose={(id) => void chooseAbout(id)}
		onclose={() => void closeQuestion()}
		onaddnew={editing ? undefined : addNewAbout}
	/>
{/if}

{#if !editing}
	<QuickForms
		bind:open={quickForm}
		bind:typedName
		textLost={anchor !== null && body.trim() !== ''}
		people={quickPeople}
		presetId={anchor?.id ?? null}
		today={day}
		onsaved={onFormSaved ?? refreshAll}
	/>
{/if}

{#if immichLibrary}
	<ImmichLibraryPicker
		bind:open={libraryOpen}
		day={libraryDay}
		onlink={(photos) => dispatch({ type: 'immichPhotosAdded', photos })}
	/>
{/if}
