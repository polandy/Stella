<script lang="ts">
	import { issueCommand } from '#lib/commands/issue.svelte.js';
	import Button from '#lib/components/ui/Button.svelte';
	import DateField from '#lib/components/ui/DateField.svelte';
	import KeptItem from '#lib/components/pwa/KeptItem.svelte';
	import MomentComposer from '#lib/components/stream/MomentComposer.svelte';
	import PersonSearchSelect from '#lib/components/people/PersonSearchSelect.svelte';
	import Section from '#lib/components/ui/Section.svelte';
	import StoryTimeline from '#lib/components/stream/StoryTimeline.svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import { goto, invalidateAll } from '$app/navigation';
	import type { JsonCommand } from '#lib/commands/commands.js';
	import { contactSectionPath, sectionAnchor } from '#lib/people/sections.js';
	import {
		draftWorthUndo,
		withLogAsked,
		withMomentAsked,
		type MomentDraft,
		type StoryForm
	} from '#lib/people/story-forms.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import {
		INTERACTION_KINDS,
		isInteractionKind,
		KIND_PRESENTATION,
		type InteractionKind
	} from '#lib/story/interaction-kinds.js';
	import { composerAtOpen, type ComposerState } from '#lib/stream/composer-state.js';
	import { giveBack } from '#lib/stream/given-back.js';
	import { startingFrom, withStartedSince, type LeftComposer } from '#lib/stream/left-composer.js';
	import { asTyped, newPeopleAsCandidates } from '#lib/mentions/picks.js';
	import { reveal } from '#lib/motion/motion.svelte.js';
	import { settleOpenedForm, showOpenedForm } from '#lib/motion/scroll.svelte.js';
	import { openedFormGlide } from '#lib/motion/motion.js';
	import { keepable } from '#lib/pwa/keepable.js';
	import { isKept, type KeptOf } from '#lib/pwa/outbox.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { savedEnhance } from '#lib/undo/saved.js';
	import type { SubmitFunction } from '$app/forms';
	import { onDestroy, tick, untrack } from 'svelte';
	import { browser } from '$app/env';
	import { deviceDay, writersDay } from '#lib/dates/today.js';
	import { ulid } from 'ulid';
	import { INPUT } from '../ui/inputs';
	import type { PersonForm, PersonPageData } from './types';

	// The story card (docs/dev/02 §2.23): composer and log form share its top, one at a time (docs/dev/05 §5.5).
	let {
		data,
		form,
		otherContacts
	}: {
		data: PersonPageData;
		form: PersonForm;
		/** Whom else a touchpoint or a moment can name: everyone visible but this person. */
		otherContacts: PersonPageData['people'];
	} = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const c = $derived(data.contact);
	// The writer's day, as the default day for a new interaction.
	const today = $derived(writersDay(data.today, browser ? deviceDay() : null));
	const removals = useRemovals();
	/** What a form saved through the outbox does once Stella took it: say so, then `close`. */
	const savedThen = (close: () => void) => () => {
		removals.notify(t('components.saved'));
		close();
	};

	let participantIds = $state<string[]>([]);

	// Which form holds the spot at the top of the card; the other keeps what was typed in it.
	let openForm = $state<StoryForm | null>(null);
	const logOpen = $derived(openForm === 'log');
	function closeForm(which: StoryForm) {
		if (openForm === which) openForm = null;
	}

	// The composer's draft lives here (docs/dev/02 §2.20), surviving the log form; `composerRun` restarts it, which *Undo* needs.
	let momentDraft = $state<MomentDraft | null>(null);
	let composerRun = $state(0);
	let editingMoment = $state<KeptOf<'moment.capture'> | null>(null);
	// Whether opening glided the card, for settling it once the composer has grown.
	const composerGlide = openedFormGlide();
	let composerBox: HTMLElement | undefined = $state();
	function keepComposerInView() {
		settleOpenedForm(
			document.getElementById(sectionAnchor('story')),
			composerBox,
			composerGlide.settle()
		);
	}

	/** Open the composer — or, open already, bring the reader back to it. */
	export async function writeMoment() {
		const next = withMomentAsked(openForm);
		if (next.opened) composerGlide.opening();
		openForm = next.open;
		if (next.opened) await tick();
		const card = document.getElementById(sectionAnchor('story'));
		const field = card?.querySelector<HTMLTextAreaElement>('[data-moment-body]');
		// A card low in the view glides under the top bar (docs/dev/05 §5.11), so on a phone the field sits above the keyboard.
		if (card) composerGlide.opened(showOpenedForm(card, field));
		field?.setSelectionRange(field.value.length, field.value.length);
	}

	/** Open the composer on `draft` — a moment about a done outing idea (§2.27.8). */
	export async function writeMomentFrom(draft: MomentDraft) {
		momentDraft = draft;
		composerRun++;
		await writeMoment();
	}

	export function logContact() {
		openForm = withLogAsked(openForm, true);
	}

	// Focus goes to *Log contact* as the composer folds away, not to the page's top (WCAG 2.4.3).
	function closeMoment() {
		const active = document.activeElement;
		const focusInComposer =
			!active || active === document.body || active.closest('[data-testid="story-composer"]');
		closeForm('moment');
		if (!focusInComposer) return;
		document
			.getElementById(sectionAnchor('story'))
			?.querySelector<HTMLElement>('[data-section-toggle]')
			?.focus({ preventScroll: true });
	}

	function momentCancelled(draft: MomentDraft) {
		momentDraft = null;
		closeMoment();
		const offered = draftWorthUndo(draft);
		if (!offered) return;
		removals.notify(t('composer.discarded'), () => {
			momentDraft = offered;
			composerRun++;
			void writeMoment();
		});
	}

	async function momentSaved() {
		momentDraft = null;
		closeMoment();
		// The timeline is the page's: a fresh first page shows the moment at the top.
		await invalidateAll();
	}

	let composer:
		{ settled(): Promise<void>; leaving(remount?: boolean): LeftComposer | null } | undefined =
		$state.raw();
	let takenBack: LeftComposer | null = $state.raw(null);
	let isGone = false;
	const userId = untrack(() => data.user.id);
	/** Home's composer takes a draft this page can no longer show, about this person all the same. */
	const toHome = (draft: ComposerState, openHome: () => Promise<void>) =>
		giveBack(userId, { ...draft, pageAnchorId: null }, openHome);
	onDestroy(() => {
		isGone = true;
		// One still waiting for a kept moment's edit; the member is on their way elsewhere.
		if (takenBack) void toHome(takenBack.state, async () => {});
	});
	/** What was typed before the composer folded away. */
	const foldedAway = (): ComposerState | null =>
		momentDraft &&
		composerAtOpen({
			candidates: otherContacts,
			kept: null,
			held: $state.snapshot(momentDraft),
			draft: null,
			anchorId: c.id,
			commandId: ulid()
		});
	/** *Undo* on a saved moment: its draft is in the field again, above what was started since. */
	async function momentTakenBack(draft: ComposerState) {
		// One on its way would close the composer once it is saved.
		await composer?.settled();
		if (isGone) return toHome(draft, () => goto('/?compose'));
		const open = editingMoment ? null : composer?.leaving(true);
		const since = open?.state ?? takenBack?.state ?? foldedAway();
		takenBack = startingFrom(withStartedSince(draft, since));
		// A kept moment open for editing stays; the draft follows once that is done.
		if (editingMoment) return;
		composerRun++;
		await writeMoment();
	}

	function momentKept() {
		momentDraft = null;
		closeMoment();
	}

	// Moments kept on the device until sent; editing one saves into the kept copy.
	const keptMoments = $derived(
		outbox.mine.filter(
			(item): item is KeptOf<'moment.capture'> =>
				isKept(item, 'moment.capture') && item.command.payload.anchorId === c.id
		)
	);
	async function editKeptMoment(item: KeptOf<'moment.capture'>) {
		if (!(await outbox.hold(item.command.id))) return;
		const held = outbox.mine.find((i) => i.command.id === item.command.id);
		void outbox.leaveFor(item, editingMoment);
		editingMoment = held && isKept(held, 'moment.capture') ? held : null;
		composerRun++;
		await writeMoment();
	}
	function stopEditingMoment() {
		closeMoment();
	}
	// However the edit ends, the kept moment is let go; clearing `editingMoment` ends its own rerun.
	$effect(() => {
		if (openForm === 'moment' || !editingMoment) return;
		const item = editingMoment;
		editingMoment = null;
		composerRun++;
		void outbox.release(item.command.id);
		if (untrack(() => takenBack) && openForm === null) void tick().then(writeMoment);
	});

	// Logs kept on the device until sent (docs/dev/02 §2.18), shown first; editing one saves into the kept copy.
	const keptLogs = $derived(
		outbox.mine.filter(
			(item): item is KeptOf<'interaction.log'> =>
				isKept(item, 'interaction.log') && item.command.payload.contactId === c.id
		)
	);
	// The form's first kind is its default, as it was before it could be reopened on a kept one.
	let logKind = $state<InteractionKind>(INTERACTION_KINDS[0]);
	let logDay = $state(untrack(() => today));
	let logTitle = $state('');
	let logDescription = $state('');
	let logVisibility = $state<'shared' | 'private'>('shared');
	// Bumped to start the day field afresh with `logDay`; it keeps its own parts otherwise.
	let logFresh = $state(0);
	let editingLog = $state<KeptOf<'interaction.log'> | null>(null);
	function clearLog() {
		logKind = INTERACTION_KINDS[0];
		logDay = today;
		logTitle = '';
		logDescription = '';
		logVisibility = 'shared';
		participantIds = [];
		logFresh++;
	}
	function closeLog() {
		clearLog();
		closeForm('log');
	}
	async function editKeptLog(item: KeptOf<'interaction.log'>) {
		if (!(await outbox.hold(item.command.id))) return;
		const p = item.command.payload;
		void outbox.leaveFor(item, editingLog);
		editingLog = item;
		logChangeLost = false;
		logKind = p.kind;
		logDay = p.happenedAt;
		logTitle = p.title ?? '';
		logDescription = p.description ?? '';
		logVisibility = p.visibility;
		participantIds = [...p.participantIds];
		logFresh++;
		openForm = 'log';
	}
	// The log form closing lets its kept entry go; clearing `editingLog` ends the rerun at once.
	$effect(() => {
		if (logOpen || !editingLog) return;
		const item = editingLog;
		editingLog = null;
		clearLog();
		void outbox.release(item.command.id);
	});
	/** The log form's fields as the command they stand for. */
	function logCommandFrom(form: FormData, id: string): JsonCommand | null {
		const kind = String(form.get('kind') ?? '');
		const happenedAt = String(form.get('happenedAt') ?? '');
		if (!isInteractionKind(kind) || !happenedAt) return null;
		return issueCommand({
			id,
			type: 'interaction.log',
			payload: {
				contactId: c.id,
				kind,
				happenedAt,
				title: String(form.get('title') ?? '').trim() || null,
				description: String(form.get('description') ?? '').trim() || null,
				visibility: form.get('visibility') === 'private' ? 'private' : 'shared',
				participantIds: form
					.getAll('participants')
					.filter((p): p is string => typeof p === 'string')
			}
		});
	}
	const keepLog = $derived(
		keepable(
			{
				toCommand: logCommandFrom,
				about: c.displayName,
				errorKey: 'interactionError',
				// Back on the story card it was logged from, not at the top of the page.
				onApplied: async () => {
					savedThen(closeLog)();
					await goto(contactSectionPath(c.id, 'story'), { reset: false });
					document.getElementById(sectionAnchor('story'))?.scrollIntoView();
				},
				onKept: closeLog
			},
			savedEnhance(removals, t('components.saved'), closeLog)
		)
	);
	// The kept entry went out before the change was saved: the form stays, to be logged as an entry of its own.
	let logChangeLost = $state(false);
	let revisingLog = false;
	async function saveKeptLog(item: KeptOf<'interaction.log'>, form: FormData) {
		const command = logCommandFrom(form, item.command.id);
		if (revisingLog || command?.type !== 'interaction.log') return;
		revisingLog = true;
		const revised = await outbox
			.revise(item.command.id, command.payload, ulid())
			.finally(() => (revisingLog = false));
		// Cancelled meanwhile: there is no form left to keep.
		if (editingLog !== item) return;
		editingLog = null;
		if (revised) closeLog();
		else logChangeLost = true;
	}
	$effect(() => {
		if (!logOpen) logChangeLost = false;
	});
	onDestroy(() => {
		for (const item of [editingMoment, editingLog]) if (item) void outbox.leave(item.command.id);
	});
	const logForm: SubmitFunction = (input) => {
		logChangeLost = false;
		if (!editingLog) return keepLog(input);
		input.cancel();
		void saveKeptLog(editingLog, input.formData);
	};
