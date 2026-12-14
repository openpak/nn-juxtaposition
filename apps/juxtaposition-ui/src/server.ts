import express from 'express';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import methodOverride from 'method-override';
import { logger } from '@/logger';
import { loggerHttp } from '@/loggerHttp';
import { connectDb, PgSessionStore } from '@/db';
import { router } from '@/services/juxt-web';
import { healthzRouter } from '@/services/healthz';
import { config } from '@/config';
import { jsxRenderer } from '@/middleware/jsx';
import { cdnProxy } from '@/cdnProxy';
import { loginWall } from '@/middleware/webAuth';
import { listenMetrics, registerMetrics } from '@/metrics';
import { i18nMiddleware } from '@/middleware/i18n';
import { InternalApiError } from '@/api/errors';
import type { NextFunction, Request, Response } from 'express';

// TODO is this used anywhere?
(BigInt as any).prototype['toJSON'] = function (): string {
	return this.toString();
};

process.title = 'OpenPak - OpenVerse';
const { http: { port } } = config;
const app = express();

// Metrics has to happen first so we can measure the other middleware
const metricsApp = registerMetrics(app);

app.set('etag', false);
app.disable('x-powered-by');
app.set('trust proxy', config.http.trustProxy);

// Create router
logger.info('Setting up Middleware');
app.use(i18nMiddleware);
app.use(jsxRenderer);
app.use(loggerHttp);
app.use(express.json());
app.use(healthzRouter);
app.use(cdnProxy);

app.use(express.urlencoded({
	extended: true,
	limit: '1mb'
}));

app.use(cookieParser());
app.use(methodOverride('X-HTTP-Method-Override'));

app.use(session({
	store: new PgSessionStore(),
	secret: config.aesKey,
	resave: false,
	saveUninitialized: false
}));

// import the servers into one
app.use(router);

// 404 handler
logger.info('Creating 404 status handler');
app.use((req, res) => {
	req.log.warn('Page not found');
	res.status(404);
	return res.renderError({
		code: 404,
		message: 'Page not found'
	});
});

// non-404 error handler
logger.info('Creating non-404 status handler');
app.use((error: Error | InternalApiError, req: Request, res: Response, next: NextFunction) => {
	if (res.headersSent) {
		return next(error);
	}

	// small hack because token expiry is weird
	if (error instanceof InternalApiError) {
		if (error.status === 401 && req.directory === 'web') {
			return loginWall(req, res);
		}
	}

	const status = 500;
	res.status(status);

	req.log.error(error, 'Request failed!');
	return res.renderError({
		code: status,
		message: 'Error'
	});
});

// Starts the server
async function main(): Promise<void> {
	// Starts the server
	logger.info('Starting server');

	await connectDb();

	const api = app.listen(port, '0.0.0.0', () => {
		logger.success(`Server started on port ${port}`);
	});

	const metrics = listenMetrics(metricsApp);

	let stopping = false;
	function shutdown(): void {
		if (stopping) {
			return;
		}
		stopping = true;
		setTimeout(() => {
			console.warn('Shutdown deadline reached, closing remaining connections');
			process.exit(0);
		}, 6000).unref();

		async function drain(): Promise<void> {
			const pending = [api, metrics].map(server => new Promise<void>((resolve, reject) => {
				if (!server) {
					resolve();
					return;
				}
				server.close(error => error ? reject(error) : resolve());
			}));
			await Promise.all(pending);
		}

		drain().then(() => process.exit(0), error => {
			console.error(error);
			process.exit(1);
		});
	}

	process.on('SIGTERM', shutdown);
	process.on('SIGINT', shutdown);
}

process.on('uncaughtException', (err) => {
	logger.fatal(err, 'Uncaught exception');
	process.exit(1);
});

main();
