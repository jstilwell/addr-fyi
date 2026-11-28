import type { RequestHandler } from './$types';
import { openapi } from '#lib/server/openapi.js';

/**
 * The API as an OpenAPI 3.1 document, for Postman, Insomnia, Bruno and the
 * like. One representation, so it may be cached publicly; CORS-open so
 * browser-based tools can import it by URL.
 */
export const GET: RequestHandler = () =>
	Response.json(openapi, {
		headers: {
			'Cache-Control': 'public, max-age=3600',
			'Access-Control-Allow-Origin': '*'
		}
	});
