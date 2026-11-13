const BASE = 'http://localhost:3000/api';
const fs = require('fs');

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: 'Bearer ' + opts.token } : {}) };
  const res = await fetch(BASE + path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

(async () => {
  try {
    // 1. login as admin
    const admin = (await api('/auth/login', { method: 'POST', body: { userId: 'admin', password: 'admin123' } })).data;
    if (!admin.token) throw new Error('Admin login failed');

    // 2. find or create the group
    let groups = (await api('/groups', { token: admin.token })).data;
    let g = groups.find(x => x.name === 'Secondary 1');
    if (!g) g = (await api('/groups', { token: admin.token, method: 'POST', body: { name: 'Secondary 1' } })).data.group;
    console.log('group:', g.id, g.name);

    // 3. find or create the class
    const detail = (await api('/groups/' + g.id, { token: admin.token })).data;
    let k = detail.classes[0];
    if (!k) k = (await api('/groups/' + g.id + '/classes', { token: admin.token, method: 'POST', body: { name: '1A' } })).data;
    console.log('class:', k.id, k.name);

    // 4. create a teacher
    const staff = (await api('/admin/staff', { token: admin.token, method: 'POST', body: { name: 'Ms. Harper', role: 'teacher' } })).data;
    console.log('teacher created:', staff.loginId);
    const teacher = (await api('/auth/login', { method: 'POST', body: { userId: staff.loginId, password: staff.password } })).data;

    // 5. grant the teacher to the group
    await api('/groups/' + g.id + '/teachers', { token: admin.token, method: 'POST', body: { user_ids: [teacher.user.id] } });

    // 6. create the subject
    const subjects = (await api('/subjects', { token: admin.token })).data;
    let subj = subjects.find(x => x.name === 'Biology');
    if (!subj) subj = (await api('/subjects', { token: admin.token, method: 'POST', body: { name: 'Biology', group_id: g.id, teacher_id: teacher.user.id } })).data.subject;
    console.log('subject:', subj.id, subj.name);

    // 7. analyze photos (AI)
    const img = 'data:image/png;base64,' + fs.readFileSync('testpics/bio.png').toString('base64');
    console.log('AI analyzing photosynthesis...');
    const r = await api('/ai/materials/analyze', { token: teacher.token, method: 'POST', body: { subject_id: subj.id, images: [img] } });
    console.log('analyze:', r.status, '| drafts:', r.data.questions ? r.data.questions.length : 'N/A');
    if (r.status !== 201) { console.log('analyze failed:', JSON.stringify(r.data).slice(0, 200)); return; }

    // 8. publish the lesson
    const qs = (await api('/ai/materials/' + r.data.materialId, { token: teacher.token })).data.questions.filter(q => q.status === 'pending');
    const hwIds = qs.slice(5).map(q => q.id);
    const exIds = qs.slice(0, 5).map(q => q.id);
    console.log('publishing lesson...');
    const pub = await api('/ai/materials/' + r.data.materialId + '/publish-course', {
      token: teacher.token, method: 'POST',
      body: { title: 'Photosynthesis — AL Anwaar Schools', reward_points: 3, homework_question_ids: hwIds, exam_question_ids: exIds },
    });
    console.log('publish:', pub.status, '| pdf:', pub.data.pdf ? 'generated' : 'none');
    console.log('open: course.html#m=' + r.data.materialId);
  } catch (e) {
    console.log('ERROR:', e.message);
  }
})();
