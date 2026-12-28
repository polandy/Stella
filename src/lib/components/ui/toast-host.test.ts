import { describe, expect, test } from 'bun:test';
import { toastHost, type HostDocument } from './toast-host';

const home = { name: 'home' };
const first = { name: 'first' };
const second = { name: 'second' };

function doc(modals: object[], focusedIn: object | null): HostDocument<object> {
	return {
		activeElement: { closest: (selector) => (selector === 'dialog:modal' ? focusedIn : null) },
		querySelectorAll: (selector) => (selector === 'dialog:modal' ? modals : [])
	};
}

describe('toastHost', () => {
	test('stays home with no modal dialog open', () => {
		expect(toastHost(doc([], null), home)).toBe(home);
	});

	test('moves into the open modal dialog', () => {
		expect(toastHost(doc([first], null), home)).toBe(first);
	});

	test('takes the dialog holding focus over a later one', () => {
		expect(toastHost(doc([first, second], first), home)).toBe(first);
	});

	test('takes the last dialog when focus is in none', () => {
		expect(toastHost(doc([first, second], null), home)).toBe(second);
	});

	test('takes the last dialog when nothing has focus', () => {
		expect(toastHost({ ...doc([first, second], null), activeElement: null }, home)).toBe(second);
	});
});
