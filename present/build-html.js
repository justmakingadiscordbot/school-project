// builds School-Portal-Presentation.html — a self-contained animated slideshow
const fs = require('fs');

const b64 = (p) => 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
const shot = (name) => b64('present/shots/' + name);
const icon = b64('public/assets/icon-192.png');

const SLIDES = [
  { type: 'cover' },
  { title: 'Every school is self-service', sub: 'Register once — then create a school or join one with its code.', img: shot('02-login.png'),
    bullets: ['No demo accounts: the portal starts truly empty', 'The founder creates a school and becomes its admin — with a 6-character join code to share', 'Everyone else joins with the code and starts as a student; the admin promotes roles', 'Everything is scoped to your school — nobody ever sees anyone else\u2019s data'] },
  { title: 'Admin — the school tree and subjects', sub: 'Groups, classes, subjects per group — plus the join code, always at hand.', img: shot('05-admin-school.png'),
    bullets: ['Groups (Secondary 1\u2026) with classes (1A\u2026) inside them', 'Subjects are created per group and assigned to one teacher', 'Every group gets an announcement chat room; every class its own chat \u2014 automatically', 'The join code lives here: one click to copy and share'] },
  { title: 'Admin — find any member, set roles, kick', sub: 'Type an ID (SP-0004), and manage that person directly.', img: shot('06-admin-users.png'),
    bullets: ['Look up a member by their signed ID or numeric user id', 'Change roles in one click: student, teacher, admin', 'Kick removes them from the school \u2014 placement, grants and subject assignments cleared, account kept', 'A kicked member can rejoin with the code \u2014 or move to another school'] },
  { title: 'Teacher Zone — photos become a lesson', sub: 'Up to 8 photos of any teaching material, analyzed by AI.', img: shot('07-teacher-progress.png'),
    bullets: ['Pick your subject, snap the material \u2014 no typing questions by hand', 'A live progress bar tracks the AI: uploading \u2192 reading \u2192 writing drafts', 'Gemini extracts a full summary, key topics and 20 draft questions', 'Requests can never hang: timeouts with automatic model fallback'] },
  { title: 'Review, edit, decide \u2014 then publish once', sub: 'Every AI draft is editable, and nothing publishes without the teacher\u2019s sign-off.', img: shot('08-teacher-drafts.png'),
    bullets: ['Each draft shows its type, answer key and point value', 'Slot picker routes every question: homework, exam, or leave it out', 'Fixed paper sizes: exactly 5 exam questions, 15 homework questions', 'The 5 exam questions become three papers \u2014 A, B and C \u2014 shuffled to stop copying'] },
  { title: 'Teachers can write their own questions too', sub: 'Full authoring next to the AI drafts \u2014 plus an editable summary.', img: shot('09-teacher-addquestion.png'),
    bullets: ['Add questions by hand: all four types, with options and point values', 'Edit any AI draft: prompt, key, type, options, points', 'The material summary is editable \u2014 it feeds the lesson\u2019s Explanation panel', 'One button publishes the lesson: course pack, homework, exams and a PDF explainer'] },
  { title: 'Students see their world, nothing else', sub: 'Subjects belong to groups \u2014 lessons live inside them.', img: shot('11-student-subject.png'),
    bullets: ['A student only sees the subjects of their own group', 'Each lesson card shows progress: homework solved, exam solved', 'Solve both papers and the lesson is marked COMPLETED', 'Teachers and admins see the same pages from their side of the school'] },
  { title: 'The lesson page — explained first', sub: 'Four panels: Explanation, AI assistant, Exam, Homework.', img: shot('12-course-explanation.png'),
    bullets: ['The summary and key topics the teacher approved, on top', 'A printable PDF study handout is generated automatically with every lesson', 'The AI assistant answers from this lesson\u2019s material and the teacher\u2019s notes'] },
  { title: 'Exams with integrity, homework with stakes', sub: 'Timed, personalized papers with instant marking.', img: shot('13-course-exam.png'),
    bullets: ['Exams: 20-minute timer with automatic hand-in, 80% to pass, straight into the gradebook', 'Each student sits their own paper (A/B/C) \u2014 neighbours can\u2019t copy', 'Strict answer keys mark first; typed answers get an AI meaning-check \u2014 \u201cO2\u201d earns the point that \u201coxygen\u201d keyed', 'After handing in: every question marked, your answer shown, keys revealed on misses'] },
  { title: 'The study coach that knows the student', sub: 'One assistant across every course \u2014 and it has seen the wrong answers.', img: shot('15-assistant.png'),
    bullets: ['Reads all the student\u2019s lessons and their recent mistakes', 'Explains any topic, then prioritizes exactly what to study next', 'Chat history persists; a Clear-chat button resets it', 'Locked during exams \u2014 no asking the AI mid-paper'] },
  { title: 'Chats that the school controls', sub: 'Rooms exist because the school exists \u2014 no wild groups.', img: shot('16-chats.png'),
    bullets: ['Announcement rooms: staff post, students read (composer hidden)', 'Class chats: full conversation for the class members', 'Direct messages stay inside the school', 'Admins can rename any room \u2014 and the whole portal speaks Arabic to whoever writes in it'] },
  { title: 'Points students actually feel', sub: 'Earn on papers, spend at the market.', img: shot('17-wallet.png'),
    bullets: ['Full marks on papers earn points; the ledger records every movement', 'The market is student-only: snacks, supplies, digital items with stock control', 'Admins fulfill physical orders and can adjust any balance with a reason', 'The gradebook is fed by real exam attempts \u2014 never by hand-waving'] },
  { type: 'phone' },
  { type: 'closing' },
];

