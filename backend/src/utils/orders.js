const { pool, tx } = require('../db');
const cfg = require('../config');
const { getInvoice } = require('./xendit');

const SELECT_ORDER = `
  SELECT o.*,
         COALESCE(u.name, o.customer_name) AS user_name,
         h.name  AS handled_by_name,
         uv.title AS voucher_title
  FROM orders o
  LEFT JOIN users u         ON u.user_id = o.user_id
  LEFT JOIN users h         ON h.user_id = o.handled_by
  LEFT JOIN user_vouchers uv ON uv.user_voucher_id = o.user_voucher_id`;

async function attachLines(rows) {
  if (!rows.length) return [];
  const [items] = await pool.query(
    'SELECT order_id, name, price, qty FROM order_items WHERE order_id IN (?) ORDER BY id',
    [rows.map(r => r.order_id)]
  );
  const byOrder = new Map();
  for (const it of items) {
    if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, []);
    byOrder.get(it.order_id).push(it);
  }
  return rows.map(r => ({ ...r, lines: byOrder.get(r.order_id) || [] }));
}

// withToken is true only for the customer's own endpoints. Staff never need the secret.
function formatOrder(o, { withToken = false } = {}) {
  const out = {
    order_id: o.order_id,
    order_number: o.order_number,
    status: o.status,
    subtotal: o.subtotal,
    discount: o.discount,
    total: o.total,
    points_earned: o.points_earned,
    qr_expires_at: o.qr_expires_at,
    created_at: o.created_at,
    completed_at: o.completed_at,
    payment_method: o.payment_method,
    payment_status: o.payment_status,
    paid_at: o.paid_at,
    ordered_by: o.user_name || 'Guest',
    has_account: !!o.user_id,
    handled_by_name: o.handled_by_name || null,
    voucher_title: o.voucher_title || null,
    lines: (o.lines || []).map(l => ({ name: l.name, price: l.price, qty: l.qty })),
  };
  if (withToken) {
    out.qr_token = o.qr_token;
    out.payment_url = o.payment_status === 'Awaiting' ? o.payment_url : null;
  }
  return out;
}

async function findOrder(whereSql, args, opts) {
  const [rows] = await pool.query(`${SELECT_ORDER} WHERE ${whereSql} LIMIT 1`, args);
  if (!rows.length) return null;
  const [withLines] = await attachLines(rows);
  return formatOrder(withLines, opts);
}

async function listOrders({ status, q, limit = 30, offset = 0 }) {
  const lim = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const off = Math.max(Number(offset) || 0, 0);
  const where = [];
  const args = [];

  if (['Pending', 'Completed', 'Cancelled', 'Expired'].includes(status)) {
    where.push('o.status = ?');
    args.push(status);
  }
  if (q) {
    const like = `%${String(q).trim()}%`;
    where.push('(o.order_number LIKE ? OR u.name LIKE ? OR o.customer_name LIKE ?)');
    args.push(like, like, like);
  }

  const [rows] = await pool.query(
    `${SELECT_ORDER}
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY COALESCE(o.completed_at, o.created_at) DESC, o.order_id DESC
     LIMIT ? OFFSET ?`,
    [...args, lim + 1, off]
  );
  const hasMore = rows.length > lim;
  const page = await attachLines(rows.slice(0, lim));
  return {
    orders: page.map(o => formatOrder(o)),
    hasMore,
    retention: { completed_days: cfg.keepCompletedDays, expired_days: cfg.keepExpiredDays },
  };
}

// Unpaid pending orders past their time become Expired. PAID orders never expire on their own.
async function expireStaleOrders() {
  await tx(async conn => {
    await conn.query(
      `UPDATE user_vouchers uv
       JOIN orders o ON o.user_voucher_id = uv.user_voucher_id
       SET uv.status = 'Available'
       WHERE o.status = 'Pending' AND o.payment_status <> 'Paid'
         AND o.qr_expires_at < UTC_TIMESTAMP() AND uv.status = 'Reserved'`
    );
    await conn.query(
      `UPDATE orders SET status = 'Expired'
       WHERE status = 'Pending' AND payment_status <> 'Paid' AND qr_expires_at < UTC_TIMESTAMP()`
    );
  });
}

// Compares our order with the REAL invoice from Xendit and marks it paid if it is.
async function applyInvoice(order, invoice) {
  if (!['PAID', 'SETTLED'].includes(invoice.status)) return false;

  // never accept a payment for the wrong amount
  if (Number(invoice.amount) !== Number(order.total) || invoice.currency !== 'PHP') {
    console.error(`Payment amount mismatch on order ${order.order_id}`);
    return false;
  }

  return tx(async conn => {
    const [[o]] = await conn.query('SELECT * FROM orders WHERE order_id = ? FOR UPDATE', [order.order_id]);
    if (!o || o.payment_status === 'Paid') return false; // already handled (webhooks can repeat)

    // paid just after our timer ran out: honour the payment and bring the order back
    const revive = o.status === 'Expired';
    await conn.query(
      `UPDATE orders
          SET payment_status = 'Paid', paid_at = UTC_TIMESTAMP(), status = ?,
              qr_expires_at = UTC_TIMESTAMP() + INTERVAL ? HOUR
        WHERE order_id = ?`,
      [revive ? 'Pending' : o.status, cfg.payments.paidHours, o.order_id]
    );
    if (revive && o.user_voucher_id) {
      await conn.query(`UPDATE user_vouchers SET status = 'Reserved' WHERE user_voucher_id = ? AND status = 'Available'`, [o.user_voucher_id]);
    }
    return true;
  });
}

// If the matching order is an unpaid online order, ask Xendit whether it has been paid.
// This is also what makes testing on localhost possible (webhooks can't reach your PC).
async function syncPayment(whereSql, args) {
  if (!cfg.payments.enabled) return;
  const [rows] = await pool.query(
    `SELECT * FROM orders WHERE ${whereSql} AND payment_status = 'Awaiting' AND payment_ref IS NOT NULL LIMIT 1`,
    args
  );
  if (!rows[0]) return;
  try {
    await applyInvoice(rows[0], await getInvoice(rows[0].payment_ref));
  } catch (err) {
    console.error('Payment check failed:', err.message);
  }
}

// The automatic cleanup that keeps the database small.
async function cleanupOrders() {
  await expireStaleOrders();
  const [a] = await pool.query(
    `DELETE FROM orders WHERE status IN ('Expired','Cancelled') AND payment_status <> 'Paid'
     AND created_at < UTC_TIMESTAMP() - INTERVAL ? DAY`,
    [cfg.keepExpiredDays]
  );
  const [b] = await pool.query(
    `DELETE FROM orders WHERE status = 'Completed'
     AND completed_at < UTC_TIMESTAMP() - INTERVAL ? DAY`,
    [cfg.keepCompletedDays]
  );

  await pool.query('DELETE FROM password_resets WHERE expires_at < UTC_TIMESTAMP() - INTERVAL 1 DAY');

  return { removed_expired_or_cancelled: a.affectedRows, removed_completed: b.affectedRows };
}

module.exports = {
  SELECT_ORDER, attachLines, formatOrder, findOrder, listOrders,
  expireStaleOrders, applyInvoice, syncPayment, cleanupOrders,
};