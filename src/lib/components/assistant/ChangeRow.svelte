<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { IconName } from '#lib/components/ui/icons.js';
	import type { Effect, PreviewRow } from '#lib/assistant/preview.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import type { GiftOccasionPreset } from '#lib/gifts/gifts.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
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
		onopen: (field: 'edits' | 'days') => () => void;
		ontext: (text: string) => void;
		onday: (day: string) => void;
		onoccasion: (occasion: GiftOccasionPreset | null) => void;
		onperson: (key: string, id: string) => void;
		onnone: (key: string) => void;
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
		onday,
		onoccasion,
		onperson,
		onnone
	}: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;

	const KINDS = {
		'gift.idea': { icon: 'gift', label: 'assistant.kind.gift', data: 'gift' },
		'gift.given': { icon: 'gift', label: 'assistant.kind.giftGiven', data: 'gift' },
		'todo.add': { icon: 'todo', label: 'assistant.kind.todo', data: 'todo' },
		'note.add': { icon: 'note', label: 'assistant.kind.note', data: 'note' },
		'plan.add': { icon: 'explore', label: 'assistant.kind.plan', data: 'plan' },
		'date.add': { icon: 'calendar', label: 'assistant.kind.date', data: 'date' },
		'birthday.set': { icon: 'birthday', label: 'assistant.kind.birthday', data: 'birthday' },
		'school.set': { icon: 'school', label: 'assistant.kind.school', data: 'school' },
		moment: { icon: 'journal', label: 'assistant.kind.moment', data: undefined }
	} as const satisfies Partial<
		Record<PreviewRow['action'], { icon: IconName; label: string; data: string | undefined }>
	>;
	const byAction: Partial<Record<PreviewRow['action'], (typeof KINDS)[keyof typeof KINDS]>> = KINDS;

	// Every row `preview.ts` builds has its own entry.
	const kind = $derived(byAction[row.action] ?? KINDS.moment);
	const replaces = $derived(row.fields.some((field) => field.before !== null));
	const title = $derived(
		replaces && row.action === 'birthday.set'
			? t('assistant.kind.birthdayChange')
			: replaces && row.action === 'school.set'
				? t('assistant.kind.schoolChange')
				: t(kind.label)
	);
	const isMoment = $derived(row.action === 'moment');
	const checked = $derived(row.ticked && !row.blockedBy);
	const waiting = $derived(row.blockedBy === 'person' || row.blockedBy === 'giver');
	/** A row left out reads as such, one that asks something keeps its card. */
	const off = $derived(
		!checked && !waiting && row.blockedBy !== 'onRecord' && row.risk !== 'removes'
	);

	/** What the box keeps, for its name. */
	const summary = $derived.by(() => {
		const words = row.fields.find((field) =>
			['title', 'fact', 'task', 'label', 'school'].includes(field.name)
		);
		if (words) return words.after;
		const day = row.fields.find((field) => field.name === 'date')?.after ?? '';
		return /^\d{4}$/.test(day) ? t('assistant.bornIn', { year: day }) : day && dayLabel(i18n, day);
	});

	const firstName = (id: string) =>
		candidates.find((c) => c.id === id)?.firstName ?? names[id] ?? id;
	const listed = (words: readonly string[]) =>
		new Intl.ListFormat(i18n.intlLocale, { type: 'conjunction' }).format(words);

	function said(effect: Effect): string {
		switch (effect.type) {
			case 'given':
				return t('assistant.effect.given', { name: firstName(effect.personId) });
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
	{#if row.fields.length > 0}
		<dl
			class="mt-1 grid grid-cols-[5.4rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[6.75rem_minmax(0,1fr)]"
		>
			{#each row.fields as field (field.name)}
				<ChangeField
					{field}
					{names}
					{context}
					{candidates}
					{disabled}
					{onopen}
					{ontext}
					{onday}
					{onoccasion}
					{onperson}
					{onnone}
				/>
			{/each}
		</dl>
	{/if}
	{#if waiting}
		<p class="mt-1 text-xs text-fg-muted">{t('assistant.pickFirst')}</p>
	{/if}
	{#if row.blockedBy === 'onRecord'}
		<p class="mt-1 text-xs text-fg-muted">{t('assistant.onRecord')}</p>
	{/if}
	{#if row.effects.length > 0}
		<ul
			class="text-xs text-fg-muted {isMoment
				? 'mt-1 pr-9'
				: 'mt-2 border-t border-border-subtle pt-1.5'}"
		>
			{#each row.effects as effect (effect.type)}
				<li>{said(effect)}</li>
			{/each}
		</ul>
	{/if}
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
</li>