</script>

<Section
	id={sectionAnchor('story')}
	title={t('contact.story.title')}
	addLabel={t('contact.logContact')}
	addIcon="met"
	bind:open={() => logOpen, (wanted) => (openForm = withLogAsked(openForm, wanted))}
	error={logChangeLost ? t('home.outbox.callChangeLost') : (form?.interactionError ?? null)}
>
	{#snippet action()}
		<Button variant="ghost" size="sm" icon="journal" href="/contacts/{c.id}/journal">
			{t('contact.openJournal')}
		</Button>
	{/snippet}
	{#if openForm === 'moment'}
		<!-- Unfolds in place (docs/dev/05 §5.11); keyed so an Undo starts from the draft it offers. -->
		<div
			bind:this={composerBox}
			transition:reveal
			onintroend={keepComposerInView}
			class="mb-3"
			data-testid="story-composer"
		>
			{#key composerRun}
				<MomentComposer
					bind:this={composer}
					left={editingMoment ? null : takenBack}
					onStarted={() => editingMoment || (takenBack = null)}
					onTakenBack={momentTakenBack}
					candidates={otherContacts}
					tags={data.entryTags}
					immichLibrary={data.immichLibrary}
					me={{ id: data.user.id, name: data.user.name }}
					{today}
					anchor={c}
					homes={data.homes.map((home) => ({
						id: home.id,
						memberIds: [c.id, ...home.livesWith.map((p) => p.id)]
					}))}
					held={editingMoment ? null : momentDraft}
					editing={editingMoment}
					onEditDone={stopEditingMoment}
					onSaved={momentSaved}
					onKept={momentKept}
					onCancel={editingMoment ? undefined : momentCancelled}
					onDraft={editingMoment ? undefined : (draft) => (momentDraft = draft)}
				/>
			{/key}
		</div>
	{/if}
	{#if keptMoments.length > 0}
		<ul class="mb-3 flex flex-col gap-2" data-testid="kept-moments">
			{#each keptMoments as item (item.command.id)}
				<li>
					<KeptItem {item} onEdit={() => editKeptMoment(item)}>
						{#snippet meta()}
							<span class="ml-auto text-xs whitespace-nowrap text-fg-subtle">
								{dayLabel(i18n, item.command.payload.entryDate)}
							</span>
						{/snippet}
						<p class="mt-1 font-serif whitespace-pre-line text-fg">
							{asTyped(item.command.payload.body, [
								...data.people,
								...newPeopleAsCandidates(item.command.payload.newPeople)
							])}
						</p>
					</KeptItem>
				</li>
			{/each}
		</ul>
	{/if}
	{#if keptLogs.length > 0}
		<ul class="mb-3 flex flex-col gap-2" data-testid="kept-logs">
			{#each keptLogs as item (item.command.id)}
				{@const kind = KIND_PRESENTATION[item.command.payload.kind]}
				<li>
					<KeptItem {item} onEdit={() => editKeptLog(item)}>
						{#snippet meta()}
							<span>· {t(kind.label)}</span>
							<span class="ml-auto text-xs whitespace-nowrap text-fg-subtle">
								{dayLabel(i18n, item.command.payload.happenedAt)}
							</span>
						{/snippet}
						{#if item.command.payload.title}<p class="mt-1 text-fg">
								{item.command.payload.title}
							</p>{/if}
						{#if item.command.payload.description}<p class="mt-1 text-sm text-fg-muted">
								{item.command.payload.description}
							</p>{/if}
					</KeptItem>
				</li>
			{/each}
		</ul>
	{/if}
	<!-- Keyed on the story, so a new touchpoint reaches the timeline as a fresh first page. -->
	<!-- A person with nothing yet: the empty state steps aside while the composer is open. -->
	{#if !(openForm === 'moment' && data.story.items.length === 0)}
		{#key data.story}
			<StoryTimeline
				contactId={c.id}
				initial={data.story}
				candidates={otherContacts}
				tags={data.entryTags}
				today={data.today}
				immichLibrary={data.immichLibrary}
			/>
		{/key}
	{/if}

	{#snippet editor()}
		<form method="POST" action="?/logInteraction" use:enhance={logForm} class="flex flex-col gap-3">
			<div class="flex flex-wrap items-end gap-2">
				<!-- Bound, so the kind chosen survives the composer taking the spot for a while. -->
				<select name="kind" aria-label={t('contact.kind')} class={INPUT} bind:value={logKind}>
					{#each data.interactionKinds as kind (kind)}
						<option value={kind}>{t(KIND_PRESENTATION[kind].label)}</option>
					{/each}
				</select>
				{#key logFresh}<DateField
						name="happenedAt"
						value={logDay}
						required
						label={t('contact.day')}
					/>{/key}
				<input
					name="title"
					bind:value={logTitle}
					placeholder={t('contact.interaction.titlePlaceholder')}
					aria-label={t('contact.interaction.titlePlaceholder')}
					class="min-w-48 flex-1 {INPUT}"
				/>
			</div>
			<textarea
				name="description"
				bind:value={logDescription}
				rows="2"
				placeholder={t('contact.interaction.detailsPlaceholder')}
				aria-label={t('contact.interaction.detailsPlaceholder')}
				class={INPUT}></textarea>
			{#if otherContacts.length > 0}
				<!-- The label names the field only, not the chips and list around it. -->
				<div class="flex flex-col gap-1 text-sm">
					<label for="interaction-participants" class="text-fg-muted">
						{t('contact.interaction.whoElse')}
					</label>
					<PersonSearchSelect
						id="interaction-participants"
						people={otherContacts}
						name="participants"
						bind:selectedIds={participantIds}
						multiple
						allowCreate
					/>
				</div>
			{/if}
			<div class="flex flex-wrap items-center gap-4 text-sm">
				<fieldset class="flex flex-wrap items-center gap-4">
					<legend class="sr-only">{t('common.visibility')}</legend>
					<label class="flex items-center gap-1.5">
						<input type="radio" name="visibility" value="shared" bind:group={logVisibility} />
						{t('common.shared')}
					</label>
					<label class="flex items-center gap-1.5">
						<input type="radio" name="visibility" value="private" bind:group={logVisibility} />
						{t('common.private')}
					</label>
				</fieldset>
				<Button variant="primary" size="sm" class="ml-auto">
					{editingLog ? t('common.save') : t('contact.interaction.submit')}
				</Button>
			</div>
		</form>
	{/snippet}
</Section>
