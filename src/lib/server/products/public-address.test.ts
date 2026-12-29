import { describe, expect, it } from 'bun:test';
import { isPublicAddress, pictureAddress } from './public-address';

describe('pictureAddress', () => {
	it('takes an https address on a named host, unchanged', () => {
		for (const raw of [
			'https://i5.walmartimages.com/asr/a.jpeg?odnHeight=450',
			'https://portal.dnb.de/opac/mvb/cover?isbn=4002051741938',
			'https://media.example.com./a.jpg'
		]) {
			expect(pictureAddress(raw)?.href).toBe(raw);
		}
	});

	it('refuses what is not an address or not https', () => {
		for (const raw of [
			'http://media.example.com/a.jpg',
			'ftp://media.example.com/a.jpg',
			'not an address',
			''
		]) {
			expect(pictureAddress(raw)).toBeNull();
		}
	});

	it('refuses a user, a password or a port', () => {
		for (const raw of [
			'https://user:secret@media.example.com/a.jpg',
			'https://user@media.example.com/a.jpg',
			'https://:secret@media.example.com/a.jpg',
			'https://media.example.com:8443/a.jpg'
		]) {
			expect(pictureAddress(raw)).toBeNull();
		}
	});

	it('refuses an IP address as the host, however it is written', () => {
		for (const raw of [
			'https://10.0.0.1/a.jpg',
			'https://127.0.0.1/a.jpg',
			'https://127.0.0.1./a.jpg',
			'https://0x7f.0.0.1/a.jpg',
			'https://2130706433/a.jpg',
			'https://8.8.8.8/a.jpg',
			'https://[::1]/a.jpg',
			'https://[::ffff:10.0.0.1]/a.jpg'
		]) {
			expect(pictureAddress(raw)).toBeNull();
		}
	});

	it('refuses a single-word host, however its dots are written', () => {
		for (const raw of [
			'https://localhost/a.jpg',
			'https://localhost./a.jpg',
			'https://nas./a.jpg',
			'https://localhost../a.jpg',
			'https://.localhost/a.jpg',
			'https://.nas/a.jpg',
			'https://nas%2E%2E/a.jpg'
		]) {
			expect(pictureAddress(raw)).toBeNull();
		}
	});
});

describe('isPublicAddress', () => {
	const expectAll = (verdict: boolean, addresses: string[]) => {
		for (const ip of addresses) {
			expect([ip, isPublicAddress(ip)]).toEqual([ip, verdict]);
		}
	};

	it('takes addresses of the public internet, right up to each reserved range', () => {
		expectAll(true, [
			'8.8.8.8',
			'193.175.100.221',
			'93.184.216.34',
			'1.0.0.0',
			'9.255.255.255',
			'11.0.0.0',
			'100.63.255.255',
			'100.128.0.1',
			'126.255.255.255',
			'128.0.0.0',
			'169.253.255.255',
			'169.255.0.0',
			'172.15.255.255',
			'172.32.0.1',
			'192.0.1.0',
			'192.0.3.0',
			'192.0.78.9',
			'192.167.255.255',
			'192.169.0.0',
			'198.17.255.255',
			'198.20.0.1',
			'198.51.99.1',
			'198.51.101.0',
			'203.0.112.255',
			'203.0.114.7',
			'223.255.255.255',
			'93.255.255.255'
		]);
	});

	it('refuses this network, private, loopback, link-local and carrier addresses', () => {
		expectAll(false, [
			'0.0.0.0',
			'0.255.255.255',
			'10.0.0.1',
			'10.255.255.255',
			'100.64.0.1',
			'100.127.255.255',
			'127.0.0.1',
			'127.255.255.255',
			'169.254.0.0',
			'169.254.169.254',
			'172.16.0.1',
			'172.31.255.255',
			'192.168.0.0',
			'192.168.1.10'
		]);
	});

	it('refuses reserved, documentation, benchmark and multicast addresses', () => {
		expectAll(false, [
			'192.0.0.8',
			'192.0.2.1',
			'198.18.0.1',
			'198.19.255.255',
			'198.51.100.7',
			'203.0.113.9',
			'224.0.0.1',
			'255.255.255.255'
		]);
	});

	it('refuses whatever is not a plain IPv4 address', () => {
		expectAll(false, [
			'256.1.1.1',
			'8.256.1.1',
			'8.8.256.1',
			'8.8.8.256',
			'01.2.3.4',
			'8.08.8.8',
			'8.8.010.8',
			'8.8.8.00',
			'1.2.3',
			'8.8.8.8.8',
			' 8.8.8.8',
			'8.8.8.8 ',
			'8.8.8.8\n',
			'',
			'media.example.com',
			'::1',
			'2a00:1450:4001:81b::200e',
			'::ffff:10.0.0.1',
			'::ffff:8.8.8.8',
			'fe80::1%eth0'
		]);
	});
});
