import {
	createServer,
	request,
	type IncomingMessage,
	type Server,
	type ServerResponse
} from 'node:http';
import type { AddressInfo } from 'node:net';

// A stand-in login proxy (forward auth, like Authelia) in front of the app, run inside the spec that needs it; its login page is another origin.

/** How it turns away what is not a page load: a redirect to the login, or a bare 401. */
export type TurnsAway = 'redirect' | '401';

export interface LoginProxy {
	/** Stella's address as the browser knows it. */
	url: string;
	/** Its own session ends; Stella's lives on. */
	endSession(): void;
	/** Turns away these paths only, so that nothing else the page asks for can show the session has ended. */
	turnAwayOnly(...paths: string[]): void;
	/** How often its login page was shown. */
	logins(): number;
	close(): Promise<void>;
}

const LOOPBACK = '127.0.0.1';

async function listen(server: Server): Promise<string> {
	await new Promise<void>((resolve) => server.listen(0, LOOPBACK, resolve));
	return `http://${LOOPBACK}:${(server.address() as AddressInfo).port}`;
}

const close = (server: Server) =>
	new Promise<void>((resolve) => {
		server.close(() => resolve());
		server.closeAllConnections();
	});

function forward(app: URL, incoming: IncomingMessage, outgoing: ServerResponse): void {
	const headers = { ...incoming.headers, host: app.host };
	if (headers.origin) headers.origin = app.origin;
	// Host and port are the app's, whatever address was asked for.
	const onward = request(
		{
			hostname: app.hostname,
			port: app.port,
			path: incoming.url,
			method: incoming.method,
			headers
		},
		(answer) => {
			outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
			answer.pipe(outgoing);
		}
	);
	onward.on('error', () => outgoing.destroy());
	outgoing.on('close', () => onward.destroy());
	incoming.pipe(onward);
}

/** Signs in and goes back where the member came from, to Stella's address and no other. */
const loginPage = (stellaUrl: string) => `<!doctype html>
<title>Login proxy</title>
<h1>Login proxy</h1>
<button>Let me in</button>
<script>
	document.querySelector('button').onclick = async () => {
		const back = new URL(new URLSearchParams(location.search).get('rd'));
		if (back.origin !== '${stellaUrl}') throw new Error('not an address of Stella');
		await fetch('/', { method: 'POST' });
		location.href = back.href;
	};
</script>`;

export async function startLoginProxy(appUrl: string, turnsAway: TurnsAway): Promise<LoginProxy> {
	const app = new URL(appUrl);
	let signedIn = true;
	let turnedAway: string[] | null = null;
	let logins = 0;

	const portal = createServer((incoming, outgoing) => {
		if (incoming.method === 'POST') {
			signedIn = true;
			turnedAway = null;
			outgoing.writeHead(204).end();
			return;
		}
		// Only a page load shows it: a fetch that followed the redirect here sees no login page.
		if (incoming.headers['sec-fetch-mode'] === 'navigate') logins += 1;
		outgoing.writeHead(200, { 'content-type': 'text/html' });
		outgoing.end(loginPage(url));
	});
	const portalUrl = await listen(portal);

	const proxy = createServer((incoming, outgoing) => {
		const { pathname } = new URL(incoming.url ?? '/', url);
		if (signedIn && !turnedAway?.includes(pathname)) return forward(app, incoming, outgoing);
		incoming.resume();
		if (turnsAway === '401' && incoming.headers['sec-fetch-mode'] !== 'navigate') {
			outgoing.writeHead(401).end('Unauthorized');
			return;
		}
		const back = new URL(incoming.url ?? '/', url).href;
		outgoing.writeHead(302, { location: `${portalUrl}/?rd=${encodeURIComponent(back)}` }).end();
	});
	const url = await listen(proxy);

	return {
		url,
		endSession: () => {
			signedIn = false;
		},
		turnAwayOnly: (...paths) => {
			turnedAway = paths;
		},
		logins: () => logins,
		close: async () => {
			await Promise.all([close(proxy), close(portal)]);
		}
	};
}
