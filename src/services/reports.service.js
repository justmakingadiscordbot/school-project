// Report-a-problem inbox. Anyone in the school writes to the HR desk; every
// message is kept verbatim and the AI only adds a cleaned summary + severity so
// HR can sort the queue. HR always has the unfiltered list as a safety net.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const gemini = require('../utils/gemini');

const CATEGORIES = ['safety', 'conduct', 'grades', 'account', 'payments', 'technical', 'other', 'unclear'];
const CATEGORY_LABELS = {
  safety: 'Safety',
  conduct: 'Conduct',
  grades: 'Grades',
  account: 'Accounts',
  payments: 'Payments',
  technical: 'Technical',
  other: 'Other',
  unclear: 'Unclear / random',
};
const STATUSES = ['open', 'in_review', 'resolved'];
const HR_ROLES = ['hr', 'admin'];

const BASE = `SELECT r.*, u.name AS author_name, u.role AS author_role, u.member_no AS author_member_no,
                     (SELECT COUNT(*) FROM report_replies x WHERE x.report_id = r.id) AS reply_count
                FROM reports r
                JOIN users u ON u.id = r.author_id`;

function schoolIdOf(user) {
  if (user.school_id) return user.school_id;
  const first = db.prepare('SELECT id FROM schools ORDER BY id LIMIT 1').get();
  return first ? first.id : null;
}

function schoolScope(user, where = '') {
  if (!user.school_id) return { sql: where, params: [] };
  return {
    sql: where ? `${where} AND r.school_id = ?` : ' WHERE r.school_id = ?',
    params: [user.school_id],
  };
}

function isDesk(user) {
  return HR_ROLES.includes(user.role);
}

function clampSeverity(value) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? Math.min(5, Math.max(1, n)) : 3;
}

// Used when Gemini is unavailable — never blocks the writer, never loses a report.
function heuristics(title, body) {
  const text = `${title} ${body}`.toLowerCase().trim();
  const looksRandom =
    text.length < 28 ||
    /^(test|testing|asdf|hello|hi|hey|nothing|lol|random|no problem)\b/.test(text) ||
    (!/(problem|issue|wrong|help|need|please|fix|grade|exam|pay|account|teacher|student|class|school|bully|fight|bug|error)/.test(text) && text.length < 90);
  if (looksRandom) {
    return { category: 'unclear', severity: 1, summary: String(body).replace(/\s+/g, ' ').trim().slice(0, 280), important: false, random: true };
  }
  const category =
    /(threat|unsafe|violen|weapon|abus|harass|self.?harm|emergency)/.test(text) ? 'safety' :
    /(bully|behav|rude|fight|cheat|cheating|disrespect)/.test(text) ? 'conduct' :
    /(money|salary|pay|fee|refund|bribe|fraud|invoice)/.test(text) ? 'payments' :
    /(grade|exam|marks|score|correction|answer)/.test(text) ? 'grades' :
    /(login|password|account|access|member id)/.test(text) ? 'account' :
    /(bug|error|crash|broken|app|website)/.test(text) ? 'technical' : 'other';
  const severity =
    category === 'safety' ? 5 :
    category === 'payments' ? 4 :
    (category === 'conduct' || category === 'grades' || category === 'account') ? 3 : 2;
  return {
    category,
    severity,
    summary: String(body).replace(/\s+/g, ' ').trim().slice(0, 280),
    important: severity >= 3,
    random: false,
  };
}

const TRIAGE_SYSTEM =
  'You are the intake assistant for a school HR desk. Read one message and classify it. ' +
  'Return STRICT JSON only: ' +
  '{"category":"safety|conduct|grades|account|payments|technical|other|unclear",' +
  '"severity":1-5,' +
  '"summary":"neutral one or two sentence restatement of the writer\'s problem",' +
  '"important":true|false,' +
  '"random":true|false}. ' +
  'Categories: safety = danger, abuse, threats, self-harm; conduct = bullying, cheating, rude behaviour; ' +
  'grades = marks, exams, corrections, fairness; account = login, password, member ID, access; ' +
  'payments = fees, money, refunds; technical = bugs or broken pages; other = a real school problem that fits nowhere else. ' +
  'Use unclear when the message is a test, a joke, random text, or has no actionable school problem — then random = true. ' +
  'Severity: 5 = immediate danger; 4 = money, legal or account-access risk; 3 = grades, fairness or a serious complaint; ' +
  '2 = technical annoyance; 1 = suggestion, minor request or unclear message. ' +
  'important is true when the message needs a human reply soon. ' +
  'Never add facts, never give advice, never change the meaning. If the message is unclear, say so in the summary and use category unclear.';

