// The API as an OpenAPI 3.1 document, served at /openapi.json so it can be
// imported into Postman, Insomnia, Bruno and the like. openapi.test.ts fails
// if a +server.ts route is missing from it.
import { RECORD_TYPES } from '#lib/dns-record-types.js';
import { site } from '#lib/config/site.js';
import { LIMITED_ROUTE } from '#lib/server/limits.js';

type Param = { name: string; description: string; example: string };
type Query = Param & { enum?: readonly string[] };
type Operation = {
	path: string;
	tag: 'you' | 'lookups' | 'tools';
	summary: string;
	description?: string;
	params?: Param[];
	query?: Query[];
	/** What the endpoint can answer with; most do both, by Accept header. */
	formats?: ('json' | 'text')[];
};

const OPERATIONS: Operation[] = [
	{ path: '/', tag: 'you', summary: 'Your IP address' },
	{
		path: '/geo',
		tag: 'you',
		summary: 'Your IP and geolocation',
		description: 'From the edge, no upstream lookup.'
	},
	{
		path: '/vpn',
		tag: 'you',
		summary: 'Are you on a VPN, proxy or Tor?',
		description:
			'VPN, proxy, Tor exit and datacenter signals for your own address, plus any proxy headers on the request. A clean result cannot rule a VPN out.'
	},
	{ path: '/json', tag: 'you', summary: 'Everything known about you', formats: ['json'] },
	{ path: '/headers', tag: 'you', summary: 'Your request headers, echoed back' },
	{ path: '/ua', tag: 'you', summary: 'Your user agent' },
	{
		path: '/weather',
		tag: 'you',
		summary: "Weather and alerts at your IP's location"
	},
	{
		path: '/find/{ip}',
		tag: 'lookups',
		summary: 'Geolocate an IP or hostname',
		params: [{ name: 'ip', description: 'An IPv4/IPv6 address or a hostname.', example: '8.8.8.8' }]
	},
	{
		path: '/vpn/{ip}',
		tag: 'lookups',
		summary: 'VPN, proxy, Tor exit and datacenter flags for an IP',
		params: [{ name: 'ip', description: 'An IPv4 or IPv6 address.', example: '1.1.1.1' }]
	},
	{
		path: '/dns/{name}',
		tag: 'lookups',
		summary: 'DNS records over DoH',
		description:
			'A name gets forward records; an IP address gets a reverse (PTR) lookup and ignores `type`.',
		params: [
			{ name: 'name', description: 'A domain name or an IP address.', example: 'example.com' }
		],
		query: [
			{ name: 'type', description: 'Record type (default A).', example: 'MX', enum: RECORD_TYPES },
			{
				name: 'resolvers',
				description:
					'`all` asks Cloudflare, Google, AdGuard and NextDNS and compares their answers.',
				example: 'all',
				enum: ['all']
			}
		]
	},
	{
		path: '/whois/{query}',
		tag: 'lookups',
		summary: 'Registration data via RDAP',
		params: [
			{ name: 'query', description: 'A domain, an IP address, or an ASN.', example: 'AS13335' }
		]
	},
	{
		path: '/bgp/{query}',
		tag: 'lookups',
		summary: 'Routing data from RIPEstat',
		description:
			'An IP or prefix gets its origin network and RPKI status; an ASN gets its prefixes and upstreams.',
		params: [
			{
				name: 'query',
				description: 'An IP, a prefix (its slash sent as-is, e.g. 1.1.1.0/24), or an ASN.',
				example: 'AS13335'
			}
		]
	},
	{
		path: '/mail/{domain}',
		tag: 'lookups',
		summary: 'Mail setup check',
		description: 'MX, SPF, DMARC, DKIM, MTA-STS, TLS-RPT and BIMI, with problems flagged.',
		params: [{ name: 'domain', description: 'A domain name.', example: 'example.com' }]
	},
	{
		path: '/certs/{domain}',
		tag: 'lookups',
		summary: 'Certificates from Certificate Transparency logs',
		description: 'Unexpired certificates for the domain and its subdomains.',
		params: [{ name: 'domain', description: 'A domain name.', example: 'example.com' }]
	},
	{
		path: '/http/{target}',
		tag: 'lookups',
		summary: 'HTTP check from the edge',
		description:
			"Redirect chain, headers, timing and a security-header audit. The target's own path and query string ride along unencoded, e.g. /http/https://example.com/path?q=1.",
		params: [
			{
				name: 'target',
				description: 'A host or full URL, sent as-is.',
				example: 'example.com'
			}
		]
	},
	{
		path: '/port/{port}',
		tag: 'lookups',
		summary: 'Is this port open on your IP?',
		description: 'Connects back to the caller only; it cannot test anyone else.',
		params: [{ name: 'port', description: 'A TCP port, 1–65535.', example: '22' }]
	},
	{
		path: '/cidr/{range}',
		tag: 'tools',
		summary: 'Subnet calculator (IPv4 and IPv6)',
		params: [
			{
				name: 'range',
				description: 'A CIDR range, its slash sent as-is.',
				example: '10.0.0.0/24'
			}
		]
	},
	{
		path: '/convert/{ip}',
		tag: 'tools',
		summary: 'Every representation of an address',
		description: 'Decimal, hex, binary and IPv6 forms, plus its scope.',
		params: [
			{
				name: 'ip',
				description: 'An IPv4 or IPv6 address, or an IPv4 address as a decimal number.',
				example: '8.8.8.8'
			}
		]
	},
	{
		path: '/mac/{address}',
		tag: 'tools',
		summary: 'MAC vendor lookup (IEEE registry)',
		description: 'Plus multicast and randomized-address flags.',
		params: [
			{ name: 'address', description: 'A MAC address or OUI.', example: '00:1a:2b:3c:4d:5e' }
		]
	},
	{ path: '/health', tag: 'tools', summary: 'Liveness check', formats: ['text'] }
];

