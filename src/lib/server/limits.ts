/** Routes that call an upstream or open outbound connections (ip-api, RDAP, DoH,
 * Open-Meteo, RIPEstat, CT logs, /http and /port probes). They share the
 * LOOKUP_LIMITER rate limit (hooks.server.ts) and say so in /openapi.json. */
export const LIMITED_ROUTE = /^\/(find|vpn|whois|dns|weather|mail|bgp|certs|http|port)(\/|$)/;
