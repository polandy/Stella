<script lang="ts">
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { Exclusion } from '#lib/relationships/exclusions.js';
	import { exclusionLabel, relationshipTypeLabel } from '#lib/relationships/labels.js';
	import { groupByExclusion } from '#lib/relationships/picker-groups.js';
	import { INPUT } from '../ui/inputs';
	import type { RelationshipChoices } from './types';

	// Both directions of an asymmetric type (docs/dev/02 §2.4), ruled-out entries greyed under why; read, not bound, as a bound unmatched value posts no type, and `selected` survives regrouping.

	interface Props {
		choices: RelationshipChoices;
		/** The entry picked, or empty while the field stands untouched on its first one. */
		chosen: string;
		/** Why an entry is ruled out for everyone picked, or null when it is not. */
		forEveryone: (option: RelationshipChoices[number]) => Exclusion | null;
		nameOfContact: (contactId: string) => string;
		onchoose: (value: string) => void;
	}
	let { choices, chosen, forEveryone, nameOfContact, onchoose }: Props = $props();

	const t = useTranslate();
</script>

<select name="typeChoice" onchange={(event) => onchoose(event.currentTarget.value)} class={INPUT}>
	{#each groupByExclusion(choices, forEveryone) as group (group.options[0].value)}
		{#if group.exclusion}
			<optgroup
				label={t('relationships.blocked.group', {
					reason: exclusionLabel(t, group.exclusion, nameOfContact)
				})}
			>
				{#each group.options as option (option.value)}
					<option value={option.value} selected={option.value === chosen} disabled>
						{relationshipTypeLabel(t, option.type, option.side)}
					</option>
				{/each}
			</optgroup>
		{:else}
			{#each group.options as option (option.value)}
				<option value={option.value} selected={option.value === chosen}>
					{relationshipTypeLabel(t, option.type, option.side)}
				</option>
			{/each}
		{/if}
	{/each}
</select>
