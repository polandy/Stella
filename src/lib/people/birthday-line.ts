import { birthdayFact, type BirthdayFact } from './identity-card';

// What the birthday's fixed line in the dates editor offers in each state (docs/dev/02 §2.13.2).

export interface BirthdayHeld {
	birthday: string | null;
	estimatedBirthYear: string | null;
	muted: boolean;
	isDeceased: boolean;
	/** The birthday is on its way out, its undo window open. */
	leaving: boolean;
}

export interface BirthdayLine {
	fact: BirthdayFact;
	canEnter: boolean;
	canChange: boolean;
	showSwitch: boolean;
	switchOn: boolean;
}

/** While a removal is pending nothing may be entered, changed or switched: the removal would overtake it. A deceased person has no age and no reminder. */
export function birthdayLineOf(held: BirthdayHeld, today: string): BirthdayLine {
	if (held.leaving) {
		return { fact: null, canEnter: false, canChange: false, showSwitch: false, switchOn: false };
	}
	const fact = birthdayFact(held, today);
	const showSwitch = held.birthday !== null && !held.isDeceased;
	return {
		fact,
		canEnter: fact === null,
		canChange: fact !== null,
		showSwitch,
		switchOn: showSwitch && !held.muted
	};
}
