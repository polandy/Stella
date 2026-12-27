<script lang="ts">
	import { deathAsk } from '#lib/people/death-ask.svelte.js';
	import { reveal } from '#lib/motion/motion.svelte.js';
	import AvatarUploader from '#lib/components/person/AvatarUploader.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import InlineEdit from '#lib/components/ui/InlineEdit.svelte';
	import { page } from '$app/state';
	import { reachability } from '#lib/pwa/reachability.svelte.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { afterNavigate } from '$app/navigation';
	import {
		addMoreLabel,
		asksForDatesEditor,
		asksForDeath,
		addressLines,
		birthdayFact,
		identityLayout,
		initialPanel,
		otherDateFacts,
		recordMenu,
		type Fillable,
		type Missing
	} from '#lib/people/identity-card.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey } from '#lib/undo/keys.js';
	import { isKept, type KeptOf } from '#lib/pwa/outbox.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { jobShortForm } from '#lib/people/job.js';
	import { homesShown } from '#lib/people/home.js';
	import { tick, untrack } from 'svelte';
	import { browser } from '$app/env';
	import { deviceDay, writersDay } from '#lib/dates/today.js';
	import IdentityFacts, { type EditedFact } from './IdentityFacts.svelte';
	import IdentityMarkers from './IdentityMarkers.svelte';
	import IdentityMenu from './IdentityMenu.svelte';
	import IdentityRows from './IdentityRows.svelte';
	import LastNameHelp from './LastNameHelp.svelte';
	import NameEditor from './NameEditor.svelte';
	import QuickActions from './QuickActions.svelte';
	import RecordActions from './RecordActions.svelte';
	import { refusedDeleteOf, refusedMergeOf, type PersonForm, type PersonPageData } from './types';

	// The top of a person's page (docs/dev/05 §5.5): only facts the record holds, each edited in place; what shows is decided in `identity-card.ts`.
	let {
		data,
		form,
		otherContacts,
		metLine,
		isSelf,
		archived,
		logContact,
		writeMoment,
		addGiftIdea,
		addTodo,
		tracePath
	}: {
		data: PersonPageData;
		form: PersonForm;
		/** Everyone visible but this person. */
		otherContacts: PersonPageData['people'];
		/** How this person came into the household's life, as one line, or null. */
		metLine: string | null;
		isSelf: boolean;
		archived: boolean;
		/** Opens the story card's own form, wherever the reader is. */
		logContact: () => void;
		/** Opens the moment composer at the top of the story card, and brings the reader there. */
		writeMoment: () => void;
		/** Opens the Gifts card's idea form and brings the reader there. */
		addGiftIdea: () => void;
		/** Opens the To-dos card's form for a new to-do and brings the reader there. */
		addTodo: () => void;
		/** Opens "How are we connected?" on the relationships card. */
		tracePath: () => void;
	} = $props();

	const t = useTranslate();

	const c = $derived(data.contact);

	/** The viewer's day, for the age beside a birthday and the years since a date. */
	const today = $derived(writersDay(data.today, browser ? deviceDay() : null));

	// Something on its way out (docs/dev/02 §2.23) is gone from the facts while its undo window is open.
	const removals = useRemovals();
	const dates = $derived(data.dates.filter((d) => !removals.isPending(removalKey('date', d.id))));
	const fields = $derived(
		data.fields.filter((f) => !removals.isPending(removalKey('field', f.id)))
	);
	const circles = $derived(
		data.circles.filter((m) => !removals.isPending(removalKey('membership', m.membershipId)))
	);

	// Circles joined offline: dashed chips beside the real ones until sent (docs/dev/02 §2.18).
	const keptCircles = $derived(
		outbox.mine.filter(
			(item): item is KeptOf<'circle.join'> =>
				isKept(item, 'circle.join') && item.command.payload.contactId === c.id
		)
	);

	const birthday = $derived(
		birthdayFact(
			{
				derivedBirthday: data.derivedBirthday,
				estimatedBirthYear: data.estimatedBirthYear,
				isDeceased: c.isDeceased,
				dates
			},
			today
		)
	);
	const otherDates = $derived(otherDateFacts(dates, today));
	const addresses = $derived(addressLines(fields));
	// The addresses they share with others (docs/dev/02 §2.2), read beside their own.
	const homes = $derived(homesShown(data.homes, c.id, removals.isPending));
	/** "Teacher at Primarschule Muri" (docs/dev/02 §2.2). */
	const jobLine = $derived(jobShortForm(c, (parts) => t('contact.job.at', parts)));

	// This visit's listed slots and open editor belong to one person: a link to someone else keeps the component and must not carry them along.
	let visit = $state<{
		id: string;
		revealed: boolean;
		kept: Fillable[];
		editing: EditedFact | null;
	}>({
		id: untrack(() => data.contact.id),
		revealed: false,
		kept: [],
		editing: null
	});
	const current = $derived(
		visit.id === c.id ? visit : { id: c.id, revealed: false, kept: [], editing: null }
	);
	const layout = $derived(
		identityLayout(
			{
				birthday: birthday !== null,
				died: c.isDeceased,
				otherDates: otherDates.length > 0,
				address: addresses.length > 0 || homes.length > 0,
				job: jobLine !== null,
				lastContact: data.lastContactedAt !== null,
				circles: circles.length > 0 || keptCircles.length > 0,
				contact: fields.some((f) => f.kind !== 'address'),
				tags: data.tags.length > 0
			},
			{
				revealed: current.revealed,
				kept: current.kept,
				editingDates: current.editing === 'dates'
			}
		)
	);
	// Listed stays listed for the visit; it writes the `visit` it reads and stops, since the next run finds nothing to add.
	$effect(() => {
		const added = layout.listed.filter((name) => !current.kept.includes(name));
		if (added.length > 0 || visit.id !== c.id)
			visit = { ...current, kept: [...current.kept, ...added] };
	});

	let facts = $state<HTMLElement>();
	/** Where the cursor goes for each thing the quiet button names, once it is on the card. */
	const REVEALED_TARGET: Record<Missing, string> = {
		address: '[data-fact="address"] button',
		birthday: '[data-fact="birthday"] button',
		job: '[data-fact="job"] button',
		circles: '[data-fact="circles"] button',
		phone: '[data-identity-row="contact"] button',
		email: '[data-identity-row="contact"] button',
		tags: '[data-identity-row="tags"] button'
	};
	async function revealRows() {
		const first = layout.behindAddMore[0];
		visit = { ...current, revealed: true };
		await tick();
		// The cursor follows the button it pressed, to the first thing that just appeared.
		if (first) facts?.parentElement?.querySelector<HTMLElement>(REVEALED_TARGET[first])?.focus();
	}

	function openEditor(name: EditedFact) {
		visit = { ...current, editing: name };
	}
	// An age without a birth year links here to estimate it (docs/dev/02 §2.25.8).
	afterNavigate(({ to }) => {
		if (!to || !asksForDatesEditor(to.url)) return;
		deathAsk.pending = asksForDeath(to.url);
		openEditor('dates');
	});
	/** Closes the open editor and hands the cursor back to the fact it was opened from. */
	async function closeEditor() {
		const was = current.editing;
		visit = { ...current, editing: null };
		await tick();
		const active = document.activeElement;
		if (was && (active === null || active === document.body))
			facts?.querySelector<HTMLElement>(`[data-edit="${was}"]`)?.focus();
	}

	const menu = $derived(
		recordMenu({ isAdmin: data.isAdmin, archived, isSelf, canTracePath: otherContacts.length > 0 })
	);
	/** The confirm step the menu opened; `?merge=` opens merging (docs/dev/02 §2.2.4.4), as does a refused merge, to say why. */
	let panel = $state<'archive' | 'merge' | 'delete' | null>(
		untrack(() =>
			initialPanel(
				refusedMergeOf(form) ?? page.url.searchParams.get('merge'),
				data.isAdmin,
				refusedDeleteOf(form) !== null
			)
		)
	);
	// The component outlives a person: without this, an open Archive, Merge or Delete step would follow the reader to the next page.
	let panelContactId = untrack(() => c.id);
	$effect(() => {
		if (c.id === panelContactId) return;
		panelContactId = c.id;
		panel = initialPanel(
			refusedMergeOf(form) ?? page.url.searchParams.get('merge'),
			data.isAdmin,
			refusedDeleteOf(form) !== null
		);
	});
