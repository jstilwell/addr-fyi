import type { PageServerLoad } from './$types';
import { getClientInfo } from '#lib/server/client-info.js';

export const load: PageServerLoad = ({ request, getClientAddress, setHeaders }) => {
	// The page embeds the visitor's IP and headers: never cache it anywhere shared.
	setHeaders({ 'cache-control': 'private, no-store' });
	return {
		client: getClientInfo(request, request.cf, getClientAddress()),
		// Round trip to whatever opened the TCP connection, for the vpn tab's
		// relay check. Absent (or 0) over HTTP/3, which isn't TCP.
		tcpRtt: (request.cf?.clientTcpRtt as number | undefined) || null,
		headers: Object.fromEntries(request.headers)
	};
};
