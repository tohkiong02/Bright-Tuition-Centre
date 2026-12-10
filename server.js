'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const WEBHOOK_URL = (process.env.REGISTRATION_WEBHOOK_URL || '').trim();
const SAMPLE_MODE = !WEBHOOK_URL;

const MAX_BODY_BYTES = 32 * 1024;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 5;
const rateBuckets = new Map();

const PUBLIC_EXTENSIONS = new Set(['.html', '.css', '.js', '.jpg', '.jpeg', '.png', '.webp', '.svg', '.ico']);
const PUBLIC_JS_FILES = new Set(['common.js', 'home.js', 'contact.js', 'schedule.js', 'registration.js']);
const BLOCKED_BASENAMES = new Set([
	'server.js',
	'package.json',
	'package-lock.json',
	'.gitignore',
	'.env',
	'.env.example',
]);
const BLOCKED_SEGMENTS = new Set(['node_modules', '.git', 'api']);

const MIME = {
	'.html': 'text/html; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.js': 'application/javascript; charset=utf-8',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.png': 'image/png',
	'.webp': 'image/webp',
	'.svg': 'image/svg+xml',
	'.ico': 'image/x-icon',
};

const CSP =
	"default-src 'self'; " +
	"base-uri 'self'; " +
	"object-src 'none'; " +
	"frame-ancestors 'none'; " +
	'frame-src https://www.google.com https://maps.google.com; ' +
	"form-action 'self'; " +
	"img-src 'self' data:; " +
	"font-src 'self' https://fonts.gstatic.com; " +
	"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
	"script-src 'self'; " +
	"connect-src 'self'; " +
	'upgrade-insecure-requests';

function clientIp(req) {
	const forwarded = req.headers['x-forwarded-for'];
	if (typeof forwarded === 'string' && forwarded.trim()) {
		return forwarded.split(',')[0].trim();
	}
	return req.socket.remoteAddress || 'unknown';
}

function pruneRateBuckets(now) {
	for (const [ip, bucket] of rateBuckets) {
		if (now - bucket.start >= RATE_WINDOW_MS) rateBuckets.delete(ip);
	}
}

function rateLimited(ip) {
	const now = Date.now();
	pruneRateBuckets(now);
	const bucket = rateBuckets.get(ip);
	if (!bucket || now - bucket.start >= RATE_WINDOW_MS) {
		rateBuckets.set(ip, { start: now, count: 1 });
		return false;
	}
	bucket.count += 1;
	return bucket.count > RATE_MAX;
}

function sendJson(res, status, payload) {
	const body = JSON.stringify(payload);
	res.writeHead(status, {
		'Content-Type': 'application/json; charset=utf-8',
		'Content-Length': Buffer.byteLength(body),
		'Cache-Control': 'no-store',
		'Content-Security-Policy': CSP,
		'X-Content-Type-Options': 'nosniff',
		'Referrer-Policy': 'strict-origin-when-cross-origin',
		'X-Frame-Options': 'DENY',
	});
	res.end(body);
}

function sendText(res, status, text) {
	res.writeHead(status, {
		'Content-Type': 'text/plain; charset=utf-8',
		'Cache-Control': 'no-store',
		'Content-Security-Policy': CSP,
		'X-Content-Type-Options': 'nosniff',
		'Referrer-Policy': 'strict-origin-when-cross-origin',
		'X-Frame-Options': 'DENY',
	});
	res.end(text);
}

function setStaticHeaders(res, contentType) {
	res.setHeader('Content-Type', contentType);
	res.setHeader('Content-Security-Policy', CSP);
	res.setHeader('X-Content-Type-Options', 'nosniff');
	res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
	res.setHeader('X-Frame-Options', 'DENY');
	res.setHeader('Cache-Control', contentType.startsWith('text/html') ? 'no-cache' : 'public, max-age=3600');
}

function safeJoin(root, requestPath) {
	const decoded = decodeURIComponent(requestPath.split('?')[0]);
	const cleaned = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
	const absolute = path.join(root, cleaned);
	if (!absolute.startsWith(root + path.sep) && absolute !== root) return null;
	return absolute;
}

