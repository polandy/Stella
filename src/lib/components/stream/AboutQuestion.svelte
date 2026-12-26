<script lang="ts">
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import NamesakeLine from '#lib/components/ui/NamesakeLine.svelte';
	import { INPUT } from '#lib/components/ui/inputs.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { MentionAudience } from '#lib/mentions/audience.js';
	import { usePeopleContext } from '#lib/people/context.svelte.js';
	import { tellApart } from '#lib/people/namesakes.js';
	import { capitalisedIfTypedLowercase, splitTypedName } from '#lib/people/new-person.js';
	import type { TypedName } from '#lib/people/new-person.js';
	import { filterPeople } from '#lib/people/select.js';
	import { deviceStorage, openedHere } from '#lib/share/opened-here.js';
	import { subjectPool } from '#lib/story/subjects.js';
	import type { ComposerCandidate } from '#lib/stream/composer-state.js';
	import { namedInText } from '#lib/stream/composer-subjects.js';

	// *Who is it about?*, asked when Save is pressed with nobody named (docs/dev/02 §2.22.1).

	interface Props {
		candidates: readonly ComposerCandidate[];
		visibility: MentionAudience;
		body: string;
		memberId: string;
		onchoose: (id: string) => void;
		onclose: () => void;
		/** Without it a name nobody has is only said so. */
		onaddnew?: ((name: TypedName) => void) | undefined;
	}
	let { candidates, visibility, body, memberId, onchoose, onclose, onaddnew }: Props = $props();

	const t = useTranslate();
	const uid = $props.id();
	const headingId = `${uid}-heading`;
	const listId = `${uid}-list`;
	const RECENT_SHOWN = 5;

	let query = $state('');
	let highlighted = $state(0);

	// Everyone the author sees: a private person in a shared moment is then held back by the usual hint.
	const everyone = $derived(subjectPool([], candidates, 'private'));
	const inText = $derived(
		namedInText(
			body,
			candidates,
			new Set(subjectPool([], candidates, visibility).map((p) => p.id)),
			[]
		)
	);
	const recent = $derived(openedHere(deviceStorage, memberId).load());
	const recentPeople = $derived(
		recent.flatMap((id) => everyone.find((p) => p.id === id) ?? []).slice(0, RECENT_SHOWN)
	);
	const typed = $derived(query.trim());
	const matches = $derived(typed ? filterPeople(typed, everyone) : []);
	const peopleContext = usePeopleContext();
	const namesakes = $derived(tellApart(everyone, peopleContext()));

	function addNew() {
		const { firstName, lastName } = splitTypedName(typed);
		onaddnew?.({
			firstName: capitalisedIfTypedLowercase(firstName),
			lastName: capitalisedIfTypedLowercase(lastName)
		});
	}

	function onKeydown(event: KeyboardEvent) {
		if (matches.length === 0) return;
		const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
		if (step) highlighted = (highlighted + step + matches.length) % matches.length;
		else if (event.key === 'Enter') onchoose(matches[highlighted]!.id);
		else return;
		event.preventDefault();
		document.getElementById(`${uid}-${highlighted}`)?.scrollIntoView({ block: 'nearest' });
	}

	const chip =
		'tap-target inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border border-border bg-card px-3 text-sm text-fg hover:bg-card-hover pointer-coarse:min-h-11';
	const dashed = `${chip} border-dashed`;
</script>

<dialog
	{@attach (dialog: HTMLDialogElement) => dialog.showModal()}
	oncancel={(event) => {
		event.preventDefault();
		onclose();
	}}
	onclick={(event) => event.target === event.currentTarget && onclose()}
	aria-labelledby={headingId}
	class="mt-auto mb-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-app border border-border bg-card p-0 text-fg shadow-pop backdrop:bg-bg-sunken/70 backdrop:backdrop-blur-sm md:m-auto md:max-w-[28rem] md:rounded-app"
	data-testid="about-question"
>
	<div class="flex flex-col gap-3 p-4">
		<h2 id={headingId} class="text-lg font-semibold text-fg">{t('composer.aboutQuestion')}</h2>

		{#if inText.length}
			<div class="flex flex-wrap items-center gap-2">
				<span class="text-xs text-fg-muted">{t('composer.aboutInText')}</span>
				{#each inText as { person, label } (person.id)}
					<button
						type="button"
						onclick={() => onchoose(person.id)}
						aria-label={t('composer.suggestPerson', { name: person.displayName })}
						class={dashed}
					>
						<Icon name="add" size={12} />{label}
					</button>
				{/each}
			</div>
		{/if}

		<!-- svelte-ignore a11y_autofocus -- the dialog would else focus its first chip -->
		<input
			autofocus
			type="text"
			role="combobox"
			autocomplete="off"
			aria-label={t('composer.aboutType')}
			aria-expanded={matches.length > 0}
			aria-controls={listId}
			aria-activedescendant={matches.length ? `${uid}-${highlighted}` : undefined}
			placeholder={t('composer.aboutType')}
			value={query}
			oninput={(event) => {
				query = event.currentTarget.value;
				highlighted = 0;
			}}
			onkeydown={onKeydown}
			class="{INPUT} w-full pointer-coarse:min-h-11"
		/>

		<div id={listId} role="listbox" class="max-h-56 overflow-y-auto empty:hidden">
			{#each matches as person, i (person.id)}
				{@const namesake = namesakes.get(person.id)}
				<button
					type="button"
					role="option"
					id="{uid}-{i}"
					aria-selected={i === highlighted}
					data-name={person.displayName}
					tabindex="-1"
					onclick={() => onchoose(person.id)}
					class="flex min-h-9 w-full items-center gap-2.5 rounded-control px-2.5 py-1.5 text-left text-sm text-fg aria-selected:bg-primary-soft pointer-coarse:min-h-11"
				>
					<Avatar
						id={person.id}
						name={person.displayName}
						avatarPhotoId={person.avatarPhotoId}
						size={22}
					/>
					<span class="min-w-0">
						<span class="block truncate">{person.displayName}</span>
						{#if namesake}<NamesakeLine distinction={namesake} />{/if}
					</span>
				</button>
			{/each}
		</div>

		{#if !typed && recentPeople.length}
			<div class="flex flex-wrap items-center gap-2">
				<span class="w-full text-xs text-fg-muted">{t('composer.aboutRecent')}</span>
				{#each recentPeople as person (person.id)}
					<button type="button" onclick={() => onchoose(person.id)} class={chip}>
						<Avatar
							id={person.id}
							name={person.displayName}
							avatarPhotoId={person.avatarPhotoId}
							size={20}
						/>
						<span class="min-w-0 truncate">{person.displayName}</span>
					</button>
				{/each}
			</div>
		{:else if typed && matches.length === 0}
			<div class="flex flex-wrap items-center gap-2">
				<p class="text-sm text-fg-muted" role="status">{t('composer.aboutNoMatch')}</p>
				{#if onaddnew}
					<button type="button" onclick={addNew} class={dashed}>
						<Icon name="add" size={12} />{t('composer.aboutAddNew')}
					</button>
				{/if}
			</div>
		{/if}

		<div class="flex justify-end">
			<Button variant="ghost" type="button" onclick={onclose} class="pointer-coarse:min-h-11">
				{t('common.cancel')}
			</Button>
		</div>
	</div>
</dialog>
