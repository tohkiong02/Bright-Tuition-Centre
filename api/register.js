'use strict';

/**
 * Vercel Serverless Function for POST /api/register.
 * Proxies registration JSON to process.env.REGISTRATION_WEBHOOK_URL (Google Apps Script /exec).
 *
 * Vercel setup (required for live Google Sheet writes):
 *   Project → Settings → Environment Variables → Production
 *   Name:  REGISTRATION_WEBHOOK_URL
 *   Value: https://script.google.com/macros/s/.../exec
 *   Then Redeploy. If unset, sample mode accepts locally and nothing hits the sheet.
 *
 * Payload field names (must match the Apps Script): name, address, contact, email,
 * dob, ic, classYear, year, school, subjects, parentName, parentContact, declarationDate.
 * POST body to Apps Script uses Content-Type text/plain;charset=utf-8 (historical client).
 */

const WEBHOOK_URL = (process.env.REGISTRATION_WEBHOOK_URL || '').trim();
const SAMPLE_MODE = !WEBHOOK_URL;

const MAX_BODY_BYTES = 32 * 1024;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 5;
const rateBuckets = new Map();

function clientIp(req) {
	const forwarded = req.headers['x-forwarded-for'];
	if (typeof forwarded === 'string' && forwarded.trim()) {
		return forwarded.split(',')[0].trim();
	}
	return req.socket?.remoteAddress || 'unknown';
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
	// Prefer Sec-Fetch-Site when present (reliable behind reverse proxies).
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

function parseBody(req) {
	if (req.body == null) {
		throw Object.assign(new Error('Missing request body.'), { statusCode: 400 });
	}
	if (Buffer.isBuffer(req.body)) {
		if (req.body.length > MAX_BODY_BYTES) {
			throw Object.assign(new Error('Request body too large.'), { statusCode: 413 });
		}
		return JSON.parse(req.body.toString('utf8') || '{}');
	}
	if (typeof req.body === 'string') {
		if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
			throw Object.assign(new Error('Request body too large.'), { statusCode: 413 });
		}
		return JSON.parse(req.body || '{}');
	}
	if (typeof req.body === 'object') {
		const encoded = JSON.stringify(req.body);
		if (Buffer.byteLength(encoded, 'utf8') > MAX_BODY_BYTES) {
			throw Object.assign(new Error('Request body too large.'), { statusCode: 413 });
		}
		return req.body;
	}
	throw Object.assign(new Error('Invalid JSON.'), { statusCode: 400 });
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
		// Keep historical Apps Script contract: text/plain + JSON string body.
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

module.exports = async function handler(req, res) {
	res.setHeader('Cache-Control', 'no-store');
	res.setHeader('X-Content-Type-Options', 'nosniff');
	res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
	res.setHeader('X-Frame-Options', 'DENY');

	if (req.method === 'OPTIONS') {
		res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
		res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
		res.status(204).end();
		return;
	}

	if (req.method !== 'POST') {
		res.status(405).json({ ok: false, error: 'Method not allowed.' });
		return;
	}

	if (!sameSiteOk(req)) {
		res.status(403).json({ ok: false, error: 'Forbidden request origin.' });
		return;
	}

	if (rateLimited(clientIp(req))) {
		res.status(429).json({
			ok: false,
			error: 'Too many registration attempts. Please wait a few minutes and try again.',
		});
		return;
	}

	let payload;
	try {
		payload = parseBody(req);
	} catch (err) {
		const status = err.statusCode || 400;
		res.status(status).json({
			ok: false,
			error:
				status === 413
					? 'Request body too large.'
					: err instanceof SyntaxError
						? 'Invalid JSON.'
						: err.message || 'Invalid JSON.',
		});
		return;
	}

	const validationError = validatePayload(payload);
	if (validationError) {
		res.status(400).json({ ok: false, error: validationError });
		return;
	}

	const successMessage =
		'Registration submitted successfully. Our admin will contact you shortly.';

	if (SAMPLE_MODE) {
		res.status(200).json({
			ok: true,
			mode: 'sample',
			message: successMessage,
		});
		return;
	}

	try {
		const upstream = await proxyToWebhook(payload);
		if (!upstream.ok) {
			res.status(502).json({
				ok: false,
				error: upstream.denied
					? 'Registration service denied access. Please contact the centre (Google Sheet webhook may need redeploying with “Anyone” access).'
					: `Registration service returned HTTP ${upstream.status}. Please try again or contact the centre.`,
			});
			return;
		}
		res.status(200).json({
			ok: true,
			mode: 'live',
			message: successMessage,
		});
	} catch (err) {
		const aborted = err && err.name === 'AbortError';
		res.status(502).json({
			ok: false,
			error: aborted
				? 'Registration service timed out. Please try again.'
				: 'Could not reach the registration service. Please try again later.',
		});
	}
};
