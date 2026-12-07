/** Heuristic defense in depth, not a substitute for secret scanning or DLP. */
export function redactSecrets(text: string): string {
  return text
    .replace(/-----BEGIN [^-\r\n]*PRIVATE KEY-----[\s\S]*?-----END [^-\r\n]*PRIVATE KEY-----/g, '[REDACTED PRIVATE KEY]')
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{16,}|AKIA[A-Z0-9]{16}|ASIA[A-Z0-9]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g, '[REDACTED TOKEN]')
    .replace(/\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g, '[REDACTED JWT]')
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+\x2f-]{12,}={0,2}/gi, '$1[REDACTED]')
    .replace(/((?:["']?(?:api[_-]?key|secret|password|passwd|pwd|token|access[_-]?token|client[_-]?secret)["']?)\s*[:=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s`,;#]+)/gi, '$1[REDACTED]')
    .replace(/^(\s*(?:token|pwd|password|passwd|secret|api[_-]?key)\s+)(\S[^\r\n]*)/gim, '$1[REDACTED]')
    .replace(/(https?:\/\/)[^\s/@:]+:[^\s/@]+@/gi, '$1[REDACTED]@');
}
export function isExcluded(file: string): boolean {
  const normalized = file.replace(/\\/g, '/');
  return /(^|\/)(\.git|node_modules|dist|vendor|secrets?|credentials?|\.env[^/]*)(\/|$)|(?:\.pem|\.key|lock\.json|lock\.yaml)$/i.test(normalized);
}
export function checkEndpoint(endpoint: string, allowedEndpoints: string[] = []): URL {
  const url = new URL(endpoint);
  if (url.username || url.password || url.hash || url.search) throw Error('Endpoint must not include credentials, a query or a fragment');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!['http:', 'https:'].includes(url.protocol)) throw Error('Endpoint must use HTTP or HTTPS');
  if (!local && (url.protocol !== 'https:' || !allowedEndpoints.includes(url.href))) throw Error('Remote endpoint must use HTTPS and appear exactly in allowedEndpoints');
  return url;
}