function isPublicAsset(filePath) {
	const relative = path.relative(ROOT, filePath);
	if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return false;

	const segments = relative.split(path.sep).filter(Boolean);
	for (const segment of segments) {
		if (BLOCKED_SEGMENTS.has(segment)) return false;
		if (segment.startsWith('.')) return false;
	}

	const base = path.basename(filePath);
	if (BLOCKED_BASENAMES.has(base)) return false;
	if (base.startsWith('.env')) return false;

	const ext = path.extname(filePath).toLowerCase();
	if (!PUBLIC_EXTENSIONS.has(ext)) return false;
	if (ext === '.js' && !PUBLIC_JS_FILES.has(base)) return false;
	return true;
}

function readBody(req) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		let size = 0;
		req.on('data', (chunk) => {
			size += chunk.length;
			if (size > MAX_BODY_BYTES) {
				reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on('end', () => resolve(Buffer.concat(chunks)));
		req.on('error', reject);
	});
}

function validatePayload(data) {
	if (!data || typeof data !== 'object' || Array.isArray(data)) {
		return 'Invalid JSON body.';
	}
	const required = [
		'name',
		'address',
		'contact',
		'email',
		'dob',
		'ic',
		'classYear',
		'school',
		'subjects',
		'parentName',
		'parentContact',
		'declarationDate',
	];
	for (const key of required) {
		const value = data[key];
		if (typeof value !== 'string' || !value.trim()) {
			return `Missing or invalid field: ${key}.`;
		}
	}
	if (String(data.email).length > 254 || !String(data.email).includes('@')) {
		return 'Invalid email.';
	}
	return null;
}

function requestHostname(req) {
	const forwarded = req.headers['x-forwarded-host'];
	const raw =
		typeof forwarded === 'string' && forwarded.trim()
			? forwarded.split(',')[0]
			: req.headers.host || '';
	return String(raw).trim().toLowerCase().split(':')[0];
}

function urlHostname(value) {
	try {
		return new URL(value).hostname.toLowerCase();
	} catch {
		return '';
	}
}

function sameSiteOk(req) {
	// Prefer Sec-Fetch-Site when present. Modern browsers send it on fetch();
	// that avoids Host vs Origin mismatches behind reverse proxies (e.g. Grok Build).
	const site = req.headers['sec-fetch-site'];
	if (site === 'same-origin' || site === 'same-site' || site === 'none') return true;
	if (site === 'cross-site') return false;

	// Missing Sec-Fetch-Site: require Origin or Referer matching this host.
	const host = requestHostname(req);
	if (!host) return false;

	const origin = req.headers.origin;
	if (origin && origin !== 'null') {
		const oh = urlHostname(origin);
		if (oh && oh === host) return true;
	}

	const referer = req.headers.referer || req.headers.referrer;
	if (typeof referer === 'string' && referer.trim()) {
		const rh = urlHostname(referer);
		if (rh && rh === host) return true;
	}

	return false;
}

function webhookBodyLooksDenied(text) {
	const lower = String(text || '').toLowerCase();
	if (!lower) return false;
	if (lower.includes('access denied') || lower.includes('you need access')) return true;
	if (lower.includes('<!doctype html') && (lower.includes('accounts.google') || lower.includes('sign in'))) {
		return true;
	}
	return false;
}

async function proxyToWebhook(payload) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 15000);
	try {
		// Historical Apps Script contract from registration.html: text/plain + JSON string.
		// Field names: name, address, contact, email, dob, ic, classYear, year, school,
		// subjects, parentName, parentContact, declarationDate.
		const response = await fetch(WEBHOOK_URL, {
			method: 'POST',
			headers: { 'Content-Type': 'text/plain;charset=utf-8' },
			body: JSON.stringify(payload),
			signal: controller.signal,
			redirect: 'follow',
		});
		const text = await response.text();
		const denied = webhookBodyLooksDenied(text);
		return {
			ok: response.ok && !denied,
			status: denied && response.ok ? 403 : response.status,
			text,
			denied,
		};
	} finally {
		clearTimeout(timer);
	}
}

