<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { IconName } from '#lib/components/ui/icons.js';
	import {
		dayOf,
		isWaiting,
		titleOf,
		wordsOf,
		type Blocked,
		type Effect,
		type PreviewField,
		type PreviewRow
	} from '#lib/assistant/preview.js';
	import { fullDay } from '#lib/assistant/when.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import type { GiftOccasionPreset } from '#lib/gifts/gifts.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { MessageKey } from '#lib/i18n/translate.js';
	import type { Distinction } from '#lib/people/namesakes.js';
	import type { ComposerCandidate } from '#lib/stream/composer-state.js';
	import ChangeField from './ChangeField.svelte';
	import PersonPick from './PersonPick.svelte';

	// One change before it is written (docs/dev/02 §2.28.1): what it is, whom it is about, its fields and what else changes, the box at the right end.

	interface Props {
		row: PreviewRow;
		names: Readonly<Record<string, string>>;
		context: Readonly<Record<string, Distinction>>;
		candidates: readonly ComposerCandidate[];
		/** The text changed since it was read, so nothing here is filed. */
		disabled: boolean;
		ontoggle: () => void;
		onopen: (field: 'edits' | 'days', of: PreviewField) => () => void;
		ontext: (text: string, of: PreviewField) => void;
		/** One of a field's options, by its value. */
		onchoice: (value: string, of: PreviewField) => void;
		onday: (day: string) => void;
		onoccasion: (occasion: GiftOccasionPreset | null) => void;
		onperson: (key: string, id: string) => void;
		onnone: (key: string) => void;
		/** Add the gift idea or the to-do the words say, where no record fits them. */
		oninstead: (key: string) => void;
	}
	let {
		row,
		names,
		context,
		candidates,
		disabled,
		ontoggle,
		onopen,
		ontext,
		onchoice,
		onday,
		onoccasion,
		onperson,
		onnone,
		oninstead
	}: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;

	const KINDS = {
		'gift.idea': { icon: 'gift', data: 'gift' },
		'gift.given': { icon: 'gift', data: 'gift' },
		'todo.add': { icon: 'todo', data: 'todo' },
		'note.add': { icon: 'note', data: 'note' },
		'plan.add': { icon: 'explore', data: 'plan' },
		'date.add': { icon: 'calendar', data: 'date' },
		'birthday.set': { icon: 'birthday', data: 'birthday' },
		'school.set': { icon: 'school', data: 'school' },
		'name.set': { icon: 'rename', data: 'name' },
		'person.died': { icon: 'calendar', data: 'death' },
		'phone.set': { icon: 'call', data: 'phone' },
		'phone.remove': { icon: 'call', data: 'phone' },
		'email.set': { icon: 'letter', data: 'email' },
		'email.remove': { icon: 'letter', data: 'email' },
		'address.set': { icon: 'home', data: 'address' },
		'address.remove': { icon: 'home', data: 'address' },
		'url.set': { icon: 'link', data: 'url' },
		'url.remove': { icon: 'link', data: 'url' },
		'social.set': { icon: 'other', data: 'social' },
		'social.remove': { icon: 'other', data: 'social' },
		'job.set': { icon: 'work', data: 'job' },
		'job.remove': { icon: 'work', data: 'job' },
		'relationship.set': { icon: 'link', data: 'relationship' },
		'relationship.end': { icon: 'unlink', data: 'relationship' },
		'relationship.remove': { icon: 'unlink', data: 'relationship' },
		'circle.join': { icon: 'circles', data: 'circle' },
		'circle.leave': { icon: 'circles', data: 'circle' },
		'tag.add': { icon: 'other', data: 'tag' },
		'tag.remove': { icon: 'other', data: 'tag' },
		'gift.markBought': { icon: 'gift', data: 'gift' },
		'gift.markGiven': { icon: 'gift', data: 'gift' },
		'gift.remove': { icon: 'gift', data: 'gift' },
		'todo.tick': { icon: 'todo', data: 'todo' },
		'todo.remove': { icon: 'todo', data: 'todo' },
		'plan.done': { icon: 'explore', data: 'plan' },
		'plan.remove': { icon: 'explore', data: 'plan' },
		'note.remove': { icon: 'note', data: 'note' },
		'date.remove': { icon: 'calendar', data: 'date' },
		moment: { icon: 'journal', data: undefined }
	} as const satisfies Record<PreviewRow['action'], { icon: IconName; data: string | undefined }>;

	const kind = $derived(KINDS[row.action]);
	const title = $derived(
		t(
			titleOf(
				row.action,
				row.fields.some((field) => field.before !== null)
			)
		)
	);
	const isMoment = $derived(row.action === 'moment');
	/** Why the row cannot be saved, where the row says so; `wrong` is the member's to put right. */
	const BLOCKED = {
		onRecord: { say: 'assistant.onRecord', wrong: false },
		gone: { say: 'assistant.gone', wrong: false },
		sharedHome: { say: 'assistant.sharedHome', wrong: false },
		noName: { say: 'errors.contact.emptyName', wrong: true },
		checkDay: { say: 'errors.date.checkDay', wrong: true },
		choose: { say: 'assistant.chooseFirst', wrong: false },
		noLink: { say: 'assistant.noLink', wrong: false },
		notMine: { say: 'assistant.notMine', wrong: false },
		badValue: { say: 'assistant.badValue', wrong: true },
		// Today's own words, in the row.
		refused: null,
		other: null,
		person: null,
		giver: null,
		empty: null,
		noPerson: null,
		// Told by its own sentence, which names the words and the person.
		noRecord: null
	} as const satisfies Record<Blocked, { say: MessageKey; wrong: boolean } | null>;
	const blocked = $derived(row.blockedBy && BLOCKED[row.blockedBy]);
	/** The words nothing was found for, and what they were looked for as. */
	const NOUNS = {
		'gift.markBought': 'gift',
		'gift.markGiven': 'gift',
		'gift.remove': 'gift',
		'todo.tick': 'todo',
		'todo.remove': 'todo',
		'plan.done': 'plan',
		'plan.remove': 'plan',
		'note.remove': 'note',
		'date.remove': 'date'
	} as const;
	const nothingFound = $derived.by(() => {
		const noun = Object.entries(NOUNS).find(([action]) => action === row.action)?.[1];
		const choice = row.person?.choice;
		if (row.blockedBy !== 'noRecord' || !noun || choice?.status !== 'known') return null;
		const text = row.fields.find((one) => one.name !== 'record')?.after ?? '';
		return t(`assistant.noRecord.${noun}`, { text, name: firstName(choice.id) });
	});
	/** A row with no record has no fields: its sentence says it all. */
	const shownFields = $derived(row.blockedBy === 'noRecord' ? [] : row.fields);
	/** Rows with nothing to keep or leave have no box. */
	const boxless = $derived(
		row.blockedBy === 'noLink' || row.blockedBy === 'noRecord' || row.blockedBy === 'notMine'
	);
	const checked = $derived(row.ticked && !row.blockedBy);
	const waiting = $derived(isWaiting(row.blockedBy));
	/** A row left out reads as such, one that asks something keeps its card. */
	const off = $derived(!checked && !waiting && !blocked && !row.refusal && row.risk !== 'removes');

	/** What the box keeps, for its name. */
	const summary = $derived.by(() => {
		const words = wordsOf(row);
		if (words) return words;
		const day = dayOf(row);
		if (!day) return row.action === 'person.died' ? title : '';
		return /^\d{4}$/.test(day) ? t('assistant.bornIn', { year: day }) : dayLabel(i18n, day);
	});

	const firstName = (id: string) =>
		candidates.find((c) => c.id === id)?.firstName ?? names[id] ?? id;
	const listed = (words: readonly string[]) =>
		new Intl.ListFormat(i18n.intlLocale, { type: 'conjunction' }).format(words);

	function said(effect: Effect): string {
		switch (effect.type) {
			case 'given':
				return t('assistant.effect.given', { name: firstName(effect.personId) });
			case 'stillFound':
				return t('assistant.effect.stillFound', {
					name: firstName(effect.personId),
					former: effect.name
				});
			case 'livesWith': {
				const others = listed(effect.names);
				const { choice } = row.person ?? {};
				const name = choice?.status === 'known' ? firstName(choice.id) : '';
				return effect.scope === 'only'
					? t('assistant.effect.livesWith.only', { name, others, count: effect.names.length })
					: t('assistant.effect.livesWith.everyone', { others });
			}
			case 'fromIdea':
				return t('assistant.effect.fromIdea', { on: fullDay(i18n, effect.on) });
			case 'bothPages':
				return t('assistant.effect.bothPages');
			case 'timeLost':
				return t('assistant.effect.timeLost', { words: effect.words });
			case 'worksOut': {
				const { role, via, differs } = effect;
				const name = firstName(effect.personId);
				const params = { name, role, via: via.length ? listed(via) : null };
				return t(
					differs ? 'assistant.effect.worksOutDiffers' : 'assistant.effect.worksOut',
					params
				);
			}
			case 'died':
				return t('dates.died.hint');
			case 'widows':
				return t(
					effect.kind === 'marriage' ? 'dates.died.widowsMarriage' : 'dates.died.widowsPartnership',
					{ name: effect.name }
				);
			case 'keptWith':
				return t('assistant.moment.kept', {
					also: effect.also,
					names: listed(effect.personIds.map(firstName)),
					open: effect.open.length ? listed(effect.open) : null
				});
			case 'noPerson':
				return t(effect.open ? 'assistant.pickFirst' : 'assistant.moment.noPerson');
			case 'onlyChanges':
				return t('assistant.moment.onlyChanges');
			case 'onlyRemovals':
				return t('assistant.moment.onlyRemovals');
		}
	}
