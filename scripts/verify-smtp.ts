import { closeMailTransport, verifyMailTransport } from '../src/modules/email/email.service.js';

try {
  await verifyMailTransport();
  console.info('SMTP connection and authentication verified. No email was sent.');
} catch (error) {
  // Never print the full SMTP error: it may contain credential or protocol details.
  const code = error && typeof error === 'object' && 'code' in error ? error.code : 'UNKNOWN';
  const safeCodes = ['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ETLS'];
  console.error(
    `SMTP verification failed (${typeof code === 'string' && safeCodes.includes(code) ? code : 'UNKNOWN'}). Check credentials, TLS and network access.`,
  );
  process.exitCode = 1;
} finally {
  closeMailTransport();
}
