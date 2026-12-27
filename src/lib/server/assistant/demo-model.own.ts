import type { ActionWord, RawChange } from '../../assistant/reading';

// The demo model's cues for the slice 15 sentences (docs/dev/02 §2.28.16), one German and one English each.

const NAME = '(\\p{Lu}\\p{L}*)';
/** *Im Moment von gestern mit Lea steht Kino, richtig ist Theater*. */
const MOMENT_WRONG = new RegExp(
	`^(?:Im Moment (.+?) mit ${NAME} steht (.+?), richtig ist (.+)|In the moment with ${NAME} (.+?) it says (.+?), it should be (.+))$`,
	'u'
);
/** *Lösch den Moment von gestern mit Lea*. */
const MOMENT_OFF = new RegExp(
	`^(?:Lösche? den Moment (.+?) mit ${NAME}|Delete the moment with ${NAME} (.+))$`,
	'u'
);
/** *In der Notiz zu Lea steht Cello, richtig ist Geige*. */
const NOTE_WRONG = new RegExp(
	`^(?:In der Notiz zu ${NAME} steht (.+?), richtig ist (.+)|In the note on ${NAME} it says (.+?), it should be (.+))$`,
	'u'
);
/** *Beschreib Lea als Nachbarin mit Dackel*. */
const DESCRIBED = new RegExp(`^(?:Beschreibe? ${NAME} als|Describe ${NAME} as) (.+)$`, 'u');
/** *Das Geschlecht von Lea ist weiblich*. */
const GENDER = new RegExp(
	`^(?:Das Geschlecht von ${NAME} ist|The gender of ${NAME} is) (\\p{L}+)$`,
	'u'
);

/** *Lege den Kreis Wandergruppe an*. */
const CIRCLE_MADE = /^(?:Lege? den Kreis (.+?) an|Create the circle (.+))$/u;
/** *Der Kreis Chor heisst jetzt Kirchenchor*. */
const CIRCLE_RENAMED =
	/^(?:Der Kreis (.+?) heisst jetzt (.+)|The circle (.+?) is now called (.+))$/u;
/** *Lea ist im Kreis Chor jetzt Leiterin*. */
const CIRCLE_ROLE = new RegExp(
	`^(?:${NAME} ist im Kreis (.+?) jetzt (.+)|${NAME} is now (.+?) in the circle (.+))$`,
	'u'
);

const change = (action: ActionWord, fields: Partial<RawChange>): RawChange => ({
	...{ person: null, other: null, relation: null, text: null, when: null },
	...fields,
	action
});

/** The change one of these sentences asks for; none for any other. */
export function ownOf(sentence: string): RawChange[] {
	const moment = MOMENT_WRONG.exec(sentence);
	if (moment) {
		const [, when, person, was, now, ...english] = moment;
		return [
			change('moment_change', {
				person: person ?? english[0] ?? null,
				when: when ?? english[1] ?? null,
				text: `${was ?? english[2]} -> ${now ?? english[3]}`
			})
		];
	}
	const off = MOMENT_OFF.exec(sentence);
	if (off)
		return [
			change('moment_remove', { person: off[2] ?? off[3] ?? null, when: off[1] ?? off[4] ?? null })
		];
	const note = NOTE_WRONG.exec(sentence);
	if (note)
		return [
			change('note_change', {
				person: note[1] ?? note[4] ?? null,
				text: `${note[2] ?? note[5]} -> ${note[3] ?? note[6]}`
			})
		];
	const described = DESCRIBED.exec(sentence);
	if (described)
		return [
			change('describe', {
				person: described[1] ?? described[2] ?? null,
				text: described[3] ?? null
			})
		];
	const gender = GENDER.exec(sentence);
	if (gender)
		return [
			change('gender_set', { person: gender[1] ?? gender[2] ?? null, text: gender[3] ?? null })
		];
	return circlesOf(sentence);
}

/** A circle made or renamed, or somebody's role in one. */
function circlesOf(sentence: string): RawChange[] {
	const made = CIRCLE_MADE.exec(sentence);
	if (made) return [change('circle_create', { text: made[1] ?? made[2] ?? null })];
	const renamed = CIRCLE_RENAMED.exec(sentence);
	if (renamed)
		return [
			change('circle_rename', {
				text: `${renamed[1] ?? renamed[3]} -> ${renamed[2] ?? renamed[4]}`
			})
		];
	const role = CIRCLE_ROLE.exec(sentence);
	if (!role) return [];
	const [, de, circleDe, roleDe, en, roleEn, circleEn] = role;
	return [
		change('circle_role', {
			person: de ?? en ?? null,
			text: de ? `${circleDe} -> ${roleDe}` : `${circleEn} -> ${roleEn}`
		})
	];
}
