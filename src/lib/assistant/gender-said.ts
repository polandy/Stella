import type { Gender } from '../people/gender';

// A gender is taken only from a word that says it, never from a name, a pronoun or a role (docs/dev/02 §2.28.16).

const PLAIN: Record<Gender, string> = {
	female: 'weiblich|female',
	male: 'männlich|male',
	diverse: 'divers|diverse|non-?binary|nicht-?binär|nonbinär'
};
/** Words that are a role or a description anywhere else, so they count only beside the word *Geschlecht*. */
const BESIDE_GENDER: Record<Gender, string> = {
	female: 'frau|mädchen|woman|girl',
	male: 'mann|junge|man|boy',
	diverse: 'andere[sr]?|other'
};
const GENDER_WORD = /(?<!\p{L})(?:geschlecht|gender|sex)(?!\p{L})/iu;
const NEGATED = '(?:nicht|kein|keine|not|no longer)(?:\\s+(?:mehr|a|eine?))?\\s+';

const GENDER_KEYS = ['female', 'male', 'diverse'] as const satisfies readonly Gender[];

const says = (text: string, words: string) =>
	new RegExp(`(?<!\\p{L})(?<!${NEGATED})(?:${words})(?!\\p{L})`, 'iu').test(text);

/** The genders `text` says of somebody; one it denies is none. */
export function gendersIn(text: string): Gender[] {
	const isAsked = GENDER_WORD.test(text);
	return GENDER_KEYS.filter(
		(gender) => says(text, PLAIN[gender]) || (isAsked && says(text, BESIDE_GENDER[gender]))
	);
}

/** The gender the model read as `value`, if the member's own sentence says it; else the only one the sentence says. */
export function genderSaid(value: string, sentence: string): Gender | null {
	const said = gendersIn(sentence);
	const read = gendersIn(`gender ${value}`);
	return said.find((one) => read.includes(one)) ?? (read.length === 0 ? (said[0] ?? null) : null);
}