// Fills in the AI fields for one report. Called in the background after a send
// and on demand from the HR desk ("re-run AI").
async function triage(reportId) {
  const report = db
    .prepare('SELECT r.*, u.role AS author_role FROM reports r JOIN users u ON u.id = r.author_id WHERE r.id = ?')
    .get(reportId);
  if (!report) return;

  let result;
  let aiStatus = 'triaged';
  try {
    const out = await gemini.generateJson(
      [
        {
          text:
            `Author role: ${report.author_role}\n` +
            `Title: ${report.title}\n` +
            `Category picked by the writer: ${report.category}\n` +
            `Message:\n${report.body}`,
        },
      ],
      { system: TRIAGE_SYSTEM, fast: true, maxOutputTokens: 800 }
    );
    result = {
      category: CATEGORIES.includes(out.category) ? out.category : 'other',
      severity: clampSeverity(out.severity),
      summary: String(out.summary || '').replace(/\s+/g, ' ').trim().slice(0, 320),
      important: out.important === true,
      random: out.random === true || out.category === 'unclear',
    };
    if (!result.summary) result = heuristics(report.title, report.body);
  } catch (err) {
    // AI down or out of quota — keep the report, flag it for a human check.
    console.error('[reports] AI triage failed:', err.message);
    result = heuristics(report.title, report.body);
    aiStatus = 'failed';
  }

  // random/unclear messages never enter the priority queue, but they always
  // stay visible in the All messages and Unclear tabs — nothing is discarded.
  const pick = aiStatus === 'failed'
    ? 1
    : result.category === 'unclear' || result.random
      ? 0
      : result.important || result.severity >= 3 ? 1 : 0;
  db.prepare(
    `UPDATE reports
        SET category = ?, severity = ?, ai_summary = ?, ai_status = ?, ai_pick = ?,
            updated_at = datetime('now')
      WHERE id = ?`
  ).run(result.category, result.severity, result.summary, aiStatus, pick, reportId);
}