</script>

<!-- Laid out by its own width, not the viewport's: beside the tablet sidebar the column is phone-narrow. -->
<div class="@container/identity">
	<section
		class="relative grid grid-cols-[88px_minmax(0,1fr)] items-center gap-x-4 gap-y-4 rounded-app bg-card p-4 shadow-card @max-[20.5rem]/identity:pt-16 @min-[48rem]/identity:grid-cols-[168px_minmax(0,1fr)_auto] @min-[48rem]/identity:items-start @min-[48rem]/identity:gap-x-7 @min-[48rem]/identity:gap-y-5 @min-[48rem]/identity:p-6"
		data-testid="identity-card"
	>
		<div class="@min-[48rem]/identity:row-span-2">
			<AvatarUploader
				contactId={c.id}
				name={c.displayName}
				avatarPhotoId={c.avatarPhotoId}
				portrait
				groupPhotos={data.groupPhotosToCut}
				immich={reachability.reachable ? data.immich : null}
				immichSearchName={[c.firstName, c.lastName].filter(Boolean).join(' ') || c.displayName}
			/>
		</div>

		<div class="min-w-0">
			<!-- Room for ⋯ in this corner; on the narrowest cards it has a strip above instead. -->
			<div class="pr-12 @max-[20.5rem]/identity:pr-0 @min-[48rem]/identity:pr-0">
				<!-- Name and description are edited where they are read (docs/dev/02 §2.2). -->
				<NameEditor
					name={c}
					gender={c.gender}
					shownNameChosen={data.shownNameChosen}
					error={form?.namePartsError ?? null}
				/>
			</div>
			<!-- An earlier name, neutral on purpose: a maiden name and any other alike (docs/dev/02 §2.2). -->
			{#if c.formerName}
				<p class="text-sm text-fg-muted" data-testid="former-name">
					{t('contact.formerly', { name: c.formerName })}
				</p>
			{/if}
			<!-- Stella's proposal for a missing last name, and passing a new one on. -->
			<LastNameHelp {data} />
			<p class="text-fg-muted @max-[48rem]/identity:text-sm">
				<InlineEdit
					action="?/editProfile"
					name="description"
					value={c.description ?? ''}
					label={t('contact.editDescription')}
					placeholder={t('contact.descriptionPlaceholder')}
					empty={t('contact.addDescription')}
					clamp
				/>
			</p>
			{#if isSelf || c.visibility === 'private' || archived}
				<IdentityMarkers
					{isSelf}
					isPrivate={c.visibility === 'private'}
					{archived}
					archivedAt={c.archivedAt}
				/>
			{/if}
			<FormError message={form?.avatarError} variant="inline" size="xs" class="mt-1" />
		</div>

		<!-- What a member does most with a person; the rest is behind ⋯ (docs/dev/05 §5.5). -->
		<div
			class="col-span-2 grid grid-cols-[repeat(3,minmax(max-content,1fr))] items-center gap-2 @min-[48rem]/identity:col-span-1 @min-[48rem]/identity:flex"
			data-testid="identity-actions"
		>
			<QuickActions contactId={c.id} {writeMoment} {addGiftIdea} {addTodo} />
			<div class="absolute top-4 right-4 @min-[48rem]/identity:static">
				<IdentityMenu
					entries={menu}
					contactId={c.id}
					{logContact}
					{tracePath}
					openPanel={(next) => (panel = next)}
				/>
			</div>
		</div>

		<div
			class="@container/facts col-span-2 flex min-w-0 flex-col gap-4 @min-[48rem]/identity:col-start-2"
		>
			<RecordActions {data} {form} {otherContacts} {archived} bind:panel />

			<IdentityFacts
				bind:element={facts}
				{data}
				{form}
				facts={layout.facts}
				editing={current.editing}
				{birthday}
				{otherDates}
				{addresses}
				{homes}
				{jobLine}
				{circles}
				{keptCircles}
				onOpen={openEditor}
				onClose={closeEditor}
			/>

			<IdentityRows {data} {form} rows={layout.rows} {metLine} />
			{#if layout.behindAddMore.length > 0}
				<div class="-ml-2.5" transition:reveal>
					<Button
						variant="ghost"
						size="sm"
						icon="add"
						type="button"
						onclick={revealRows}
						data-testid="identity-add-more"
					>
						{addMoreLabel(layout.behindAddMore, t)}
					</Button>
				</div>
			{/if}
		</div>
	</section>
</div>
