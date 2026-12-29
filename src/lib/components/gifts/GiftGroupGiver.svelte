<script lang="ts">
	import { enhance } from '#lib/forms/enhance.js';
	import GiftGiversField from '#lib/components/person/GiftGiversField.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { awaitsGiver } from '#lib/gifts/group-panel.js';
	import type { GiverSuggestion } from '#lib/gifts/giver-suggestions.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { SelectablePerson } from '#lib/people/select.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { savedEnhance } from '#lib/undo/saved.js';
	import type { GiftGroupView } from '../../../routes/(app)/contacts/[id]/gift-group-view';

	// *Assign…* in *Who has it?* (docs/dev/02 §2.25.11): one giver for every idea nobody gives yet.
	interface Props {
		group: GiftGroupView;
		members: GiftGroupView['members'];
		people: SelectablePerson[];
		household: readonly GiverSuggestion[];
		/** The other members' own people, whom the author may keep it from (§2.25.10). */
		keepFrom: readonly string[];
		selfContactId: string | null;
		onDone: () => void;
	}
	let { group, members, people, household, keepFrom, selfContactId, onDone }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();
	let givers = $state<string[]>([]);
	let kept = $state(true);

	const waiting = $derived(members.filter(awaitsGiver));
	const left = $derived(members.filter((m) => !awaitsGiver(m)));
	const keptNames = $derived(
		waiting.filter((m) => m.mine && keepFrom.includes(m.contactId)).map((m) => m.name)
	);
	const names = (list: readonly string[]) =>
		new Intl.ListFormat(i18n.intlLocale, { type: 'conjunction' }).format(list);
	const asksSurprise = $derived(
		group.visibility === 'shared' && keptNames.length > 0 && givers.length > 0
	);

	// An action keeps its first argument: the arrow reads the count at submit.
	const assigned = $derived(
		savedEnhance(removals, t('gifts.group.assigned', { count: waiting.length }), onDone)
	);
</script>

<form
	method="POST"
	action="?/assignGroupGiver"
	use:enhance={(input) => assigned(input)}
	class="flex min-h-80 flex-col gap-3"
	data-testid="gift-group-giver"
>
	<input type="hidden" name="groupId" value={group.id} />
	<GiftGiversField
		bind:values={givers}
		label={t('gifts.giver.who')}
		ties={[]}
		{household}
		{people}
		recipientId=""
		leftOut={waiting.map((m) => m.contactId)}
		{selfContactId}
	/>
	{#if left.length}
		<p class="text-xs text-fg-muted" data-testid="gift-group-giver-left">
			{t('gifts.group.giverLeft', { names: names(left.map((m) => m.name)) })}
		</p>
	{/if}
	{#if asksSurprise}
		<label class="flex items-center justify-between gap-2 text-sm text-fg">
			{t('gifts.assign.keep', { name: names(keptNames) })}
			<input type="checkbox" bind:checked={kept} />
		</label>
		<input type="hidden" name="surprise" value={kept ? 'kept' : 'open'} />
	{/if}
	<!-- The height above leaves the search list room to open downwards inside the sheet. -->
	<div class="mt-auto flex justify-end gap-2">
		<Button variant="ghost" size="sm" type="button" onclick={onDone}>{t('common.cancel')}</Button>
		<Button variant="primary" size="sm" disabled={givers.length === 0 || waiting.length === 0}>
			{t('gifts.assign.save')}
		</Button>
	</div>
</form>
