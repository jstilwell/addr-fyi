import { describe, expect, it } from 'vitest';
import { openapi } from './openapi.js';

// Every API route on disk, as an OpenAPI path: [ip] and [...range] become {ip}, {range}.
const NOT_API = new Set(['/privacy', '/terms', '/sitemap', '/sitemap.xml', '/openapi.json']);
const routes = Object.keys(import.meta.glob('../../routes/**/+server.ts'))
	.map((file) =>
		file
			.replace(/^\.\.\/\.\.\/routes/, '')
			.replace(/\/\+server\.ts$/, '')
			.replace(/\[(?:\.\.\.)?(\w+)\]/g, '{$1}')
	)
	.map((path) => path || '/')
	.filter((path) => !NOT_API.has(path));

describe('openapi', () => {
	it('documents every API route, and only those', () => {
		expect(routes.length).toBeGreaterThan(15);
		expect(Object.keys(openapi.paths).sort()).toEqual([...routes].sort());
	});

	it('declares every path parameter', () => {
		for (const [path, { get }] of Object.entries(openapi.paths)) {
			const inPath = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
			const declared = get.parameters.filter((p) => p.in === 'path').map((p) => p.name);
			expect(declared, path).toEqual(inPath);
		}
	});

	it('gives each operation a unique id', () => {
		const ids = Object.values(openapi.paths).map(({ get }) => get.operationId);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('marks the rate-limited lookups', () => {
		expect(openapi.paths['/dns/{name}'].get.responses).toHaveProperty('429');
		expect(openapi.paths['/cidr/{range}'].get.responses).not.toHaveProperty('429');
	});
});
