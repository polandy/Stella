<script lang="ts" module>
	import { showOpenedForm } from '#lib/motion/scroll.svelte.js';
	import type { PersonForm, PersonPageData } from './types';

	/** A card whose add form these actions can open. */
	export interface OpenableCardProps {
		data: PersonPageData;
		form: PersonForm;
		open: boolean;
	}

	/** Takes the reader to a form asked for again; one just opened has done so itself. */
	export function refocusOpenForm(card: HTMLElement | null, form: string): void {
		const field = card?.querySelector<HTMLElement>(`${form} input[name="title"]`);
		if (card && field) showOpenedForm(card, field);
	}
</script>

<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { giftIdeaPath } from '#lib/gifts/card.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { newTodoPath } from '#lib/todos/todos.js';

	// *Write*, *Gift idea* and *To-do* at the top of a person's page (docs/dev/design/screens/person.md).
	let {
		contactId,
		writeMoment,
		addGiftIdea,
		addTodo
	}: {
		contactId: string;
		writeMoment: () => void;
		addGiftIdea: () => void;
		addTodo: () => void;
	} = $props();

	const t = useTranslate();

	// Done on this page, but still links for no-script or a new tab.
	function inPlace(action: () => void) {
		return (event: MouseEvent) => {
			if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
				return;
			event.preventDefault();
			action();
		};
	}
	// Narrow sides and a full touch height while the card keeps its phone layout.
	const ACTION = 'min-h-11 px-1! @min-[48rem]/identity:min-h-0 @min-[48rem]/identity:px-3.5!';
	// Below 360 px the words need the icons' room.
	const SECOND_ACTION = `${ACTION} max-[360px]:[&>svg]:hidden`;
</script>

<Button
	variant="primary"
	icon="journal"
	href="/contacts/{contactId}/journal"
	label={t('contact.write')}
	onclick={inPlace(writeMoment)}
	class={ACTION}
>
	{t('contact.actions.write')}
</Button>
<Button
	icon="gift"
	href={giftIdeaPath(contactId)}
	onclick={inPlace(addGiftIdea)}
	class={SECOND_ACTION}
>
	{t('contact.actions.giftIdea')}
</Button>
<Button icon="todo" href={newTodoPath(contactId)} onclick={inPlace(addTodo)} class={SECOND_ACTION}>
	{t('contact.actions.todo')}
</Button>
