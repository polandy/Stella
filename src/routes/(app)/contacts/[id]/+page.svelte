<script lang="ts">
	import { page } from '$app/state';
	import { asksForGiftIdea } from '#lib/gifts/card.js';
	import { asksForNewTodo } from '#lib/todos/todos.js';
	import AheadDateRow from '#lib/components/coming/AheadDateRow.svelte';
	import GiftsSection from '#lib/components/person/GiftsSection.svelte';
	import PlansSection from '#lib/components/person/PlansSection.svelte';
	import IdentityCard from '#lib/components/person/IdentityCard.svelte';
	import JumpBar from '#lib/components/person/JumpBar.svelte';
	import MentionsSection from '#lib/components/person/MentionsSection.svelte';
	import NextWith from '#lib/components/person/NextWith.svelte';
	import NotesSection from '#lib/components/person/NotesSection.svelte';
	import PhotosSection from '#lib/components/person/PhotosSection.svelte';
	import type { PhotoView } from '#lib/components/person/photo-card-state.svelte.js';
	import RelationshipsSection from '#lib/components/person/RelationshipsSection.svelte';
	import StorySection from '#lib/components/person/StorySection.svelte';
	import TodosSection from '#lib/components/person/TodosSection.svelte';
	import { metLine as metLineOf } from '#lib/people/identity-card.js';
	import { sectionAnchor } from '#lib/people/sections.js';
	import { deviceStorage, openedHere } from '#lib/share/opened-here.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { showOpenedForm } from '#lib/motion/scroll.svelte.js';
	import { JustDoneTodos } from '#lib/todos/just-done.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { tick } from 'svelte';
	import type { ActionData, PageData } from './$types';

	// A person's page (docs/dev/05 §5.5): every form closed until asked for; cards live in `#lib/components/person/`, this holds only what they share.
	let { data, form }: { data: PageData; form: ActionData } = $props();
	const otherContacts = $derived(data.people.filter((p) => p.id !== data.contact.id));

	const i18n = useI18n();
	const t = i18n.t;
	const c = $derived(data.contact);

	// The identity card's *Write a moment* and *Log contact* open the story card's forms; the card owns their state.
	let story: StorySection | undefined = $state();
	function logContact() {
		story?.logContact();
	}
	function writeMoment() {
		void story?.writeMoment();
	}

	// Read from the address already, so the server renders the asked form; held here so the server renders it.
	let addingGift = $state(asksForGiftIdea(new URL(page.url.href)));
	let addingTodo = $state(asksForNewTodo(new URL(page.url.href)));
	let gifts: GiftsSection | undefined = $state();
	let todos: TodosSection | undefined = $state();
	const addGiftIdea = () => void gifts?.addIdea();
	const addTodo = () => void todos?.add();

	// The menu's "How are we connected?" asks on the relationships card, which holds the picker.
	let tracingPath = $state(false);
	async function tracePath() {
		tracingPath = true;
		await tick();
		const card = document.getElementById(sectionAnchor('relationships'));
		// Opens like every card form (docs/dev/05 §5.11): the card glides into view when it must.
		if (card) showOpenedForm(card, document.getElementById('path-target'));
	}

	// All of it belongs to this person, so another person's page starts on *All* again (docs/dev/02 §2.24.8).
	const PHOTO_VIEW_AT_START: PhotoView = {
		tab: 'all',
		expanded: false,
		askedByRow: null,
		shown: null
	};
	let photoView = $state<PhotoView>({ ...PHOTO_VIEW_AT_START });
	// A primitive, so a reload of this same person's data (a save) is not read as a new person.
	const contactId = $derived(c.id);
	$effect(() => {
		void contactId;
		photoView = { ...PHOTO_VIEW_AT_START };
	});
	// Who was opened here leads the finder (docs/dev/02 §2.9) and a share from another app (§2.18.3).
	$effect(() => {
		openedHere(deviceStorage, data.user.id).note(contactId);
	});
	async function showTogether(contactId: string) {
		photoView = { ...photoView, tab: 'immich', askedByRow: contactId, shown: contactId };
		await tick();
		document.getElementById(sectionAnchor('photos'))?.scrollIntoView({ block: 'start' });
		// The chip now pressed, so a keyboard or a screen reader lands where the photos changed.
		document
			.querySelector<HTMLElement>('[data-testid="immich-together"] [aria-pressed="true"]')
			?.focus();
	}

	/** How this person came into the household's life, as one line, or null. */
	const metLine = $derived(metLineOf(c));

	/** Archived or not decides the action, the wording and the marker; asked once. */
	const archived = $derived(c.archivedAt !== null);
	/** This record is the viewer's own person (docs/dev/02 §2.1.3). */
	const isSelf = $derived(data.user.selfContactId === c.id);

	// One just ticked stays while its toast stands, on the card and in *Next with …* (docs/dev/02 §2.26).
	const justDone = new JustDoneTodos<PageData['todos'][number]>(useRemovals());
	const todoRows = $derived(justDone.rows(data.todos));
</script>

<svelte:head><title>{t('contact.title', { name: c.displayName })}</title></svelte:head>

<main class="mx-auto flex w-full max-w-working flex-col gap-5 px-4 py-6 md:px-6 md:py-8">
	<IdentityCard
		{data}
		{form}
		{otherContacts}
		{metLine}
		{isSelf}
		{archived}
		{logContact}
		{writeMoment}
		{addGiftIdea}
		{addTodo}
		{tracePath}
	/>

	<!-- Shows, sticking under the top bar, only once the identity card has gone by (docs/dev/05 §5.5). -->
	<JumpBar {data} />

	<NextWith {data} {form} rows={todoRows} {justDone}>
		{#snippet dateRow(row, what, href)}
			<AheadDateRow {row} {what} {href} avatar={false} />
		{/snippet}
	</NextWith>

	<RelationshipsSection {data} {form} {otherContacts} {showTogether} bind:tracingPath />

	<PhotosSection {data} {form} bind:view={photoView} />

	<!-- What happened beside what was written down; stacked, story first, below `lg`. -->
	<div class="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
		<!-- Keyed: what is being written about one person, and a form open on them, never follows to the next. -->
		{#key c.id}
			<StorySection bind:this={story} {data} {form} {otherContacts} />
			<NotesSection {data} {form} {otherContacts} />
		{/key}
	</div>

	<!-- Ideas, and what was given and received (docs/dev/02 §2.25). -->
	<GiftsSection bind:this={gifts} bind:open={addingGift} {data} {form} />
	<PlansSection {data} {form} writeMoment={(draft) => void story?.writeMomentFrom(draft)} />

	<TodosSection bind:this={todos} bind:open={addingTodo} {data} {form} rows={todoRows} {justDone} />

	<MentionsSection {data} />
</main>