const error = (description: string) => ({
	description,
	content: {
		'application/json': {
			schema: {
				type: 'object',
				properties: { error: { type: 'string' } },
				required: ['error']
			}
		},
		'text/plain': { schema: { type: 'string', example: 'Error: …' } }
	}
});

function operation(op: Operation) {
	const formats = op.formats ?? ['json', 'text'];
	const takesInput = Boolean(op.params?.length || op.query?.length);
	return {
		tags: [op.tag],
		// e.g. "ip", "vpn", "vpn-ip", "dns-name"
		operationId: op.path === '/' ? 'ip' : op.path.slice(1).replace('/{', '-').replace('}', ''),
		summary: op.summary,
		...(op.description && { description: op.description }),
		parameters: [
			...(op.params ?? []).map((p) => ({
				name: p.name,
				in: 'path',
				required: true,
				description: p.description,
				schema: { type: 'string' },
				example: p.example
			})),
			...(op.query ?? []).map((q) => ({
				name: q.name,
				in: 'query',
				required: false,
				description: q.description,
				schema: { type: 'string', ...(q.enum && { enum: [...q.enum] }) },
				example: q.example
			}))
		],
		responses: {
			'200': {
				description: 'OK',
				content: {
					...(formats.includes('json') && {
						'application/json': { schema: { type: 'object' } }
					}),
					...(formats.includes('text') && { 'text/plain': { schema: { type: 'string' } } })
				}
			},
			...(takesInput && {
				'4XX': error('The input could not be understood, or nothing was found')
			}),
			...(LIMITED_ROUTE.test(op.path) && {
				'429': error('Rate limited: 60 lookups a minute per IP; retry after Retry-After seconds'),
				'5XX': error('An upstream source failed, timed out or is unavailable')
			})
		}
	};
}

export const openapi = {
	openapi: '3.1.0',
	info: {
		title: site.name,
		version: site.version,
		summary: 'Your IP address and quick network lookups.',
		description:
			'Every endpoint answers in plaintext by default (what curl shows) and in JSON when asked with `Accept: application/json`. Responses carry the API version in the `X-Addr-Version` header; existing plaintext lines only change on a major version.',
		contact: { name: site.author, url: site.url, email: site.email },
		termsOfService: `${site.url}/terms`
	},
	servers: [{ url: site.url }],
	tags: [
		{ name: 'you', description: 'About the caller: address, location, headers.' },
		{ name: 'lookups', description: 'Lookups against DNS, RDAP, BGP, CT logs and more.' },
		{ name: 'tools', description: 'Local calculators and conversions.' }
	],
	paths: Object.fromEntries(OPERATIONS.map((op) => [op.path, { get: operation(op) }]))
};
