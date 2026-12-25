<script lang="ts">
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { SelectablePerson } from '#lib/people/select.js';
	import { checkQuickGift } from '#lib/stream/quick-forms.js';
	import QuickForm from './QuickForm.svelte';

	// A gift idea from the write field (docs/dev/02 §2.25.2).
	interface Props {
		people: SelectablePerson[];
		presetId: string | null;
		oncancel: () => void;
		onsaved: (person: SelectablePerson, href: string) => void;
	}
	let props: Props = $props();

	const t = useTranslate();
</script>

<QuickForm
	{...props}
	name={t('home.forms.gift')}
	action="addGift"
	section="gifts"
	errorKey="giftError"
	couldNotSave={t('errors.gift.couldNotSave')}
	personLabel={t('home.forms.forWhom')}
	titleLabel={t('home.forms.what')}
	placeholder={t('home.forms.whatPlaceholder')}
	choiceLabel={t('home.forms.forWhen')}
	choices={[
		{ value: 'any', label: t('home.forms.anyTime') },
		{ value: 'birthday', label: t('home.forms.birthday') },
		{ value: 'christmas', label: t('home.forms.christmas') }
	]}
	saveLabel={t('home.forms.saveIdea')}
	check={checkQuickGift}
	problems={{ person: t('home.forms.needPersonGift'), title: t('home.forms.needIdea') }}
	fields={(choice): Record<string, string> => ({
		state: 'idea',
		visibility: 'shared',
		...(choice === 'any' ? {} : { occasionChoice: choice })
	})}
/>
