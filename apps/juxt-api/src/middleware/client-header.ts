import express from 'express';
import xmlbuilder from 'xmlbuilder';
import { getValueFromHeaders } from '@/util';

const VALID_CLIENT_ID_SECRET_PAIRS: { [key: string]: string } = {
	// * 'Key' is the client ID, 'Value' is the client secret
	'REDACTED_CLIENT_ID': 'REDACTED_CLIENT_SECRET', // * Possibly WiiU exclusive?
	'REDACTED_CLIENT_ID': 'REDACTED_CLIENT_SECRET', // * Possibly 3DS exclusive?
	'REDACTED_CLIENT_ID': 'REDACTED_CLIENT_SECRET', // * Possibly 3DS exclusive?
};


function nintendoClientHeaderCheck(request: express.Request, response: express.Response, next: express.NextFunction): void {
	response.type('text/xml');
	response.set('Server', 'Nintendo 3DS (http)');
	response.set('X-Nintendo-Date', new Date().getTime().toString());

	const clientID = getValueFromHeaders(request.headers, 'x-nintendo-client-id');
	const clientSecret = getValueFromHeaders(request.headers, 'x-nintendo-client-secret');

	if (
		!clientID ||
		!clientSecret ||
		!VALID_CLIENT_ID_SECRET_PAIRS[clientID] ||
		clientSecret !== VALID_CLIENT_ID_SECRET_PAIRS[clientID]
	) {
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