const phoneImg = shot('20-phone.png');

function slideHTML(s, i) {
  const inner = [];
  if (s.type === 'cover' || s.type === 'closing') {
    inner.push(`<img class="a icon" src="${icon}">`);
    inner.push(`<h1 class="a">School <span class="mint">Portal</span></h1>`);
    inner.push(`<p class="a tagline">progress today, points tomorrow</p>`);
    if (s.type === 'closing') inner.push(`<p class="a outro">Works everywhere — one PC hosting, phones in every pocket</p>`);
  } else if (s.type === 'phone') {
    inner.push(`<div class="phonewrap a"><img class="phone" src="${phoneImg}"></div>`);
    inner.push(`<div class="txt"><h2 class="a">One portal — PC and phone</h2>`);
    inner.push(`<p class="a sub">The same site, packaged as a fullscreen Android app that is always up to date.</p>`);
    inner.push(`<ul class="a">${['The Android app opens the portal fullscreen — no address bar, no browser chrome', 'It is always current: every site update reaches the phone instantly', 'Teacher Zone photo upload opens the phone\u2019s gallery directly', 'Lesson PDFs open in the phone\u2019s browser with the session attached', 'Role changes appear on the phone without logging out', 'Works at home over Wi-Fi and anywhere through the public tunnel'].map(b => `<li>${b}</li>`).join('')}</ul></div>`);
  } else {
    inner.push(`<div class="txt"><h2 class="a">${s.title}</h2><p class="a sub">${s.sub}</p>`);
    inner.push(`<ul class="a">${s.bullets.map(b => `<li>${b}</li>`).join('')}</ul></div>`);
    inner.push(`<div class="frame a"><img src="${s.img}"></div>`);
  }
  return `<section class="slide ${s.type === 'cover' || s.type === 'closing' ? 'dark cover' : ''}" data-i="${i}"><div class="stage">${inner.join('')}</div></section>`;
}

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>School Portal — Feature Tour</title>
<style>
  * { margin: 0; box-sizing: border-box; }
  html, body { height: 100%; background: #0d1b3f; font-family: 'Segoe UI', system-ui, sans-serif; overflow: hidden; }
  .slide { position: absolute; inset: 0; display: none; background: #ffffff; }
  .slide.dark { background: #17255c; }
  .slide.active { display: block; }
  .stage { position: absolute; inset: 0; display: flex; align-items: center; gap: 3.5vw; padding: 5vh 5vw; }
  .slide.dark .stage, .slide.cover .stage { background: #17255c; }
  h1 { font-size: 5.2vw; color: #fff; }
  h1 .mint { color: #c4ea9a; }
  h2 { font-size: 2.6vw; color: #17255c; margin-bottom: .8vh; }
  .tagline { font-size: 1.8vw; color: #9fb4e8; margin-top: 1.5vh; }
  .outro { font-size: 1.3vw; color: #c9d6f5; margin-top: 2vh; }
  .sub { font-size: 1.15vw; color: #64708c; margin-bottom: 2.4vh; }
  .txt { flex: 1; min-width: 0; }
  ul { list-style: none; padding: 0; }
  li { font-size: 1.25vw; color: #1b2745; padding: .9vh 0; padding-left: 1.6em; position: relative; }
  li::before { content: '\\25B8'; position: absolute; left: 0; color: #0a7feb; }
  .dark li { color: #c9d6f5; }
  .frame { flex: 0 0 55%; border: 3px solid #17255c; border-radius: 12px; overflow: hidden; box-shadow: 6px 6px 0 rgba(23,37,92,.15); background: #fff; }
  .frame img { width: 100%; display: block; }
  .phonewrap { flex: 0 0 18%; border: 3px solid #17255c; border-radius: 18px; overflow: hidden; box-shadow: 6px 6px 0 rgba(23,37,92,.15); background: #fff; }
  .phonewrap img { width: 100%; display: block; }
  .icon { width: 9vw; border-radius: 1vw; display: block; margin: 0 auto 3vh; }
  .cover, .closing { text-align: center; }
  .cover .stage, .closing .stage { flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 0; }
  .dark { background: #17255c; }
  .dark h2, .dark .sub { color: #fff; }
  .dark li { color: #c9d6f5; }
  /* one-by-one entrance animations, re-triggered per slide */
  .a { opacity: 0; transform: translateY(18px); }
  .slide.active .a { animation: rise .55s cubic-bezier(.2,.9,.3,1) forwards; }
  .slide.active .a:nth-of-type(1), .slide.active .txt .a:nth-of-type(1) { animation-delay: .15s; }
  .slide.active .a:nth-of-type(2) { animation-delay: .55s; }
  .slide.active .a:nth-of-type(3) { animation-delay: .95s; }
  .slide.active .a:nth-of-type(4) { animation-delay: 1.35s; }
  .slide.active .a:nth-of-type(5) { animation-delay: 1.75s; }
  .slide.active ul.a { animation-delay: 1.15s; }
  @keyframes rise { to { opacity: 1; transform: none; } }
  /* hud */
  .hud { position: fixed; bottom: 2.2vh; right: 2vw; z-index: 9; display: flex; gap: 10px; align-items: center; }
  .hud button, .hud span { font: 600 15px 'Segoe UI'; background: #fff; color: #17255c; border: 2px solid #17255c; border-radius: 999px; padding: 8px 16px; cursor: pointer; }
  .hud span { cursor: default; }
  .bar { position: fixed; top: 0; left: 0; height: 4px; background: #0a7feb; z-index: 9; transition: width .3s; }
</style></head><body>
<div class="bar" id="bar"></div>
${SLIDES.map((s, i) => slideHTML(s, i)).join('')}
<div class="hud"><span id="count"></span><button onclick="go(1)">Next ▸</button><button onclick="fs()">⛶</button></div>
<script>
  const slides = [...document.querySelectorAll('.slide')];
  let i = 0;
  function show() {
    slides.forEach((s, k) => s.classList.toggle('active', k === i));
    document.getElementById('count').textContent = (i + 1) + ' / ' + slides.length;
    document.getElementById('bar').style.width = ((i + 1) / slides.length * 100) + '%';
  }
  function go(d) { i = Math.min(slides.length - 1, Math.max(0, i + d)); show(); }
  document.addEventListener('keydown', (e) => {
    if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(1); }
    if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); go(-1); }
    if (e.key === 'Home') { i = 0; show(); }
    if (e.key === 'End') { i = slides.length - 1; show(); }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('button, a')) go(1); });
  function fs() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
  show();
</script>
</body></html>`;

fs.writeFileSync('D:/school projecy/School-Portal-Presentation.html', html);
console.log('written:', Math.round(html.length / 1024) + ' KB,', SLIDES.length, 'slides');