</script>

<li
	class="relative rounded-app border p-3 {off
		? 'border-dashed border-border'
		: row.risk === 'removes'
			? 'border-danger bg-card'
			: 'border-border-subtle bg-card'} {disabled ? 'opacity-60' : ''}"
	data-proposal={kind.data}
	data-given={row.action === 'gift.given' || undefined}
	data-testid={isMoment ? 'proposal-moment-row' : undefined}
>
	<p
		class="flex items-center gap-1.5 pr-9 text-xs font-semibold {row.risk === 'removes'
			? 'text-danger'
			: 'text-fg-muted'}"
	>
		<Icon
			name={kind.icon}
			size={14}
			class="shrink-0 {row.risk === 'removes' ? '' : 'text-primary'}"
		/>
		{title}
	</p>
	{#if row.person}
		{@const person = row.person}
		<div class="mt-1.5 pr-9">
			<PersonPick
				choice={person.choice}
				variant="header"
				{names}
				{context}
				{candidates}
				{disabled}
				onpick={(id) => onperson(person.key, id)}
			/>
		</div>
	{/if}
	{#if shownFields.length > 0}
		<dl
			class="mt-1 grid grid-cols-[5.4rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[6.75rem_minmax(0,1fr)]"
		>
			{#each shownFields as field (field.name)}
				<ChangeField
					{field}
					{names}
					{context}
					{candidates}
					{disabled}
					onopen={(what) => onopen(what, field)}
					ontext={(text) => ontext(text, field)}
					onchoice={(value) => onchoice(value, field)}
					{onday}
					{onoccasion}
					{onperson}
					{onnone}
				/>
			{/each}
		</dl>
	{/if}
	{#if waiting && !blocked}
		<p class="mt-1 text-xs text-fg-muted">{t('assistant.pickFirst')}</p>
	{/if}
	{#if blocked}
		<p class="mt-1 text-xs {blocked.wrong ? 'text-danger' : 'text-fg-muted'}">{t(blocked.say)}</p>
	{/if}
	{#if nothingFound}
		<p class="mt-1 text-sm break-words text-fg-muted" data-testid="proposal-no-record">
			{nothingFound}
		</p>
		{#if row.instead}
			<button
				type="button"
				{disabled}
				onclick={() => oninstead(row.key)}
				class="tap-target mt-2 inline-flex min-h-8 items-center rounded-app border border-border bg-card px-3 text-sm font-semibold text-fg hover:bg-primary-soft disabled:opacity-60"
				data-testid="proposal-instead"
			>
				{t('assistant.addInstead')}
			</button>
		{/if}
	{/if}
	{#if row.refusal}
		<p class="mt-1 text-xs text-danger" data-testid="proposal-refusal">{row.refusal}</p>
	{/if}
	{#if row.effects.length > 0}
		<ul
			class="text-xs text-fg-muted {isMoment
				? 'mt-1 pr-9'
				: 'mt-2 border-t border-border-subtle pt-1.5'}"
		>
			{#each row.effects as effect (effect.type)}
				{@const differs = effect.type === 'worksOut' && effect.differs}
				<li class={differs ? 'mt-1 rounded-app bg-warning-soft px-2 py-1 text-fg' : ''}>
					{said(effect)}
				</li>
			{/each}
		</ul>
	{/if}
	{#if !boxless}
		<label class="absolute top-0.5 right-0.5 grid size-11 cursor-pointer place-items-center">
			<input
				type="checkbox"
				{checked}
				disabled={disabled || row.locked || row.blockedBy !== null}
				onchange={ontoggle}
				aria-label={isMoment ? t('assistant.keepMoment') : t('assistant.keep', { text: summary })}
				class="size-5"
				data-testid={isMoment ? 'proposal-moment' : undefined}
			/>
		</label>
	{/if}
</li>
