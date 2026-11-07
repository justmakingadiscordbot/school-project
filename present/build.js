const pptxgen = require("pptxgenjs");

const p = new pptxgen();
p.layout = "LAYOUT_WIDE";
p.author = "School Portal";
p.title = "School Portal — full feature tour";

// palette straight from the portal's design sheet
const NAVY = "17255C", BLUE = "0A7FEB", MINT = "C4EA9A", INK = "1B2745", MUTED = "64708C", PAPER = "FFFFFF", SOFT = "E5F2FE";
const W = 13.33, H = 7.5, M = 0.5;
const F = "Segoe UI";
const SHOTS = "present/shots/";

const shadow = () => ({ type: "outer", color: "17255C", blur: 8, offset: 3, angle: 45, opacity: 0.18 });
const bu = () => ({ code: "25B8", indent: 12 });

// screenshot slide: title + bullets left, framed screenshot right
function shotSlide(title, subtitle, img, bullets) {
  const s = p.addSlide();
  s.background = { color: PAPER };
  s.addText(title, { x: M, y: 0.42, w: 12.3, h: 0.6, fontSize: 30, bold: true, color: NAVY, fontFace: F, margin: 0 });
  s.addText(subtitle, { x: M, y: 1.02, w: 12.3, h: 0.4, fontSize: 15, color: MUTED, fontFace: F, margin: 0 });
  // screenshot right, framed
  const iw = 7.35, ih = iw * 810 / 1440; // 4.13
  const ix = W - M - iw, iy = 1.65;
  s.addShape(p.shapes.ROUNDED_RECTANGLE, { x: ix - 0.09, y: iy - 0.09, w: iw + 0.18, h: ih + 0.18, fill: { color: PAPER }, line: { color: NAVY, width: 2 }, rectRadius: 0.08, shadow: shadow() });
  s.addImage({ path: SHOTS + img, x: ix, y: iy, w: iw, h: ih });
  // bullets left
  s.addText(bullets.map((b, i) => ({ text: b, options: { bullet: bu(), breakLine: true, color: INK } })), {
    x: M, y: 1.8, w: 4.9, h: 4.6, fontSize: 15.5, fontFace: F, paraSpaceAfter: 12, margin: 0, valign: "top",
  });
  s.addText("School Portal", { x: M, y: H - 0.42, w: 3, h: 0.3, fontSize: 10.5, color: MUTED, fontFace: F, margin: 0 });
  return s;
}

// ---- 1 · cover (dark) ----
{
  const s = p.addSlide();
  s.background = { color: NAVY };
  s.addImage({ path: "public/assets/icon-192.png", x: W / 2 - 0.75, y: 1.15, w: 1.5, h: 1.5 });
  s.addText([
    { text: "School ", options: { color: "FFFFFF" } },
    { text: "Portal", options: { color: MINT } },
  ], { x: 1, y: 2.9, w: W - 2, h: 1.1, fontSize: 60, bold: true, align: "center", fontFace: F, margin: 0 });
  s.addText("progress today, points tomorrow", { x: 1, y: 4.05, w: W - 2, h: 0.6, fontSize: 22, color: "9FB4E8", align: "center", fontFace: F, margin: 0 });
  s.addText("A full tour of every feature — school, subjects, lessons, AI, exams, economy", { x: 1, y: 5.5, w: W - 2, h: 0.5, fontSize: 15, color: "C9D6F5", align: "center", fontFace: F, margin: 0 });
}

// ---- 2 · getting started ----
shotSlide("Every school is self-service", "Register once — then create a school or join one with its code.", "02-login.png", [
  "No demo accounts: the portal starts truly empty",
  "The founder creates a school and becomes its admin — with a 6-character join code to share",
  "Everyone else joins with the code and starts as a student; the admin promotes roles",
  "Security from day one: brute-force limits on logins, XSS-safe pages, school-scoped data",
]);

// ---- 3 · admin: school & subjects ----
shotSlide("Admin — the school tree and subjects", "Groups, classes, subjects per group — plus the join code, always at hand.", "05-admin-school.png", [
  "Groups (Secondary 1…) with classes (1A…) inside them",
  "Subjects are created per group and assigned to one teacher",
  "Every group gets an announcement chat room; every class its own chat — automatically",
  "The join code lives here: one click to copy and share",
]);

// ---- 4 · admin: members ----
shotSlide("Admin — find any member, set roles, kick", "Type an ID (SP-0004), and manage that person directly.", "06-admin-users.png", [
  "Look up a member by their signed ID or numeric user id",
  "Change roles in one click: student, teacher, admin",
  "Kick removes them from the school — placement, grants and subject assignments cleared, account kept",
  "A kicked member can rejoin with the code — or move to another school",
]);

// ---- 5 · teacher zone: photos → AI ----
shotSlide("Teacher Zone — photos become a lesson", "Up to 8 photos of any teaching material, analyzed by AI.", "07-teacher-progress.png", [
  "Pick your subject, snap the material — no typing questions by hand",
  "A live progress bar tracks the AI: uploading → reading → writing drafts",
  "Gemini extracts a full summary, key topics and 20 draft questions",
  "Requests can never hang: timeouts with automatic model fallback",
]);

