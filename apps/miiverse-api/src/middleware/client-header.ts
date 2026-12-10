import fs from 'node:fs';
import xmlbuilder from 'xmlbuilder';
import { getValueFromHeaders } from '@/util';
import type express from 'express';

function loadClientPairs(): Record<string, string> | null {
	const raw = process.env.NN_CLIENT_SECRETS_JSON;
	if (raw) {
		try {
			const parsed = JSON.parse(raw) as Record<string, string>;
			if (Object.keys(parsed).length > 0) return parsed;
		} catch {
			return null;
		}
	}
	const file = process.env.NN_CLIENT_SECRETS_FILE || '/etc/openpak/client-secrets.json';
	try {
		if (fs.existsSync(file)) {
			const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
			if (Object.keys(parsed).length > 0) return parsed;
		}
	} catch {
		return null;
	}
	return null;
}

const VALID_CLIENT_ID_SECRET_PAIRS = loadClientPairs();

function nintendoClientHeaderCheck(request: express.Request, response: express.Response, next: express.NextFunction): void {
	response.type('text/xml');
	response.set('Server', 'Nintendo 3DS (http)');
	response.set('X-Nintendo-Date', new Date().getTime().toString());

	const clientID = getValueFromHeaders(request.headers, 'x-nintendo-client-id');
	const clientSecret = getValueFromHeaders(request.headers, 'x-nintendo-client-secret');

	const invalid =
		!clientID ||
		!clientSecret ||
		(VALID_CLIENT_ID_SECRET_PAIRS !== null &&
			(!VALID_CLIENT_ID_SECRET_PAIRS[clientID] || clientSecret !== VALID_CLIENT_ID_SECRET_PAIRS[clientID]));

	if (invalid) {
		response.type('application/xml');
		response.send(xmlbuilder.create({
			errors: {
				error: {
					cause: 'client_id',
					code: '0004',
					message: 'API application invalid or incorrect application credentials'
				}
			}
		}).end());

		return;
	}

	return next();
}

export default nintendoClientHeaderCheck;