function create(user, { title, body, category } = {}) {
  const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim();
  const cleanBody = String(body || '').trim();
  if (cleanTitle.length < 3) throw new ApiError(400, 'Give your report a short title (at least 3 characters)');
  if (cleanBody.length < 10) throw new ApiError(400, 'Describe the problem in at least 10 characters');
  if (cleanTitle.length > 140) throw new ApiError(400, 'Keep the title under 140 characters');
  if (cleanBody.length > 4000) throw new ApiError(400, 'Keep the message under 4000 characters');

  const info = db
    .prepare(
      `INSERT INTO reports (school_id, author_id, title, body, category)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(
      schoolIdOf(user),
      user.id,
      cleanTitle,
      cleanBody,
      CATEGORIES.includes(category) ? category : 'other'
    );

  // don't make the writer wait on Gemini — the queue shows "reading…" until it lands
  triage(info.lastInsertRowid).catch((err) => console.error('[reports] triage crash:', err.message));
  return getThread(user, info.lastInsertRowid);
}

function repliesFor(reportId) {
  return db
    .prepare(
      `SELECT rr.*, u.name AS author_name, u.role AS author_role
         FROM report_replies rr
         JOIN users u ON u.id = rr.author_id
        WHERE rr.report_id = ?
        ORDER BY rr.created_at ASC, rr.id ASC`
    )
    .all(reportId);
}

function getThread(user, id) {
  const report = db.prepare(`${BASE} WHERE r.id = ?`).get(Number(id));
  if (!report) throw new ApiError(404, 'Report not found');
  if (!isDesk(user) && report.author_id !== user.id) {
    throw new ApiError(403, 'That report belongs to someone else');
  }
  if (isDesk(user) && user.school_id && report.school_id && report.school_id !== user.school_id) {
    throw new ApiError(403, 'That report belongs to another school');
  }
  report.replies = repliesFor(report.id);
  return report;
}

function listMine(user) {
  const scope = schoolScope(user, ' WHERE r.author_id = ?');
  const rows = db.prepare(`${BASE}${scope.sql} ORDER BY r.created_at DESC, r.id DESC`).all(user.id, ...scope.params);
  for (const row of rows) row.replies = repliesFor(row.id);
  return rows;
}

function desk(user, view = 'ai') {
  if (!isDesk(user)) throw new ApiError(403, 'Only the HR desk can open this inbox');
  const scope = schoolScope(user);
  const all = db.prepare(`${BASE}${scope.sql} ORDER BY r.created_at DESC, r.id DESC`).all(...scope.params);

  // reports still waiting on the AI stay in All messages only, so nothing hides
  const triaged = all.filter((r) => r.ai_status !== 'pending');
  const prioritized = triaged.filter((r) => r.ai_pick === 1 && r.category !== 'unclear');

  const byCategory = {};
  for (const key of CATEGORIES) {
    byCategory[key] = triaged.filter((r) => r.category === key).length;
  }

  let items;
  if (view === 'all') items = all;
  else if (CATEGORIES.includes(view)) items = triaged.filter((r) => r.category === view);
  else items = prioritized;

  items = [...items].sort(
    view === 'all'
      ? (a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id
      : (a, b) =>
          b.severity - a.severity ||
          String(a.created_at).localeCompare(String(b.created_at)) ||
          a.id - b.id
  );

  return {
    view: view === 'all' || CATEGORIES.includes(view) ? view : 'ai',
    items,
    categories: CATEGORIES.map((key) => ({ key, count: byCategory[key] })),
    counts: {
      ai: prioritized.length,
      all: all.length,
      open: all.filter((r) => r.status !== 'resolved').length,
      critical: all.filter((r) => r.status !== 'resolved' && r.severity >= 4).length,
      pending: all.filter((r) => r.ai_status === 'pending').length,
    },
  };
}

function reply(user, id, body) {
  const report = getThread(user, id); // permission + existence check
  const text = String(body || '').trim();
  if (text.length < 2) throw new ApiError(400, 'Write a reply first');
  if (text.length > 3000) throw new ApiError(400, 'Keep replies under 3000 characters');

  db.prepare('INSERT INTO report_replies (report_id, author_id, body) VALUES (?, ?, ?)').run(report.id, user.id, text);
  // a human answered — anything still marked open is now being looked at
  if (isDesk(user) && report.status === 'open') {
    db.prepare("UPDATE reports SET status = 'in_review', updated_at = datetime('now') WHERE id = ?").run(report.id);
  } else {
    db.prepare("UPDATE reports SET updated_at = datetime('now') WHERE id = ?").run(report.id);
  }
  return getThread(user, report.id);
}

function setStatus(user, id, status) {
  if (!isDesk(user)) throw new ApiError(403, 'Only the HR desk can change a report status');
  if (!STATUSES.includes(status)) throw new ApiError(400, 'Unknown status');
  getThread(user, id);
  db.prepare("UPDATE reports SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, Number(id));
  return getThread(user, id);
}

async function retriage(user, id) {
  if (!isDesk(user)) throw new ApiError(403, 'Only the HR desk can re-run the AI');
  getThread(user, id);
  db.prepare("UPDATE reports SET ai_status = 'pending' WHERE id = ?").run(Number(id));
  await triage(Number(id));
  return getThread(user, id);
}

module.exports = {
  CATEGORIES,
  CATEGORY_LABELS,
  STATUSES,
  create,
  listMine,
  getThread,
  desk,
  reply,
  setStatus,
  retriage,
  triage,
};
