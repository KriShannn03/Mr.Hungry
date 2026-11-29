const cfg = require('../config');

const BASE = 'https://api.xendit.co';

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      // Xendit uses your secret key as the username and a blank password
      Authorization: 'Basic ' + Buffer.from(cfg.payments.xenditSecret + ':').toString('base64'),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Xendit error ${res.status}`);
    err.status = 502;
    throw err;
  }
  return data;
}

exports.createInvoice = ({ externalId, amount, description, returnUrl, seconds, email }) =>
  call('POST', '/v2/invoices', {
    external_id: externalId,
    amount,
    currency: 'PHP',
    description,
    invoice_duration: seconds,
    success_redirect_url: returnUrl,
    failure_redirect_url: returnUrl,
    ...(email ? { payer_email: email } : {}),
  });

exports.getInvoice = id => call('GET', `/v2/invoices/${encodeURIComponent(id)}`);
exports.expireInvoice = id => call('POST', `/invoices/${encodeURIComponent(id)}/expire!`);