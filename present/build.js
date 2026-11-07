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

// ---- cover (dark) — used for the first and the last slide ----
function addCover() {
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
addCover();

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

// ---- 14 · PC + phone ----
{
  const s = p.addSlide();
  s.background = { color: PAPER };
  s.addText("One portal — PC and phone", { x: M, y: 0.42, w: 12.3, h: 0.6, fontSize: 30, bold: true, color: NAVY, fontFace: F, margin: 0 });
  s.addText("The same site, packaged as a fullscreen Android app that is always up to date.", { x: M, y: 1.02, w: 12.3, h: 0.4, fontSize: 15, color: MUTED, fontFace: F, margin: 0 });
  // phone screenshot left (portrait frame)
  const ph = { w: 2.35, h: 5.0 };  // 390x844 → keeps ratio
  s.addShape(p.shapes.ROUNDED_RECTANGLE, { x: 1.1 - 0.08, y: 1.7 - 0.08, w: ph.w + 0.16, h: ph.h + 0.16, fill: { color: PAPER }, line: { color: NAVY, width: 2 }, rectRadius: 0.12, shadow: shadow() });
  s.addImage({ path: SHOTS + "20-phone.png", x: 1.1, y: 1.7, w: ph.w, h: ph.h });
  // bullets right
  s.addText([
    { text: "The Android app opens the portal fullscreen — no address bar, no browser chrome", options: { bullet: bu(), breakLine: true, color: INK } },
    { text: "It is always current: every site update reaches the phone instantly", options: { bullet: bu(), breakLine: true, color: INK } },
    { text: "Teacher Zone photo upload opens the phone's gallery directly", options: { bullet: bu(), breakLine: true, color: INK } },
    { text: "Lesson PDFs open in the phone's browser with the session attached", options: { bullet: bu(), breakLine: true, color: INK } },
    { text: "Role changes appear on the phone without logging out", options: { bullet: bu(), breakLine: true, color: INK } },
    { text: "Works at home over Wi-Fi and anywhere through the public tunnel — signed installs update right over the old app", options: { bullet: bu(), color: INK } },
  ], { x: 4.1, y: 1.9, w: 8.6, h: 4.8, fontSize: 15.5, fontFace: F, paraSpaceAfter: 12, margin: 0, valign: "top" });
  s.addText("School Portal", { x: M, y: H - 0.42, w: 3, h: 0.3, fontSize: 10.5, color: MUTED, fontFace: F, margin: 0 });
}

// ---- closing = a second cover ----
addCover();

p.writeFile({ fileName: "D:/school projecy/School-Portal-Presentation-v2.pptx" }).then(() => console.log("deck written"));
