const router = require('express').Router();
const crypto = require('crypto');
const { pool } = require('../db');
const cfg = require('../config');
const { getInvoice } = require('../utils/xendit');
const { applyInvoice } = require('../utils/orders');

router.post('/xendit/webhook', async (req, res) => {
  const sent = String(req.headers['x-callback-token'] || '');
  const expected = cfg.payments.xenditCallbackToken;
  const valid = expected && sent.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected));
  if (!valid) return res.status(401).json({ message: 'Invalid callback token.' });

  const invoiceId = String((req.body ?? {}).id || '');
  if (invoiceId) {
    const [rows] = await pool.query('SELECT * FROM orders WHERE payment_ref = ?', [invoiceId]);
    if (rows[0]) {
      // never trust the webhook body: ask Xendit for the real invoice
      await applyInvoice(rows[0], await getInvoice(invoiceId));
    }
  }
  res.json({ ok: true }); // if anything above throws, Xendit gets an error and retries later
});

module.exports = router;