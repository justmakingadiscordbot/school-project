// i18n.js — English/Arabic UI language. Toggle lives in the rail; the choice
// persists and flips the whole document to RTL for Arabic. AI features read the
// language too: the assistant and tutors answer in the chosen language.
const I18N = (() => {
  const AR = {
    dashboard: 'لوحة التحكم',
    subjects: 'المواد الدراسية',
    assistant: 'المساعد الذكي',
    wallet: 'المحفظة',
    market: 'المتجر',
    chats: 'المحادثات',
    students: 'الطلاب',
    teacherzone: 'منطقة المعلم',
    admin: 'الإدارة',
    logout: 'تسجيل الخروج',
    sections: 'الأقسام',
    login: 'تسجيل الدخول',
    createaccount: 'إنشاء حساب',
    welcomeback: 'مرحبًا بعودتك',
    email: 'البريد الإلكتروني',
    password: 'كلمة المرور',
    full_name: 'الاسم الكامل',
    noaccount: 'لا تملك حسابًا؟',
    haveaccount: 'لديك حساب بالفعل؟',
    login_go: 'دخول',
    register_go: 'إنشاء الحساب',
    latest_lessons: 'أحدث الدروس',
    subjects_title: 'المواد الدراسية',
    subjects_sub: 'مواد مدرستك — افتح إحداها لعرض دروسها.',
    lessons: 'الدروس',
    allsubjects: 'كل المواد',
    explanation: 'الشرح',
    exam: 'الاختبار',
    homework: 'الواجب',
    handin: 'تسليم الإجابات',
    reward: 'النقاط',
    openuntil: 'مفتوح حتى',
    closed: 'مغلق',
    solved: 'تم الحل',
    completed: 'مكتمل',
    points: 'نقطة',
    ledger: 'سجل الحركات',
    balance: 'الرصيد',
    askanything: 'اسأل أي شيء — أو قل: ماذا أدرس اليوم؟',
    send: 'إرسال',
    studycoach: 'مرشد الدراسة',
    allcourses: 'كل المواد',
    clear_chat: 'مسح المحادثة',
    mygrades: 'درجاتي',
    news_removed: 'أخبار المدرسة صارت ضمن محادثات الإعلانات',
    choose_subject: '١ · اختر مادتك',
    take_photos: '٢ · صوّر المادة',
    addphotos: 'أضف صورًا',
    readbuild: 'اقرأ وبنِ المسودات',
    review_drafts: 'راجع المسودات',
    publish: 'انشر الدرس',
    examinprogress: 'اختبار جارٍ — المساعد مقفل حتى تسلّم ورقتك',
    examtimer: 'وقت الاختبار ٢٠ دقيقة',
    yoursubjects: 'المواد',
  };
  const t = (key) => (current() === 'ar' ? AR[key] ?? key : key);
  const current = () => localStorage.getItem('sp_lang') || 'en';

  function apply() {
    const l = current();
    document.documentElement.lang = l;
    document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
      el.placeholder = t(el.dataset.i18nPh);
    });
  }

  function setLang(l) {
    localStorage.setItem('sp_lang', l);
    apply();
  }

  function toggle() {
    setLang(current() === 'ar' ? 'en' : 'ar');
  }

  return { t, current, setLang, toggle, apply };
})();