async function handleRegister(req, res) {
	if (req.method === 'OPTIONS') {
		res.writeHead(204, {
			'Access-Control-Allow-Methods': 'POST, OPTIONS',
			'Access-Control-Allow-Headers': 'Content-Type',
			'Content-Length': 0,
			'Content-Security-Policy': CSP,
		});
		res.end();
		return;
	}

	if (req.method !== 'POST') {
		sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
		return;
	}

	if (!sameSiteOk(req)) {
		sendJson(res, 403, { ok: false, error: 'Forbidden request origin.' });
		return;
	}

	const ip = clientIp(req);
	if (rateLimited(ip)) {
		sendJson(res, 429, {
			ok: false,
			error: 'Too many registration attempts. Please wait a few minutes and try again.',
		});
		return;
	}

	let raw;
	try {
		raw = await readBody(req);
	} catch (err) {
		sendJson(res, err.statusCode || 400, {
			ok: false,
			error: err.statusCode === 413 ? 'Request body too large.' : 'Could not read request body.',
		});
		return;
	}

	let payload;
	try {
		payload = JSON.parse(raw.toString('utf8') || '{}');
	} catch {
		sendJson(res, 400, { ok: false, error: 'Invalid JSON.' });
		return;
	}

	const validationError = validatePayload(payload);
	if (validationError) {
		sendJson(res, 400, { ok: false, error: validationError });
		return;
	}

	const successMessage =
		'Registration submitted successfully. Our admin will contact you shortly.';

	if (SAMPLE_MODE) {
		sendJson(res, 200, {
			ok: true,
			mode: 'sample',
			message: successMessage,
		});
		return;
	}

	try {
		const upstream = await proxyToWebhook(payload);
		if (!upstream.ok) {
			sendJson(res, 502, {
				ok: false,
				error: upstream.denied
					? 'Registration service denied access. Please contact the centre (Google Sheet webhook may need redeploying with “Anyone” access).'
					: `Registration service returned HTTP ${upstream.status}. Please try again or contact the centre.`,
			});
			return;
		}
		sendJson(res, 200, {
			ok: true,
			mode: 'live',
			message: successMessage,
		});
	} catch (err) {
		const aborted = err && err.name === 'AbortError';
		sendJson(res, 502, {
			ok: false,
			error: aborted
				? 'Registration service timed out. Please try again.'
				: 'Could not reach the registration service. Please try again later.',
		});
	}
}

function serveStatic(req, res) {
	const requestUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
	let pathname = requestUrl.pathname;
	if (pathname === '/') pathname = '/index.html';

	const filePath = safeJoin(ROOT, pathname);
	if (!filePath || !isPublicAsset(filePath)) {
		sendText(res, filePath ? 404 : 400, filePath ? 'Not found' : 'Bad request');
		return;
	}

	fs.stat(filePath, (err, stats) => {
		if (err || !stats.isFile()) {
			sendText(res, 404, 'Not found');
			return;
		}
		const ext = path.extname(filePath).toLowerCase();
		const contentType = MIME[ext] || 'application/octet-stream';
		setStaticHeaders(res, contentType);
		res.writeHead(200);
		if (req.method === 'HEAD') {
			res.end();
			return;
		}
		fs.createReadStream(filePath).pipe(res);
	});
}

const server = http.createServer((req, res) => {
	const pathname = (req.url || '/').split('?')[0];
	if (pathname === '/api/register') {
		handleRegister(req, res).catch(() => {
			sendJson(res, 500, { ok: false, error: 'Unexpected server error.' });
		});
		return;
	}

	if (req.method !== 'GET' && req.method !== 'HEAD') {
		sendText(res, 405, 'Method not allowed');
		return;
	}

	serveStatic(req, res);
});

server.listen(PORT, () => {
	const mode = SAMPLE_MODE ? 'sample (REGISTRATION_WEBHOOK_URL unset)' : 'live webhook';
	console.log(`Bright Tuition Centre listening on http://127.0.0.1:${PORT} [${mode}]`);
});
