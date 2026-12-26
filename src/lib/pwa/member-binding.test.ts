import { describe, expect, it } from 'bun:test';
import {
	SESSION_REFUSED,
	SESSION_REFUSED_HEADER,
	announceMember,
	bindingFor,
	readAnnouncedMember,
	sessionRefused
} from './member-binding';

describe('which member the device is bound to', () => {
	it('binds a device nobody was bound to yet, keeping what is there', () => {
		expect(bindingFor(null, 'm1')).toBe('bind');
	});

	it('keeps everything for the same member signing in again', () => {
		expect(bindingFor('m1', 'm1')).toBe('keep');
	});

	it('empties the device when another member signs in', () => {
		expect(bindingFor('m1', 'm2')).toBe('purge');
	});

	it('tells ids apart that differ only by case or a prefix', () => {
		expect(bindingFor('m1', 'M1')).toBe('purge');
		expect(bindingFor('m1', 'm10')).toBe('purge');
	});
});

const answer = (status: number, headers: Record<string, string> = {}) => ({
	status,
	headers: new Headers(headers)
});

describe('a session Stella refused', () => {
	it('is a 401 that carries Stella’s own mark', () => {
		expect(sessionRefused(answer(401, { [SESSION_REFUSED_HEADER]: SESSION_REFUSED }))).toBe(true);
	});

	it('is not a 401 from something in front of Stella', () => {
		expect(sessionRefused(answer(401))).toBe(false);
		expect(sessionRefused(answer(401, { 'www-authenticate': 'Basic' }))).toBe(false);
		expect(sessionRefused(answer(401, { [SESSION_REFUSED_HEADER]: '' }))).toBe(false);
	});

	it('is not any other status, marked or not', () => {
		for (const status of [200, 204, 302, 403, 404, 500, 503]) {
			expect(sessionRefused(answer(status))).toBe(false);
			expect(sessionRefused(answer(status, { [SESSION_REFUSED_HEADER]: SESSION_REFUSED }))).toBe(
				false
			);
		}
	});
});

describe('the announcement from a page', () => {
	it('round-trips the member id', () => {
		expect(readAnnouncedMember(announceMember('m1'))).toBe('m1');
	});

	it('rejects anything else', () => {
		expect(readAnnouncedMember('stella:member')).toBeNull();
		expect(readAnnouncedMember(null)).toBeNull();
		expect(readAnnouncedMember({ type: 'stella:member' })).toBeNull();
		expect(readAnnouncedMember({ type: 'stella:member', memberId: '' })).toBeNull();
		expect(readAnnouncedMember({ type: 'stella:member', memberId: 7 })).toBeNull();
		expect(readAnnouncedMember({ type: 'other', memberId: 'm1' })).toBeNull();
	});
});
