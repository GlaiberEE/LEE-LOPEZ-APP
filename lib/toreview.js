'use strict';
// v2.47: "To review". One list with what needs this person, by kind.
// The Home number (ME.pending) is the length of this same list, so the number and the screen always match.
// Nothing new is counted: these are the same rules the count used before (v2.46), in the same order of urgency.
const { localToday } = require('./followup');

function collect(db, user) {
  const out = { approve: [], docs: [], scans: [], notices: [], cases: [], sales: [], sms: [], waiting: 0 };
  if (!user) return { ...out, total: 0 };
  const mine = r => { try { return JSON.parse(r || '[]').includes(user.id); } catch { return false; } };
  const waitingCO = "NOT EXISTS (SELECT 1 FROM change_orders wc WHERE wc.sub_doc_id=d.id AND wc.status='pendiente')";

  if (user.role === 'worker') {
    // notices from the office that the sub has to answer
    out.notices = db.prepare("SELECT id FROM notices WHERE to_user_id=? AND status='enviado' ORDER BY id").all(user.id).map(r => r.id);
  }
  if (user.role === 'pm') {
    out.docs = db.prepare(`SELECT d.id FROM sub_docs d JOIN jobs j ON j.id=d.job_id WHERE j.pm_id=? AND d.status='enviado' AND ${waitingCO} ORDER BY d.id`).all(user.id).map(r => r.id);
    out.notices = db.prepare("SELECT n.id FROM notices n JOIN jobs j ON j.id=n.job_id WHERE j.pm_id=? AND n.status='respondido' ORDER BY n.id").all(user.id).map(r => r.id);
    out.scans = db.prepare("SELECT id FROM scans WHERE created_by=? AND status='por_asignar' ORDER BY id").all(user.id).map(r => r.id);
  }
  if (user.role === 'owner') {
    out.approve = db.prepare("SELECT id FROM change_requests WHERE status='pendiente' AND user_id<>? ORDER BY id").all(user.id).map(r => r.id);
    out.waiting = db.prepare("SELECT COUNT(*) n FROM change_requests WHERE status='pendiente' AND user_id=?").get(user.id).n;
    // sub documents to review, without the ones this owner already approved (they wait for the other owner)
    out.docs = db.prepare(`SELECT id, status, unlock, unlock_ok, corr_ok, prev FROM sub_docs d WHERE (status='enviado' AND ${waitingCO}) OR unlock='pedido' ORDER BY id`).all()
      .filter(d => !((d.unlock === 'pedido' && mine(d.unlock_ok)) || (d.status === 'enviado' && d.prev && mine(d.corr_ok)))).map(d => d.id);
    out.notices = db.prepare("SELECT id FROM notices WHERE status='respondido' ORDER BY id").all().map(r => r.id);
    out.scans = db.prepare("SELECT id FROM scans WHERE status='por_asignar' ORDER BY id").all().map(r => r.id);
    out.sms = db.prepare("SELECT s.phone, MAX(u.name) name, COUNT(*) n FROM sms s LEFT JOIN users u ON u.id=s.user_id WHERE s.direction='in' AND s.read_at='' GROUP BY s.phone ORDER BY MAX(s.id) DESC").all()
      .map(r => ({ phone: r.phone, name: r.name || '', n: r.n }));
  }
  // cases with a new message, and cases in this person's charge that are late
  const cases = new Map();
  for (const i of require('./issues').unreadList(db, user)) cases.set(i.id, { id: i.id, title: i.title, client_name: i.client_name, why: 'unread' });
  for (const i of db.prepare("SELECT i.id, i.title, j.client_name FROM issues i JOIN jobs j ON j.id=i.job_id WHERE i.assignee_id=? AND i.status<>'resuelto' AND (i.due_date<>'' AND i.due_date<?) ORDER BY i.due_date").all(user.id, localToday())) {
    if (cases.has(i.id)) { cases.get(i.id).why = 'unread_late'; continue; }
    cases.set(i.id, { id: i.id, title: i.title, client_name: i.client_name, why: 'late' });
  }
  out.cases = [...cases.values()];
  // sales: new clients and follow-ups due (each client once, even if it is both)
  const sales = new Map();
  for (const j of require('./sales').pendingList(db, user)) sales.set(j.id, { id: j.id, client_name: j.client_name, why: j.lead_new ? 'new' : 'follow_up', date: j.follow_up_date || '' });
  if (user.role === 'owner') for (const j of db.prepare('SELECT id, client_name FROM jobs WHERE lead_new=1 ORDER BY id').all()) if (!sales.has(j.id)) sales.set(j.id, { id: j.id, client_name: j.client_name, why: 'new', date: '' });
  out.sales = [...sales.values()];

  const smsN = out.sms.reduce((a, r) => a + r.n, 0);
  const total = out.approve.length + out.docs.length + out.scans.length + out.notices.length + out.cases.length + out.sales.length + smsN;
  return { ...out, total };
}

function routes(db, add, { requireRole }) {
  add('GET', '/api/review', ({ user }) => {
    requireRole(user, 'owner', 'pm', 'worker', 'sales', 'admin', 'accountant', 'client');
    return collect(db, user);
  });
}

module.exports = { collect, routes };
