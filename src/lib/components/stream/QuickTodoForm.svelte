<script lang="ts">
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { SelectablePerson } from '#lib/people/select.js';
	import { checkQuickTodo, dueOnFor, type DueChoice } from '#lib/stream/quick-forms.js';
	import QuickForm from './QuickForm.svelte';

	// A to-do from the write field (docs/dev/02 §2.26).
	interface Props {
		people: SelectablePerson[];
		presetId: string | null;
		/** The writer's day, which *Today* means. */
		today: string;
		oncancel: () => void;
		onsaved: (person: SelectablePerson, href: string, setId: string | null) => void;
	}
	let { today, ...props }: Props = $props();

	const t = useTranslate();

	const choices: readonly { value: DueChoice; label: string }[] = $derived([
		{ value: 'today', label: t('home.forms.today') },
		{ value: 'tomorrow', label: t('home.forms.tomorrow') },
		{ value: 'week', label: t('home.forms.week') },
		{ value: 'none', label: t('home.forms.noDay') }
	]);
</script>

<QuickForm
	{...props}
	name={t('home.forms.todo')}
	action="addTodo"
	section="todos"
	errorKey="todoError"
	couldNotSave={t('errors.todo.couldNotSave')}
	personLabel={t('home.forms.aboutWhom')}
	titleLabel={t('home.forms.todoWhat')}
	placeholder={t('home.forms.todoPlaceholder')}
	choiceLabel={t('home.forms.byWhen')}
	choices={() => choices}
	saveLabel={t('home.forms.saveTodo')}
	check={checkQuickTodo}
	problems={{ person: t('home.forms.needPersonTodo'), title: t('home.forms.needTodo') }}
	fields={(choice) => ({
		visibility: 'shared',
		dueOn: dueOnFor(choices.find((c) => c.value === choice)?.value ?? 'none', today)
	})}
/>