// ---- 6 · teacher zone: drafts ----
shotSlide("Review, edit, decide — then publish once", "Every AI draft is editable, and nothing publishes without the teacher's sign-off.", "08-teacher-drafts.png", [
  "Each draft shows its type, answer key and point value",
  "Slot picker routes every question: homework, exam, or leave it out",
  "Fixed paper sizes: exactly 5 exam questions, 15 homework questions",
  "The 5 exam questions become three papers — A, B and C — shuffled to stop copying",
]);

// ---- 7 · teacher zone: authoring ----
shotSlide("Teachers can write their own questions too", "Full authoring next to the AI drafts — plus an editable summary.", "09-teacher-addquestion.png", [
  "Add questions by hand: all four types, with options and point values",
  "Edit any AI draft: prompt, key, type, options, points",
  "The material summary is editable — it feeds the lesson's Explanation panel",
  "One button publishes the lesson: course pack, homework, exams and a PDF explainer",
]);

// ---- 8 · students: subjects & lessons ----
shotSlide("Students see their world, nothing else", "Subjects belong to groups — lessons live inside them.", "11-student-subject.png", [
  "A student only sees the subjects of their own group",
  "Each lesson card shows progress: homework solved, exam solved",
  "Solve both papers and the lesson is marked COMPLETED",
  "Teachers and admins see the same pages from their side of the school",
]);

// ---- 9 · lesson: explanation ----
shotSlide("The lesson page — explained first", "Four panels: Explanation, AI assistant, Exam, Homework.", "12-course-explanation.png", [
  "The summary and key topics the teacher approved, on top",
  "A printable PDF study handout is generated automatically with every lesson",
  "The AI assistant answers from this lesson's material and the teacher's notes",
]);

// ---- 10 · lesson: exam & homework ----
shotSlide("Exams with integrity, homework with stakes", "Timed, personalized papers with instant marking.", "13-course-exam.png", [
  "Exams: 20-minute timer with automatic hand-in, 80% to pass, straight into the gradebook",
  "Each student sits their own paper (A/B/C) — neighbours can't copy",
  "Strict answer keys mark first; typed answers get an AI meaning-check — 'O2' earns the point that 'oxygen' keyed",
  "After handing in: every question marked, your answer shown, keys revealed on misses",
]);

// ---- 11 · ai assistant ----
shotSlide("A study coach that knows the student", "One assistant across every course — and it has seen the wrong answers.", "15-assistant.png", [
  "Reads all the student's lessons and their recent mistakes",
  "Explains any topic, then prioritizes exactly what to study next",
  "Chat history persists; a Clear-chat button resets it",
  "Locked during exams — no asking the AI mid-paper",
]);

// ---- 12 · chats ----
shotSlide("Chats that the school controls", "Rooms exist because the school exists — no wild groups.", "16-chats.png", [
  "Announcement rooms: staff post, students read (composer hidden)",
  "Class chats: full conversation for the class members",
  "Direct messages stay inside the school",
  "Admins can rename any room; the poll repaints only on new messages — no flicker",
]);

// ---- 13 · economy & grades ----
shotSlide("Points students actually feel", "Earn on papers, spend at the market.", "17-wallet.png", [
  "Full marks on papers earn points; the ledger records every movement",
  "The market is student-only: snacks, supplies, digital items with stock control",
  "Admins fulfill physical orders and can adjust any balance with a reason",
  "The gradebook is fed by real exam attempts — never by hand-waving",
]);

// ---- 14 · closing (dark) ----
{
  const s = p.addSlide();
  s.background = { color: NAVY };
  s.addText("Built, tested, secured.", { x: 1, y: 0.8, w: W - 2, h: 0.9, fontSize: 40, bold: true, color: "FFFFFF", align: "center", fontFace: F, margin: 0 });
  const stats = [
    ["108", "automated checks, all green"],
    ["22", "pages swept for errors — zero found"],
    ["6", "security layers: scoping, escaping, rate limits, headers, school checks, strong secrets"],
    ["1", "Android app, always current, signed"],
  ];
  stats.forEach(([num, label], i) => {
    const x = 0.7 + i * 3.05;
    s.addText(num, { x, y: 2.1, w: 2.8, h: 1.1, fontSize: 64, bold: true, color: MINT, align: "center", fontFace: F, margin: 0 });
    s.addText(label, { x: x + 0.15, y: 3.25, w: 2.5, h: 1.0, fontSize: 13.5, color: "C9D6F5", align: "center", fontFace: F, margin: 0 });
  });
  s.addText([
    { text: "Runs on one PC — ", options: { color: "C9D6F5" } },
    { text: "node src/server.js", options: { color: MINT } },
    { text: " — with a public Cloudflare tunnel for the world, and the Android app in everyone's pocket.", options: { color: "C9D6F5" } },
  ], { x: 1.2, y: 4.9, w: W - 2.4, h: 0.8, fontSize: 15, align: "center", fontFace: F, margin: 0 });
  s.addText("progress today, points tomorrow", { x: 1, y: 6.4, w: W - 2, h: 0.5, fontSize: 18, color: "9FB4E8", align: "center", fontFace: F, margin: 0 });
}

p.writeFile({ fileName: "D:/school projecy/School-Portal-Presentation.pptx" }).then(() => console.log("deck written"));
