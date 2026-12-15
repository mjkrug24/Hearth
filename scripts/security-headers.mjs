// Shared by the local server; tests/security-headers.test.js keeps vercel.json in step.
export const contentSecurityPolicy="default-src 'self'; img-src 'self' data: blob: https://upload.wikimedia.org; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' http: https: ws: wss:; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
export const securityHeaders={
 'Content-Security-Policy':contentSecurityPolicy,
 'X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer',
 'X-Frame-Options':'DENY'
};
// Sent only over HTTPS.
export const strictTransportSecurity='max-age=31536000; includeSubDomains';
