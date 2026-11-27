// Seed the presentation demo: Egyptian Secondary 1, Term 1 — English.
//
// Source: the official Ministry of Education English Secondary 1 Term 1
// textbook (2026). Units 1-3, first lesson of each unit. Every question marked
// `from_book: true` is taken from (or is a close paraphrase of) the book's
// reading/vocabulary/grammar exercises; the rest are original questions written
// around the same lesson. All questions carry an Arabic rendering so the lesson
// page can flip language.
//
// Run: node present/seed-secondary1.js
// Idempotent: demo courses are deleted and rebuilt on every run.
const db = require('../src/db');

const SCHOOL_NAME_HINT = 'AL Anwar';

function shuffleSeeded(list, seed) {
  const a = [...list];
  let s = seed || 1;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// one question in the seeder's shape
function Q(type, prompt, answer, extra = {}) {
  return {
    type,
    prompt,
    answer,
    options: extra.options || null,
    optionsAr: extra.optionsAr || null,
    promptAr: extra.promptAr || null,
    fromBook: !!extra.fromBook,
    bookRef: extra.bookRef || null,
    points: extra.points || 1,
  };
}

const U1 = 'Unit 1 · Lesson 1 · pages 11-17';
const U2 = 'Unit 2 · Lesson 1 · pages 25-32';
const U3 = 'Unit 3 · Lesson 1 · pages 37-43';

const lessons = [
  {
    code: 'DEMO-EN1-U1',
    title: "Unit 1: Egypt's Heritage",
    titleAr: 'الوحدة الأولى: تراث مصر',
    summary:
      "This lesson is built on the Unit 1 reading \"Taking Pride in Our Beloved Egypt\". " +
      "It follows Egypt's long history: the ancient civilisation that gave the world writing, " +
      "mathematics and medicine; the Library of Alexandria; and Egypt's role as a crossroads " +
      "for trade. It then turns to modern Egypt — new cities, roads and the Grand Egyptian " +
      "Museum — and asks every citizen to protect the country's heritage. The language focus " +
      "is the past simple and the past continuous, including when a shorter past-simple action " +
      "happens while a longer past-continuous action is in progress.",
    summaryAr:
      'يعتمد هذا الدرس على قراءة الوحدة الأولى «الاعتزاز بمصر الحبيبة». يتناول تاريخ مصر الطويل: ' +
      'الحضارة القديمة التي منحت العالم الكتابة والرياضيات والطب، ومكتبة الإسكندرية، ودور مصر ' +
      'ملتقىً للتجارة. ثم ينتقل إلى مصر الحديثة — المدن الجديدة والطرق والمتحف المصري الكبير — ' +
      'ويدعو كل مواطن إلى حماية تراث بلده. أما محور اللغة فهو الماضي البسيط والماضي المستمر، ' +
      'ومنهما معًا عندما يحدث فعل قصير أثناء فعل طويل مستمر.',
    keyTopics: ['Ancient Egyptian civilisation', 'Heritage and identity', 'Past simple', 'Past continuous'],
    homework: [
      Q('complete', 'The hieroglyphs carved into temple walls were a way to record ___.', 'history', {
        fromBook: true, bookRef: U1,
        promptAr: 'كانت الهيروغليفية المنقوشة على جدران المعابد وسيلة لتسجيل ___.',
      }),
      Q('multiple_choice', 'What did the ancient Egyptians give the world knowledge in?',
        'writing, mathematics, and medicine', {
          options: ['writing, mathematics, and medicine', 'trade routes only', 'modern architecture', 'space travel'],
          optionsAr: ['الكتابة والرياضيات والطب', 'طرق التجارة فقط', 'العمارة الحديثة', 'السفر إلى الفضاء'],
          fromBook: true, bookRef: U1,
          promptAr: 'في أي مجال منح المصريون القدماء العالم معرفتهم؟',
        }),
      Q('true_false', 'The Library of Alexandria gathered knowledge from all over the world.', 'true', {
        fromBook: true, bookRef: U1,
        promptAr: 'جمعت مكتبة الإسكندرية المعرفة من جميع أنحاء العالم.',
      }),
      Q('complete', 'Egypt was a crossroads for ___.', 'trade', {
        fromBook: true, bookRef: U1,
        promptAr: 'كانت مصر ملتقىً لـ ___.',
      }),
      Q('multiple_choice', 'Which goods did merchants carry along the Nile and across the deserts?',
        'gold, spices, papyrus, and grain', {
          options: ['gold, spices, papyrus, and grain', 'oil, coal, and steel', 'silk, tea, and coffee', 'cars, phones, and computers'],
          optionsAr: ['الذهب والتوابل والبردي والحبوب', 'الزيت والفحم والصلب', 'الحرير والشاي والقهوة', 'السيارات والهواتف والحواسيب'],
          fromBook: true, bookRef: U1,
          promptAr: 'أي البضائع كان التجار ينقلونها على طول النيل وعبر الصحاري؟',
        }),
      Q('true_false', 'From the Pyramids of Giza to the Grand Egyptian Museum, Egypt honours its history while shaping its future.', 'true', {
        fromBook: true, bookRef: U1,
        promptAr: 'من أهرامات الجيزة إلى المتحف المصري الكبير، تحترم مصر تاريخها وهي تصنع مستقبلها.',
      }),
      Q('complete', 'Every citizen has a role to play in protecting our ___.', 'heritage', {
        fromBook: true, bookRef: U1,
        promptAr: 'لكل مواطن دور في حماية ___ .',
      }),
      Q('complete', 'The Egyptians ___ the world what civilization was. (teach, past simple)', 'taught', {
        fromBook: true, bookRef: U1,
        promptAr: 'علّم المصريون العالم ما معنى الحضارة. (استخدم الماضي البسيط)',
      }),
      Q('complete', "At 2 o'clock, Sama ___ home. (return, past continuous)", 'was returning', {
        fromBook: true, bookRef: U1,
        promptAr: 'في الساعة الثانية، كانت سارة ___ إلى المنزل. (استخدم الماضي المستمر)',
      }),
      Q('complete', 'Mr. Ramy was calling his wife when he ___ his mobile. (drop, past simple)', 'dropped', {
        fromBook: true, bookRef: U1,
        promptAr: 'كان السيد رامي يتصل بزوجته عندما ___ هاتفه. (استخدم الماضي البسيط)',
      }),
      Q('multiple_choice', "Which word best describes Egypt's role in connecting civilizations?", 'a bridge', {
        options: ['a bridge', 'a wall', 'an island', 'a desert'],
        optionsAr: ['جسر', 'سور', 'جزيرة', 'صحراء'],
        promptAr: 'أي كلمة تصف دور مصر في ربط الحضارات وصفًا أفضل؟',
      }),
      Q('short', "What does the word 'heritage' mean in the passage?",
        'the history, traditions, and culture passed down from earlier generations', {
          fromBook: true, bookRef: U1,
          promptAr: 'ماذا تعني كلمة «التراث» في النص؟',
        }),
      Q('multiple_choice', 'Why does the writer say Egyptians take pride in their country?',
        'because of its beauty and the sacrifices of their ancestors', {
          options: [
            'because of its beauty and the sacrifices of their ancestors',
            'because it has the largest population',
            'because of its modern shopping malls',
            'because it has no challenges',
          ],
          optionsAr: [
            'بسبب جمالها وتضحيات أسلافهم',
            'لأنها أكبر عدد سكان',
            'بسبب مراكز التسوق الحديثة',
            'لأنها بلا تحديات',
          ],
          promptAr: 'لماذا يقول الكاتب إن المصريين يعتزون ببلدهم؟',
        }),
      Q('multiple_choice', 'What is the main idea of the passage?',
        'Egypt honours its ancient heritage while building its modern future', {
          options: [
            'Egypt honours its ancient heritage while building its modern future',
            'Egypt has stopped building new cities',
            'Ancient Egypt had no writing system',
            'Trade is no longer important to Egypt',
          ],
          optionsAr: [
            'تحترم مصر تراثها القديم وهي تبني مستقبلها الحديث',
            'توقفت مصر عن بناء مدن جديدة',
            'لم يكن لمصر القديمة نظام كتابة',
            'لم تعد التجارة مهمة لمصر',
          ],
          promptAr: 'ما الفكرة الرئيسة للنص؟',
        }),
      Q('multiple_choice', 'Choose the correct sentence in the past continuous.', 'They were playing football yesterday.', {
        options: [
          'They were playing football yesterday.',
          'They was playing football yesterday.',
          'They were play football yesterday.',
          'They did playing football yesterday.',
        ],
        optionsAr: [
          'كانوا يلعبون كرة القدم أمس.',
          'كانوا يلعب كرة القدم أمس. (خطأ)',
          'كانوا يلعب كرة القدم أمس. (خطأ)',
          'كانوا يلعب كرة القدم أمس. (خطأ)',
        ],
        fromBook: true, bookRef: U1,
        promptAr: 'اختر الجملة الصحيحة في الماضي المستمر.',
      }),
    ],
    exam: [
      Q('multiple_choice', 'Egypt is a place where the past and the present meet in ___.', 'harmony', {
        options: ['harmony', 'conflict', 'silence', 'darkness'],
        optionsAr: ['انسجام', 'صراع', 'صمت', 'ظلام'],
        fromBook: true, bookRef: U1,
        promptAr: 'مصر مكان يلتقي فيه الماضي والحاضر في ___.',
      }),
      Q('true_false', 'The hieroglyphs were only beautiful art and had no other purpose.', 'false', {
        fromBook: true, bookRef: U1,
        promptAr: 'كانت الهيروغليفية فنًّا جميلًا فقط وليس لها أي غرض آخر.',
      }),
      Q('complete', 'The Library of Alexandria made Egypt a center of ___.', 'learning', {
        fromBook: true, bookRef: U1,
        promptAr: 'جعلت مكتبة الإسكندرية من مصر مركزًا لـ ___.',
      }),
      Q('multiple_choice', 'Which of these was NOT mentioned as a trade good in the passage?', 'silk', {
        options: ['silk', 'gold', 'spices', 'papyrus'],
        optionsAr: ['الحرير', 'الذهب', 'التوابل', 'البردي'],
        fromBook: true, bookRef: U1,
        promptAr: 'أي مما يلي لم يُذكر كسلعة تجارية في النص؟',
      }),
      Q('short', 'Name two ways ancient Egyptians contributed to world knowledge.',
        'writing, mathematics, and medicine|writing and medicine|mathematics and medicine|writing and mathematics', {
          fromBook: true, bookRef: U1,
          promptAr: 'اذكر طريقتين ساهم بهما المصريون القدماء في المعرفة العالمية.',
        }),
      Q('multiple_choice', "What does 'crossroads for trade' mean in the passage?", 'a place where trade routes meet', {
        options: ['a place where trade routes meet', 'a road that is closed', 'a desert with no people', 'a museum for old ships'],
        optionsAr: ['مكان تلتقي فيه طرق التجارة', 'طريق مغلق', 'صحراء بلا سكان', 'متحف للسفن القديمة'],
        promptAr: 'ماذا تعني عبارة «ملتقى التجارة» في النص؟',
      }),
      Q('complete', 'While Rodayna ___ home, she met her friends. (go, past continuous)', 'was going', {
        fromBook: true, bookRef: U1,
        promptAr: 'بينما كانت رودينا ___ إلى المنزل، قابلت أصدقاءها. (استخدم الماضي المستمر)',
      }),
      Q('multiple_choice', 'Which sentence uses the past simple correctly?', 'The Egyptians taught the world.', {
        options: [
          'The Egyptians taught the world.',
          'The Egyptians were teach the world.',
          'The Egyptians teaching the world.',
          'The Egyptians did taught the world.',
        ],
        optionsAr: [
          'علّم المصريون العالم.',
          'كان المصريون يعلّم العالم. (خطأ)',
          'المصريون يعلّمون العالم. (خطأ)',
          'المصريون علّموا العالم. (خطأ)',
        ],
        fromBook: true, bookRef: U1,
        promptAr: 'أي جملة تستخدم الماضي البسيط استخدامًا صحيحًا؟',
      }),
      Q('short', "Why is the Grand Egyptian Museum important for Egypt's heritage?",
        'It displays and preserves ancient Egyptian history and attracts visitors from around the world.', {
          promptAr: 'لماذا يُعد المتحف المصري الكبير مهمًّا لتراث مصر؟',
        }),
      Q('true_false', 'Egypt was a bridge where people met and exchanged ideas.', 'true', {
        fromBook: true, bookRef: U1,
        promptAr: 'كانت مصر جسرًا يلتقي فيه الناس ويتبادلون الأفكار.',
      }),
    ],
  },

  {
    code: 'DEMO-EN1-U2',
    title: 'Unit 2: Hands Help, Hearts Care',
    titleAr: 'الوحدة الثانية: أيدٍ تساعد وقلوبٌ ترعى',
    summary:
      'This lesson is built on the Unit 2 story "The Warm Bread". Sama is having a hard week: ' +
      'her grades are slipping and she feels isolated. Her neighbour Mrs. Aya knocks on the door ' +
      'with freshly baked bread, and the small act of kindness changes Sama\'s mood. Sama then ' +
      'passes the kindness on by helping her cousin with homework. The language focus is modal ' +
      'verbs: should/shouldn\'t for advice, must/mustn\'t for rules and prohibition, and have to ' +
      'for obligation with no choice.',
    summaryAr:
      'يعتمد هذا الدرس على قصة الوحدة الثانية «الخبز الدافئ». تمرّ سارة بأسبوع صعب: درجاتها ' +
      'تتراجع وتشعر بالعزلة. تطرق جارتها السيدة آية الباب بخبز طازج دافئ، فيغيّر هذا الفعل ' +
      'اللطيف الصغير مزاج سارة. ثم تنقل سارة اللطف إلى ابنة عمها بمساعدتها في الواجب. ' +
      'أما محور اللغة فهو الأفعال الناقصة: should / shouldn\'t للنصيحة، وmust / mustn\'t ' +
      'للقواعد والمنع، وhave to للالتزام الذي لا خيار فيه.',
    keyTopics: ['Kindness and community', 'Reading comprehension', 'Modal verbs', 'Advice and obligation'],
    homework: [
      Q('multiple_choice', 'Why was Sama having a difficult week?',
        'her grades were slipping and she felt overwhelmed', {
          options: [
            'her grades were slipping and she felt overwhelmed',
            'she moved to a new city',
            'she lost her pet',
            'she was preparing for a party',
          ],
          optionsAr: [
            'كانت درجاتها تتراجع وشعرت بالإرهاق',
            'انتقلت إلى مدينة جديدة',
            'فقدت حيوانها الأليف',
            'كانت تستعد لحفلة',
          ],
          fromBook: true, bookRef: U2,
          promptAr: 'لماذا كان أسبوع سارة صعبًا؟',
        }),
      Q('short', 'How did Mrs. Aya try to help Sama?',
        'She brought her freshly baked warm bread and stayed for tea and a chat.', {
          fromBook: true, bookRef: U2,
          promptAr: 'كيف حاولت السيدة آية مساعدة سارة؟',
        }),
      Q('complete', 'Sama felt ___ from her friends because she had not spoken to many people lately.', 'isolated', {
        fromBook: true, bookRef: U2,
        promptAr: 'شعرت سارة بـ ___ من أصدقائها لأنها لم تتحدث إلى كثيرين مؤخرًا.',
      }),
      Q('complete', 'The smell of the bread was ___.', 'irresistible', {
        fromBook: true, bookRef: U2,
        promptAr: 'كانت رائحة الخبز ___.',
      }),
      Q('multiple_choice', "What did Sama do after Mrs. Aya's visit?",
        'She helped her cousin with homework.', {
          options: [
            'She helped her cousin with homework.',
            'She went shopping.',
            'She baked a cake.',
            'She studied all night.',
          ],
          optionsAr: [
            'ساعدت ابنة عمها في الواجب.',
            'ذهبت للتسوق.',
            'خبزت كعكة.',
            'درست طوال الليل.',
          ],
          fromBook: true, bookRef: U2,
          promptAr: 'ماذا فعلت سارة بعد زيارة السيدة آية؟',
        }),
      Q('true_false', 'Mrs. Aya brought Sama a basket of fruit.', 'false', {
        fromBook: true, bookRef: U2,
        promptAr: 'أحضرت السيدة آية لسارة سلة فاكهة.',
      }),
      Q('multiple_choice', 'The main message of the story is that ___.',
        'small acts of kindness can improve moods and relationships', {
          options: [
            'small acts of kindness can improve moods and relationships',
            'kindness is expensive',
            'neighbours should visit daily',
            'food is the only way to help',
          ],
          optionsAr: [
            'أفعال اللطف الصغيرة تحسّن المزاج والعلاقات',
            'اللطف مكلف',
            'على الجيران الزيارة يوميًا',
            'الطعام هو الطريقة الوحيدة للمساعدة',
          ],
          fromBook: true, bookRef: U2,
          promptAr: 'الرسالة الرئيسة للقصة هي أن ___.',
        }),
      Q('complete', 'Her worries began to ___ as she talked with Mrs. Aya.', 'fade', {
        fromBook: true, bookRef: U2,
        promptAr: 'بدأت همومها ___ وهي تتحدث مع السيدة آية.',
      }),
      Q('complete', 'Helping her cousin filled Sama with a sense of ___ about the future.', 'optimism', {
        fromBook: true, bookRef: U2,
        promptAr: 'ملأت مساعدة ابنة عمها سارة بإحساس من ___ تجاه المستقبل.',
      }),
      Q('multiple_choice', "You ___ wear a helmet when riding a motorbike. It's the law.", 'must', {
        options: ['must', 'should', "shouldn't", "mustn't"],
        optionsAr: ['يجب', 'ينبغي', 'لا ينبغي', 'يُمنع'],
        fromBook: true, bookRef: U2,
        promptAr: '___ أن ترتدي خوذة عند ركوب الدراجة النارية. إنه القانون.',
      }),
      Q('multiple_choice', "You ___ eat so much sugar. It's not healthy.", "shouldn't", {
        options: ["shouldn't", 'must', 'have to', 'should'],
        optionsAr: ['لا ينبغي', 'يجب', 'مضطر إلى', 'ينبغي'],
        fromBook: true, bookRef: U2,
        promptAr: '___ أن تأكل كل هذه السكريات. إنها غير صحية.',
      }),
      Q('complete', 'Citizens ___ respect the national laws. (must / have to)', 'must|have to', {
        fromBook: true, bookRef: U2,
        promptAr: 'على المواطنين ___ احترام القوانين الوطنية. (must / have to)',
      }),
      Q('multiple_choice', "Which word means 'very difficult to resist'?", 'irresistible', {
        options: ['irresistible', 'isolated', 'overwhelmed', 'fade'],
        optionsAr: ['لا يُقاوم', 'معزول', 'مُرهَق', 'يتلاشى'],
        fromBook: true, bookRef: U2,
        promptAr: 'أي كلمة تعني «يصعب مقاومته جدًّا»؟',
      }),
      Q('short', 'What does Sama learn about kindness?',
        'Kindness makes others feel better and can change your own heart too.', {
          promptAr: 'ماذا تتعلم سارة عن اللطف؟',
        }),
      Q('multiple_choice', 'Choose the correct sentence.', 'She should call her mother more often.', {
        options: [
          'She should call her mother more often.',
          'She should calling her mother more often.',
          'She should to call her mother more often.',
          'She should calls her mother more often.',
        ],
        optionsAr: [
          'ينبغي أن تتصل بأمها أكثر.',
          'ينبغي أن تتصل بأمها أكثر. (خطأ)',
          'ينبغي أن تتصل بأمها أكثر. (خطأ)',
          'ينبغي أن تتصل بأمها أكثر. (خطأ)',
        ],
        fromBook: true, bookRef: U2,
        promptAr: 'اختر الجملة الصحيحة.',
      }),
    ],
    exam: [
      Q('short', 'Why did Sama feel isolated?',
        'She had not spoken to many people lately and felt cut off from her friends.', {
          fromBook: true, bookRef: U2,
          promptAr: 'لماذا شعرت سارة بالعزلة؟',
        }),
      Q('multiple_choice', 'What did Mrs. Aya bring?', 'freshly baked bread', {
        options: ['freshly baked bread', 'a basket of fruit', 'flowers', 'a book'],
        optionsAr: ['خبزًا طازجًا', 'سلة فاكهة', 'زهورًا', 'كتابًا'],
        fromBook: true, bookRef: U2,
        promptAr: 'ماذا أحضرت السيدة آية؟',
      }),
      Q('complete', 'Sama smiled for the first time in days when she smelled the ___ bread.', 'warm|fresh', {
        fromBook: true, bookRef: U2,
        promptAr: 'ابتسمت سارة لأول مرة منذ أيام عندما شمّت الخبز ___.',
      }),
      Q('true_false', 'Mrs. Aya told Sama that the smallest kindness can make a big difference.', 'true', {
        fromBook: true, bookRef: U2,
        promptAr: 'قالت السيدة آية لسارة إن أصغر لطف يمكن أن يصنع فرقًا كبيرًا.',
      }),
      Q('multiple_choice', 'We can guess that in the future Sama will ___.',
        'continue spreading kindness', {
          options: [
            'continue spreading kindness',
            'ignore her neighbour',
            'stop helping her family',
            'move away',
          ],
          optionsAr: [
            'تواصل نشر اللطف',
            'تتجاهل جارتها',
            'تتوقف عن مساعدة أسرتها',
            'تنتقل بعيدًا',
          ],
          fromBook: true, bookRef: U2,
          promptAr: 'يمكننا التوقع أن سارة في المستقبل سوف ___.',
        }),
      Q('multiple_choice', 'What does the bread symbolize in the story?',
        'a small act of kindness that warms and connects people', {
          options: [
            'a small act of kindness that warms and connects people',
            'an expensive gift',
            'a school project',
            'a business deal',
          ],
          optionsAr: [
            'فعل لطف صغير يدفئ الناس ويصل بينهم',
            'هدية باهظة الثمن',
            'مشروع مدرسي',
            'صفقة تجارية',
          ],
          promptAr: 'ماذا يرمز الخبز في القصة؟',
        }),
      Q('multiple_choice', 'Drivers ___ use their phones while driving.', "mustn't", {
        options: ["mustn't", 'should', 'have to', 'must'],
        optionsAr: ['يُمنع', 'ينبغي', 'مضطر إلى', 'يجب'],
        fromBook: true, bookRef: U2,
        promptAr: '___ على السائقين استخدام هواتفهم أثناء القيادة.',
      }),
      Q('complete', "You ___ take an umbrella. It's going to rain. (should)", 'should', {
        fromBook: true, bookRef: U2,
        promptAr: '___ أن تأخذ مظلة. ستمطر. (should)',
      }),
      Q('multiple_choice', 'I ___ finish this report by 5 pm.', 'have to', {
        options: ['have to', "mustn't", "shouldn't", 'has to'],
        optionsAr: ['مضطر إلى', 'يُمنع', 'لا ينبغي', 'مضطر إلى (خطأ في الصيغة)'],
        fromBook: true, bookRef: U2,
        promptAr: '___ إنهاء هذا التقرير بحلول الخامسة مساءً.',
      }),
      Q('multiple_choice', 'Which of these is a small act of kindness?',
        'helping a classmate with homework', {
          options: [
            'helping a classmate with homework',
            'ignoring a friend',
            'copying homework',
            'laughing at a mistake',
          ],
          optionsAr: [
            'مساعدة زميل في الواجب',
            'تجاهل صديق',
            'نسخ الواجب',
            'الضحك على خطأ',
          ],
          promptAr: 'أي مما يلي يُعد فعل لطف صغيرًا؟',
        }),
    ],
  },

  {
    code: 'DEMO-EN1-U3',
    title: 'Unit 3: Truth Vs. Lies',
    titleAr: 'الوحدة الثالثة: الحقيقة مقابل الأكاذيب',
    summary:
      'This lesson is built on the Unit 3 reading "When Appearances Lie". It explores trust, ' +
      'dishonesty and the warning signs of deception in real life and online: pressure to act ' +
      'quickly, stories that change, and promises that seem too good to be true. The advice is ' +
      'simple: pause, ask careful questions, and confirm facts from reliable sources — "Trust, but ' +
      'verify". The language focus is the zero, first and second conditionals.',
    summaryAr:
      'يعتمد هذا الدرس على قراءة الوحدة الثالثة «عندما تخدع المظاهر». يتناول الثقة والغش ' +
      'وعلامات الخداع في الحياة والإنترنت: الضغط لاتخاذ قرار سريع، وتغيّر القصة عند السؤال عن ' +
      'التفاصيل، والوعود التي تبدو أجمل من أن تكون حقيقية. والنصيحة بسيطة: توقّف، واسأل ' +
      'أسئلة دقيقة، وتأكد من الحقائق من مصادر موثوقة — «ثق ولكن تحقق». ومحور اللغة هو ' +
      'الجمل الشرطية: الصفرية والأولى والثانية.',
    keyTopics: ['Trust and honesty', 'Fake news and scams', 'Warning signs', 'Conditionals'],
    homework: [
      Q('short', "What does the idiom 'wolves in sheep's clothing' mean in the passage?",
        "people who seem friendly but hide bad intentions", {
          fromBook: true, bookRef: U3,
          promptAr: 'ماذا يعني تعبير «ذئاب في ثياب حملان» في النص؟',
        }),
      Q('multiple_choice', 'Which of the following is an example of dishonesty in real life?',
        'pretending to be a friend to borrow money without returning it', {
          options: [
            'pretending to be a friend to borrow money without returning it',
            'asking a friend politely for help with homework',
            'giving someone a truthful answer',
            'offering help without expecting anything in return',
          ],
          optionsAr: [
            'التظاهر بالصداقة لاقتراض المال دون رده',
            'طلب المساعدة من صديق بأدب في الواجب',
            'إعطاء إجابة صادقة',
            'تقديم المساعدة دون انتظار مقابل',
          ],
          fromBook: true, bookRef: U3,
          promptAr: 'أي مما يلي مثال على الغش في الحياة الواقعية؟',
        }),
      Q('multiple_choice', 'What is one danger of fake online platforms mentioned in the text?',
        'They can exploit personal data.', {
          options: [
            'They can exploit personal data.',
            'They always offer genuine prizes.',
            'They provide free services without risk.',
            'They never use pressure to act.',
          ],
          optionsAr: [
            'يمكنها استغلال البيانات الشخصية.',
            'تقدم دائمًا جوائز حقيقية.',
            'تقدم خدمات مجانية بلا مخاطر.',
            'لا تستخدم الضغط أبدًا.',
          ],
          fromBook: true, bookRef: U3,
          promptAr: 'ما أحد مخاطر المنصات المزيفة على الإنترنت كما ورد في النص؟',
        }),
      Q('multiple_choice', "In the passage, 'caught in a trap' means ___.", 'being tricked into a bad situation', {
        options: [
          'being tricked into a bad situation',
          'being physically stuck',
          'catching an animal',
          'finding something by accident',
        ],
        optionsAr: [
          'الوقوع في خدعة تؤدي إلى موقف سيئ',
          'الانحشار جسديًا',
          'الإمساك بحيوان',
          'إيجاد شيء بالمصادفة',
        ],
        fromBook: true, bookRef: U3,
        promptAr: 'في النص، تعني عبارة «الوقوع في فخ» ___.',
      }),
      Q('true_false', 'The passage says dishonesty only happens face to face.', 'false', {
        fromBook: true, bookRef: U3,
        promptAr: 'يقول النص إن الغش يحدث وجهًا لوجه فقط.',
      }),
      Q('complete', 'Friendly ___ at school can help build strong friendships.', 'interactions', {
        fromBook: true, bookRef: U3,
        promptAr: 'التفاعلات الودية في المدرسة تساعد على بناء صداقات قوية.',
      }),
      Q('complete', 'The scammer tried to ___ the elderly woman by pretending to be from the bank.', 'deceive', {
        fromBook: true, bookRef: U3,
        promptAr: 'حاول المحتال ___ المرأة المسنة بالتظاهر بأنه من البنك.',
      }),
      Q('complete', 'He felt deeply ___ when his best friend shared his secret.', 'betrayed', {
        fromBook: true, bookRef: U3,
        promptAr: 'شعر بالخيانة العميقة عندما أفشى صديقه سره.',
      }),
      Q('complete', 'He has a very good ___ because he always keeps his promises.', 'reputation', {
        fromBook: true, bookRef: U3,
        promptAr: 'لديه ___ طيبة جدًّا لأنه يفي بوعوده دائمًا.',
      }),
      Q('complete', 'Some people will try to ___ others to make quick money.', 'exploit', {
        fromBook: true, bookRef: U3,
        promptAr: 'يحاول بعض الناس ___ الآخرين لجمع المال السريع.',
      }),
      Q('multiple_choice', 'If you mix red and blue, you ___ purple.', 'get', {
        options: ['get', 'will get', 'would get', 'got'],
        optionsAr: ['تحصل على', 'ستحصل على', 'كنت ستحصل على', 'حصلت على'],
        fromBook: true, bookRef: U3,
        promptAr: 'إذا خلطت الأحمر والأزرق، ___ اللون البنفسجي.',
      }),
      Q('multiple_choice', 'If it rains tomorrow, we ___ at home.', 'will stay', {
        options: ['will stay', 'stay', 'would stay', 'stayed'],
        optionsAr: ['سنبقى', 'نبقى', 'كنا سنبقى', 'بقينا'],
        fromBook: true, bookRef: U3,
        promptAr: 'إذا أمطرت غدًا، ___ في المنزل.',
      }),
      Q('complete', 'If I had enough money, I ___ buy a new car. (would)', 'would', {
        fromBook: true, bookRef: U3,
        promptAr: 'لو كان لديّ مال كافٍ، ___ أشتري سيارة جديدة. (would)',
      }),
      Q('multiple_choice', 'Which of these is a warning sign of dishonesty?',
        'the story changes when you ask for details', {
          options: [
            'the story changes when you ask for details',
            'the person gives clear answers',
            'the offer is ordinary',
            'the person lets you think',
          ],
          optionsAr: [
            'تتغير القصة عندما تسأل عن التفاصيل',
            'يعطي الشخص إجابات واضحة',
            'العرض عادي',
            'يتركك الشخص تفكر',
          ],
          fromBook: true, bookRef: U3,
          promptAr: 'أي مما يلي يُعد علامة تحذير على عدم الأمانة؟',
        }),
      Q('short', 'What should you do before acting on an offer that seems too good to be true?',
        'Pause, ask careful questions, and confirm the facts from reliable sources.', {
          fromBook: true, bookRef: U3,
          promptAr: 'ماذا يجب أن تفعل قبل الاستجابة لعرض يبدو أجمل من أن يكون حقيقيًا؟',
        }),
    ],
    exam: [
      Q('short', 'What are two warning signs that someone might be dishonest?',
        'They pressure you to act quickly and their story changes when you ask for details|promises seem too good to be true', {
          fromBook: true, bookRef: U3,
          promptAr: 'اذكر علامتين تحذيريتين قد تدلان على أن شخصًا ما غير أمين.',
        }),
      Q('multiple_choice', "What does 'Trust, but verify' advise us to do?",
        'believe people but check the facts', {
          options: [
            'believe people but check the facts',
            'never trust anyone',
            'trust everyone immediately',
            'avoid all relationships',
          ],
          optionsAr: [
            'ثق بالناس ولكن تحقق من الحقائق',
            'لا تثق بأحد أبدًا',
            'ثق بالجميع فورًا',
            'تجنب كل العلاقات',
          ],
          fromBook: true, bookRef: U3,
          promptAr: 'بماذا تنصحنا عبارة «ثق ولكن تحقق»؟',
        }),
      Q('true_false', 'Dishonesty can leave people feeling betrayed and embarrassed.', 'true', {
        fromBook: true, bookRef: U3,
        promptAr: 'يمكن أن يترك الغش الناس يشعرون بالخيانة والإحراج.',
      }),
      Q('complete', 'Fake platforms make grand promises only to ___ our personal data or disappear with our money.', 'exploit', {
        fromBook: true, bookRef: U3,
        promptAr: 'تقدم المنصات المزيفة وعودًا كبيرة فقط لـ ___ بياناتنا الشخصية أو تختفي بأموالنا.',
      }),
      Q('multiple_choice', 'According to the passage, honesty and kindness always shine brighter than ___.',
        'lies and deception', {
          options: ['lies and deception', 'money and fame', 'school and work', 'rain and wind'],
          optionsAr: ['الأكاذيب والخداع', 'المال والشهرة', 'المدرسة والعمل', 'المطر والريح'],
          fromBook: true, bookRef: U3,
          promptAr: 'وفقًا للنص، يلمع الصدق واللطف دائمًا أكثر من ___.',
        }),
      Q('multiple_choice', 'Why do people who exploit others create strong emotions?',
        'to stop the victim from thinking clearly', {
          options: [
            'to stop the victim from thinking clearly',
            'to make the victim happy',
            'to help the victim remember',
            'to test the victim\'s patience',
          ],
          optionsAr: [
            'لمنع الضحية من التفكير بوضوح',
            'لإسعاد الضحية',
            'لمساعدة الضحية على التذكر',
            'لاختبار صبر الضحية',
          ],
          fromBook: true, bookRef: U3,
          promptAr: 'لماذا يثير المستغلون مشاعر قوية لدى ضحاياهم؟',
        }),
      Q('multiple_choice', "If plants don't get sunlight, they ___.", 'die', {
        options: ['die', 'will die', 'would die', 'died'],
        optionsAr: ['تموت', 'ستموت', 'كانت ستموت', 'ماتت'],
        fromBook: true, bookRef: U3,
        promptAr: 'إذا لم تحصل النباتات على ضوء الشمس، فإنها ___.',
      }),
      Q('multiple_choice', 'If I study hard, I ___ the test.', 'will pass', {
        options: ['will pass', 'pass', 'would pass', 'passed'],
        optionsAr: ['سأنجح في', 'أنجح في', 'كنت سأنجح في', 'نجحت في'],
        fromBook: true, bookRef: U3,
        promptAr: 'إذا درست بجد، ___ الاختبار.',
      }),
      Q('complete', 'If you clicked this icon, the program ___ start. (would)', 'would', {
        fromBook: true, bookRef: U3,
        promptAr: 'لو ضغطت على هذا الرمز، ___ يبدأ البرنامج. (would)',
      }),
      Q('short', 'Give one real-life example of deception from the passage.',
        'someone pretends to be a friend to borrow money and never returns it|someone spreads false stories to damage a reputation', {
          fromBook: true, bookRef: U3,
          promptAr: 'اذكر مثالًا واقعيًا واحدًا على الخداع من النص.',
        }),
    ],
  },
];

function main() {
  const school = db.prepare('SELECT * FROM schools ORDER BY id LIMIT 1').get();
  if (!school) throw new Error('No school found — start the server once so the seed creates the school.');

  const admin = db.prepare("SELECT * FROM users WHERE role = 'admin' AND school_id = ? ORDER BY id LIMIT 1").get(school.id);
  const teacher = db.prepare("SELECT * FROM users WHERE login_id = 'teacher1'").get()
    || db.prepare("SELECT * FROM users WHERE role = 'teacher' AND school_id = ? ORDER BY id LIMIT 1").get(school.id);
  const student = db.prepare("SELECT * FROM users WHERE login_id = 'student1'").get()
    || db.prepare("SELECT * FROM users WHERE role = 'student' AND school_id = ? ORDER BY id LIMIT 1").get(school.id);
  if (!admin) throw new Error('No admin account found.');
  if (!teacher) throw new Error('No teacher account found (teacher1).');
  if (!student) throw new Error('No student account found (student1).');

  // ---- group + class + student placement ----
  let group = db.prepare('SELECT * FROM groups WHERE school_id = ? AND name = ?').get(school.id, 'Secondary 1');
  if (!group) {
    const info = db.prepare('INSERT INTO groups (school_id, name) VALUES (?, ?)').run(school.id, 'Secondary 1');
    group = { id: info.lastInsertRowid, name: 'Secondary 1' };
  }
  let klass = db.prepare('SELECT * FROM classes WHERE group_id = ? AND name = ?').get(group.id, '1A');
  if (!klass) {
    const info = db.prepare('INSERT INTO classes (group_id, name) VALUES (?, ?)').run(group.id, '1A');
    klass = { id: info.lastInsertRowid, name: '1A' };
  }
  db.prepare('UPDATE users SET group_id = ?, class_id = ? WHERE id = ?').run(group.id, klass.id, student.id);

  // ---- subject ----
  let subject = db.prepare('SELECT * FROM subjects WHERE school_id = ? AND group_id = ? AND name = ?')
    .get(school.id, group.id, 'English');
  if (!subject) {
    const info = db.prepare('INSERT INTO subjects (school_id, group_id, name, teacher_id) VALUES (?, ?, ?, ?)')
      .run(school.id, group.id, 'English', teacher.id);
    subject = { id: info.lastInsertRowid, name: 'English' };
  } else if (subject.teacher_id !== teacher.id) {
    db.prepare('UPDATE subjects SET teacher_id = ? WHERE id = ?').run(teacher.id, subject.id);
  }

  // ---- wipe previous demo courses (attempts/grades included) ----
  const old = db.prepare("SELECT id FROM courses WHERE code LIKE 'DEMO-EN1-%'").all();
  for (const c of old) {
    const quizIds = db.prepare('SELECT id FROM quizzes WHERE course_id = ?').all(c.id).map((r) => r.id);
    for (const qid of quizIds) {
      db.prepare('DELETE FROM quiz_attempts WHERE quiz_id = ?').run(qid);
      db.prepare('DELETE FROM quiz_questions WHERE quiz_id = ?').run(qid);
    }
    db.prepare('DELETE FROM grades WHERE course_id = ?').run(c.id);
    db.prepare('DELETE FROM quizzes WHERE course_id = ?').run(c.id);
    db.prepare('DELETE FROM ai_materials WHERE course_id = ?').run(c.id);
    db.prepare('DELETE FROM courses WHERE id = ?').run(c.id);
  }

  const dueDate = (days) => new Date(Date.now() + days * 864e5).toISOString();

  const insertQuestion = db.prepare(
    `INSERT INTO quiz_questions
      (quiz_id, prompt, answer, options, type, points, diagram, from_book, book_ref, prompt_ar, options_ar)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
  );

  function makeQuiz(courseId, title, kind, due, questions) {
    const info = db.prepare(
      'INSERT INTO quizzes (course_id, teacher_id, title, kind, due_at, reward_points) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(courseId, teacher.id, title, kind, due, 2);
    const quizId = info.lastInsertRowid;
    for (const q of questions) {
      insertQuestion.run(
        quizId,
        q.prompt,
        q.answer,
        q.options ? JSON.stringify(q.options) : '',
        q.type,
        q.points,
        q.fromBook ? 1 : 0,
        q.bookRef,
        q.promptAr,
        q.optionsAr ? JSON.stringify(q.optionsAr) : ''
      );
    }
    return quizId;
  }

  // shuffle an MC question's options, keeping Arabic labels index-aligned
  function variantOf(q, seed) {
    if (q.type !== 'multiple_choice' || !q.options || q.options.length < 2) return { ...q };
    const order = shuffleSeeded(q.options.map((_, i) => i), seed);
    return {
      ...q,
      options: order.map((i) => q.options[i]),
      optionsAr: q.optionsAr ? order.map((i) => q.optionsAr[i]) : q.optionsAr,
    };
  }

  const created = [];
  for (const lesson of lessons) {
    const courseInfo = db.prepare(
      'INSERT INTO courses (code, title, credits, teacher_id, group_id, school_id, subject_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(lesson.code, lesson.title, 3, teacher.id, group.id, school.id, subject.id);
    const courseId = courseInfo.lastInsertRowid;

    const materialInfo = db.prepare(
      `INSERT INTO ai_materials
        (course_id, group_id, subject_id, teacher_id, images, extracted, summary, summary_ar, is_course, title, title_ar)
       VALUES (?, ?, ?, ?, '[]', ?, ?, ?, 1, ?, ?)`
    ).run(
      courseId,
      group.id,
      subject.id,
      teacher.id,
      JSON.stringify({ summary: lesson.summary, keyTopics: lesson.keyTopics }),
      lesson.summary,
      lesson.summaryAr,
      lesson.title,
      lesson.titleAr
    );

    const hwId = makeQuiz(courseId, `${lesson.title} — Homework`, 'homework', dueDate(7), lesson.homework);
    // three personalised exam papers, like the real publish flow
    const examIds = ['A', 'B', 'C'].map((label, i) => {
      const questions = shuffleSeeded(lesson.exam, 7 + i * 13).map((q, idx) => variantOf(q, 31 + i * 17 + idx));
      return makeQuiz(courseId, `${lesson.title} — Exam ${label}`, 'exam', dueDate(14), questions);
    });

    created.push({
      courseId,
      materialId: materialInfo.lastInsertRowid,
      title: lesson.title,
      homeworkQuiz: hwId,
      examQuizzes: examIds,
      homework: lesson.homework.length,
      exam: lesson.exam.length,
      fromBook: lesson.homework.filter((q) => q.fromBook).length + lesson.exam.filter((q) => q.fromBook).length,
    });
  }

  console.log('Seeded Secondary 1 English demo:');
  console.log(`  school: ${school.name} (#${school.id})`);
  console.log(`  group: Secondary 1 (#${group.id}), class: 1A (#${klass.id})`);
  console.log(`  student1 placed in group/class`);
  console.log(`  subject: English (#${subject.id}), teacher: ${teacher.name}`);
  for (const c of created) {
    console.log(`  - ${c.title}: material #${c.materialId}, course #${c.courseId}, HW ${c.homework}q, exam ${c.exam}q ×3 papers, ${c.fromBook} book-marked`);
  }
  console.log('Open as student1: subjects.html');
}

main();
