<script lang="ts">
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { SelectablePerson } from '#lib/people/select.js';
	import {
		birthdayKnown,
		checkQuickGift,
		giftWhenFields,
		type GiftChoice
	} from '#lib/stream/quick-forms.js';
	import QuickForm from './QuickForm.svelte';

	// A gift idea from the write field (docs/dev/02 §2.25.1).
	interface Props {
		people: SelectablePerson[];
		presetId: string | null;
		/** The writer's day, which *Birthday* and *Christmas* count from. */
		today: string;
		oncancel: () => void;
		onsaved: (person: SelectablePerson, href: string, setId: string | null) => void;
	}
	let { today, ...props }: Props = $props();

	const t = useTranslate();

	const GIFT_CHOICES: readonly GiftChoice[] = ['any', 'birthday', 'christmas'];
	const giftChoiceOf = (value: string): GiftChoice =>
		GIFT_CHOICES.find((c) => c === value) ?? 'any';

	function choices(person: SelectablePerson | undefined) {
		const birthday = birthdayKnown(person?.recordedBirth, today);
		return [
			{ value: 'any', label: t('home.forms.anyTime') },
			...(birthday ? [{ value: 'birthday', label: t('home.forms.birthday') }] : []),
			{ value: 'christmas', label: t('home.forms.christmas') }
		];
	}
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
	{choices}
	saveLabel={t('home.forms.saveIdea')}
	check={checkQuickGift}
	problems={{ person: t('home.forms.needPersonGift'), title: t('home.forms.needIdea') }}
	fields={(choice, person) => ({
		state: 'idea',
		visibility: 'shared',
		...giftWhenFields(giftChoiceOf(choice), person?.recordedBirth, today)
	})}
/>
