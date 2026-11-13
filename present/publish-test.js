const BASE = 'http://localhost:3000/api';
const fs = require('fs');

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: 'Bearer ' + opts.token } : {}) };
  const res = await fetch(BASE + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

(async () => {
  const admin = (await api('/auth/login', { method: 'POST', body: { userId: 'admin', password: 'admin123' } })).data;
  const materials = (await api('/ai/materials', { token: admin.token })).data;
  const mat = materials[materials.length - 1];
  console.log('material:', mat.id, '| is_course:', mat.is_course);
  if (mat.is_course) { console.log('already published'); return; }

  const detail = (await api('/ai/materials/' + mat.id, { token: admin.token })).data;
  const pending = detail.questions.filter(q => q.status === 'pending');
  console.log('pending questions:', pending.length);
  if (pending.length < 20) { console.log('need 20 pending'); return; }

  const hwIds = pending.slice(5).map(q => q.id);
  const exIds = pending.slice(0, 5).map(q => q.id);

  const groups = (await api('/groups', { token: admin.token })).data;
  const g = groups[0];

  const pub = await api('/ai/materials/' + mat.id + '/publish-course', {
    token: admin.token, method: 'POST',
    body: { title: 'Photosynthesis — AL Anwaar Schools', reward_points: 3, homework_question_ids: hwIds, exam_question_ids: exIds },
  });
  console.log('publish:', pub.status, '| pdf:', pub.data.pdf ? pub.data.pdf.download : 'none');
  console.log('materialId:', mat.id);
})();
