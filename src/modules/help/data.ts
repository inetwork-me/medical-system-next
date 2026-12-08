import type { Bi } from "@/lib/mock/bi"
import type { IconName } from "@/components/ds/icon"
import type { BranchId } from "@/modules/stock/data"
import { isModuleEnabled } from "@/lib/modules"

/*
 * Help & support (FigCraft page "Help & support", v10.0): vendor guides, Al Noor guides, what's new, system status and
 * support requests, plus the per-screen help panel ("<Page> · Help panel" sections). Demo clock Wed 25 Nov 2026;
 * the viewer is Dr. Khaled Mansour (medical director · admin).
 */

export const HELP_TODAY = "2026-11-25"
const bi = (en: string, ar: string): Bi => ({ en, ar })

/* ------------------------------------------------------------------ topics */

export type TopicId = "start" | "patients" | "appointments" | "doctors" | "records" | "lab" | "imaging" | "physiotherapy" | "homeCare" | "billing" | "pharmacy" | "messages" | "reports" | "settings" | "security" | "eyes"
export const TOPICS: { id: TopicId; icon: IconName; name: Bi; count: number }[] = [
  { id: "start", icon: "flash", name: bi("Getting started", "البداية"), count: 8 },
  { id: "patients", icon: "profile-2user", name: bi("Patients", "المرضى"), count: 14 },
  { id: "appointments", icon: "calendar-2", name: bi("Appointments", "المواعيد"), count: 12 },
  { id: "doctors", icon: "people", name: bi("Doctors and clinics", "الأطباء والعيادات"), count: 9 },
  { id: "records", icon: "clipboard-text", name: bi("Medical records", "الملفات الطبية"), count: 16 },
  { id: "lab", icon: "glass", name: bi("Lab", "المختبر"), count: 10 },
  { id: "imaging", icon: "scan", name: bi("Imaging", "الأشعة"), count: 6 },
  { id: "physiotherapy", icon: "activity", name: bi("Physiotherapy", "العلاج الطبيعي"), count: 7 },
  { id: "homeCare", icon: "ambulance", name: bi("Home care", "الرعاية المنزلية"), count: 5 },
  { id: "billing", icon: "receipt-2", name: bi("Billing and claims", "الفواتير والمطالبات"), count: 21 },
  { id: "pharmacy", icon: "pill", name: bi("Pharmacy", "الصيدلية"), count: 6 },
  { id: "messages", icon: "message", name: bi("Messages", "الرسائل"), count: 7 },
  { id: "reports", icon: "chart-2", name: bi("Reports", "التقارير"), count: 11 },
  { id: "settings", icon: "setting-2", name: bi("Settings and admin", "الإعدادات والإدارة"), count: 15 },
  { id: "security", icon: "shield-tick", name: bi("Security and privacy", "الأمان والخصوصية"), count: 6 },
  { id: "eyes", icon: "eye", name: bi("Eyes and dental", "العيون والأسنان"), count: 5 },
]
/** Topics for modules that are on for the branch (Imaging, Physiotherapy, Home care and Pharmacy hide with their modules; the others are always listed). */
const MODULE_TOPICS = ["imaging", "physiotherapy", "homeCare", "pharmacy"] as const
export const shownTopics = () => TOPICS.filter((tp) => !(MODULE_TOPICS as readonly string[]).includes(tp.id) || isModuleEnabled(tp.id as (typeof MODULE_TOPICS)[number]))
export const TOPIC_UPDATED: Partial<Record<TopicId, string>> = { billing: "2026-11-24" }

/* ------------------------------------------------------------------ vendor articles */

export type Step = { title: Bi; text?: Bi }
export type Article = {
  slug: string
  topic?: TopicId
  /** Sub-section on the topic page ("Claims and NPHIES"). */
  section?: Bi
  title: Bi
  mins: number
  summary: Bi
  /** Search snippet when it differs from the summary. */
  snippet?: Bi
  before?: Bi[]
  steps: Step[]
  /** Screenshot under this step number (1-based). */
  shotAfter?: number
  shotCaption?: Bi
  tip?: Bi
  updated: string
  related?: string[]
  /** Has a full page in the help center (others open in the help panel; every one can still be opened from search). */
  page?: boolean
}

const s = (en: string, ar: string, ten?: string, tar?: string): Step => ({ title: bi(en, ar), text: ten ? bi(ten, tar ?? ten) : undefined })
const A = (slug: string, topic: TopicId | undefined, mins: number, title: [string, string], summary: [string, string], steps: Step[], extra: Partial<Article> = {}): Article => ({
  slug,
  topic,
  mins,
  title: bi(...title),
  summary: bi(...summary),
  steps,
  updated: "2026-11-10",
  ...extra,
})

const CLAIMS = bi("Claims and NPHIES", "المطالبات ونفيس")
const INVOICES = bi("Invoices", "الفواتير")
const INSURERS = bi("Insurers and contracts", "شركات التأمين والعقود")
const PAYMENTS = bi("Payments and refunds", "المدفوعات والاسترجاع")

export const ARTICLES: Article[] = [
  // Getting started (Dashboard panel)
  A("home-numbers", "start", 3, ["Read the numbers on your home page", "قراءة أرقام صفحتك الرئيسية"], ["What each card on the home page tells you.", "وش تقول لك كل بطاقة في الصفحة الرئيسية."], [
    s("Each card is one thing to know", "كل بطاقة فيها شي واحد", "Visits, what needs attention, today's appointments, beds.", "الزيارات، واللي يبي متابعة، ومواعيد اليوم، والأسرّة."),
    s("Press a card to open it", "اضغط البطاقة عشان تفتحها", "It takes you to the list behind the number.", "توديك للقائمة اللي ورا الرقم."),
    s("Numbers follow your branch", "الأرقام حسب فرعك", "Switch branch from the top to see another one.", "غيّر الفرع من فوق عشان تشوف فرع ثاني."),
  ]),
  A("switch-branch", "start", 1, ["Switch between branches", "التنقل بين الفروع"], ["See another branch's lists and numbers.", "شوف قوائم وأرقام فرع ثاني."], [
    s("Open the branch switcher", "افتح اختيار الفرع", "It's at the top of the sidebar.", "تلقاه فوق في القائمة الجانبية."),
    s("Pick the branch", "اختار الفرع", "Only branches you work in show.", "يطلع لك بس الفروع اللي تشتغل فيها."),
    s("Lists and numbers follow it", "القوائم والأرقام تتغير معه", "Until you switch again.", "لين تغيّر مرة ثانية."),
  ]),
  A("find-patient", "start", 2, ["Find a patient fast", "دوّر على مريض بسرعة"], ["Search by name, mobile, ID or file number.", "دوّر بالاسم أو الجوال أو الهوية أو رقم الملف."], [
    s("Use the search at the top", "استخدم البحث فوق", "It works on every screen.", "يشتغل في كل شاشة."),
    s("Type a name, mobile, ID or MRN", "اكتب الاسم أو الجوال أو الهوية أو رقم الملف", "Results show as you type.", "النتايج تطلع وانت تكتب."),
    s("Press the patient to open the file", "اضغط المريض عشان تفتح ملفه"),
  ]),
  // Patients
  A("register-patient", "patients", 3, ["Register a new patient", "تسجيل مريض جديد"], ["Add a patient with their ID checked by Yakeen.", "أضف مريض وهويته متحقق منها بيقين."], [
    s("Press Add patient", "اضغط «أضف مريض»", "Start with the national ID or iqama.", "ابدأ برقم الهوية أو الإقامة."),
    s("Check the ID with Yakeen", "تحقق من الهوية بيقين", "Name and birth date fill in by themselves.", "الاسم وتاريخ الميلاد ينكتبون لحالهم."),
    s("Add contact and insurance", "أضف التواصل والتأمين", "Then review and save.", "بعدين راجع واحفظ."),
  ]),
  A("bulk-patients", "patients", 2, ["Act on many patients at once", "إجراء على أكثر من مريض مرة وحدة"], ["Message, export, print, mark VIP or archive several patients together.", "أرسل أو صدّر أو اطبع أو حط VIP أو أرشف أكثر من مريض مرة وحدة."], [
    s("Tick patients in the list", "حدّد المرضى من القائمة", "A bar shows how many you picked.", "يطلع شريط فيه عددهم."),
    s("Pick the action in the bar", "اختار الإجراء من الشريط", "Message, export, print, VIP or archive.", "رسالة أو تصدير أو طباعة أو VIP أو أرشفة."),
    s("Confirm", "أكّد", "It applies to every patient you picked.", "ينطبق على كل اللي حددتهم."),
  ]),
  A("merge-patients", "patients", 3, ["Merge two files of the same patient", "دمج ملفين لنفس المريض"], ["Keep one file when a patient was registered twice.", "خلّ ملف واحد لما يكون المريض متسجل مرتين."], [
    s("Open one of the two files", "افتح واحد من الملفين", "A duplicate shows a warning on top.", "الملف المكرر يطلع فوقه تنبيه."),
    s("Press Merge files", "اضغط «ادمج الملفات»", "Pick which file to keep.", "اختار أي ملف يبقى."),
    s("Check and confirm", "راجع وأكّد", "Visits, notes and invoices move to the kept file.", "الزيارات والملاحظات والفواتير تنتقل للملف اللي بقى."),
  ]),
  // Appointments
  A("book-followup", "appointments", 2, ["Book a follow-up from a visit", "حجز موعد متابعة من الزيارة"], ["Book the next visit with the same doctor in a few taps.", "احجز الزيارة الجاية مع نفس الطبيب بكم ضغطة."], [
    s("Open the visit", "افتح الزيارة", "From the patient's page or today's list.", "من صفحة المريض أو قائمة اليوم."),
    s("Press Book follow-up", "اضغط «احجز متابعة»", "The same doctor and clinic are picked for you.", "نفس الطبيب والعيادة يتحددون لك."),
    s("Pick a free slot", "اختار وقت فاضي", "The patient gets an SMS right away.", "المريض توصله رسالة على طول."),
  ]),
  A("move-bookings", "appointments", 3, ["Move a doctor's bookings", "نقل حجوزات طبيب"], ["When a doctor is away, move their bookings in one go.", "لما يغيب طبيب، انقل حجوزاته مرة وحدة."], [
    s("Open the doctor's day", "افتح يوم الطبيب", "From the calendar, filtered by doctor.", "من التقويم، مفلتر على الطبيب."),
    s("Press Move bookings", "اضغط «انقل الحجوزات»", "Pick another doctor or another day.", "اختار طبيب ثاني أو يوم ثاني."),
    s("Patients get an SMS", "المرضى توصلهم رسالة", "With the new time.", "فيها الوقت الجديد."),
  ]),
  A("waiting-room", "appointments", 4, ["Run the waiting room", "إدارة غرفة الانتظار"], ["Check patients in and call them when the doctor is ready.", "سجّل حضور المرضى ونادهم لما يجهز الطبيب."], [
    s("Check the patient in", "سجّل حضور المريض", "They get a queue number.", "ياخذ رقم انتظار."),
    s("Watch the waiting times", "تابع أوقات الانتظار", "Long waits turn amber, then red.", "الانتظار الطويل يصير برتقالي وبعدين أحمر."),
    s("Call the next patient", "نادِ المريض الجاي", "The screen in the hall shows the number.", "الشاشة في الصالة تعرض الرقم."),
  ]),
  // Eyes and dental
  A("dental-chart", "eyes", 4, ["Chart teeth in the dental chart", "تسجيل الأسنان في مخطط الأسنان"], ["Mark findings and procedures tooth by tooth.", "سجّل الملاحظات والإجراءات سن سن."], [
    s("Pick a tooth", "اختار السن", "Teeth use the FDI numbers.", "الأسنان بترقيم FDI."),
    s("Mark what you found", "حدد اللي لقيته", "Caries, filling, crown or missing.", "تسوس أو حشوة أو تاج أو مفقود."),
    s("Add the procedure", "أضف الإجراء", "It goes to the visit and the invoice.", "ينضاف للزيارة وللفاتورة."),
  ]),
  A("eye-simulator", "eyes", 3, ["Use the 3D eye simulator", "استخدام محاكي العين"], ["Show the patient what's happening in their eye.", "ورّ المريض وش يصير في عينه."], [
    s("Open the eye exam", "افتح فحص العين", "From the patient's Eyes tab.", "من تبويب العيون في ملف المريض."),
    s("Press 3D view", "اضغط «عرض ثلاثي الأبعاد»", "Turn and zoom with your mouse or finger.", "لفّ وكبّر بالماوس أو بإصبعك."),
    s("Mark the findings", "حدد الملاحظات", "They're saved with the exam.", "تنحفظ مع الفحص."),
  ]),
  A("dental-codes", "eyes", 3, ["Code dental procedures", "ترميز إجراءات الأسنان"], ["Pick the right code so the claim goes through.", "اختار الرمز الصح عشان تمشي المطالبة."], [
    s("Add the procedure on the tooth", "أضف الإجراء على السن"),
    s("Pick the code from the list", "اختار الرمز من القائمة", "It's filtered by what you charted.", "القائمة مفلترة حسب اللي سجلته."),
    s("Check the price", "راجع السعر", "It comes from the clinic's price list.", "يجي من قائمة أسعار العيادة."),
  ]),
  // Doctors and clinics
  A("pause-clinic", "doctors", 3, ["Pause a clinic", "إيقاف عيادة مؤقتاً"], ["Close a clinic for some days and move its bookings.", "اقفل عيادة كم يوم وانقل حجوزاتها."], [
    s("Open the clinic", "افتح العيادة", "From the clinics list.", "من قائمة العيادات."),
    s("Press Pause clinic", "اضغط «أوقف العيادة»", "Pick the dates and the reason.", "اختار التواريخ والسبب."),
    s("Choose what happens to bookings", "اختار وش يصير للحجوزات", "Next open days, another clinic, or cancel with SMS.", "أقرب أيام فاضية، أو عيادة ثانية، أو إلغاء مع رسالة."),
  ]),
  A("service-prices", "doctors", 2, ["Edit service prices", "تعديل أسعار الخدمات"], ["Change what a clinic charges for its services.", "غيّر أسعار خدمات العيادة."], [
    s("Open the clinic's Services tab", "افتح تبويب الخدمات في العيادة"),
    s("Edit the price", "عدّل السعر", "Cash and insurer prices are separate.", "سعر الكاش وسعر التأمين منفصلين."),
    s("Save", "احفظ", "New bookings use the new price.", "الحجوزات الجديدة تاخذ السعر الجديد."),
  ]),
  A("add-room", "doctors", 1, ["Add a room", "إضافة غرفة"], ["Add an exam room to a clinic.", "أضف غرفة كشف للعيادة."], [
    s("Open the clinic's Rooms tab", "افتح تبويب الغرف في العيادة"),
    s("Press Add room", "اضغط «أضف غرفة»", "Name it and pick its equipment.", "سمّها واختار أجهزتها."),
    s("Save", "احفظ"),
  ]),
  A("leave-cover", "doctors", 3, ["Approve leave and cover", "اعتماد الإجازات والبديل"], ["Approve a doctor's leave and pick who covers.", "اعتمد إجازة طبيب واختار مين يغطي."], [
    s("Open Leave and cover", "افتح «الإجازات والبدلاء»", "Requests waiting are on top.", "الطلبات المنتظرة فوق."),
    s("Check who covers", "شوف مين يغطي", "Pick from all free doctors in the department.", "اختار من كل الأطباء الفاضيين بالقسم."),
    s("Approve", "اعتمد", "Bookings move and patients get an SMS.", "الحجوزات تنتقل والمرضى توصلهم رسالة."),
  ]),
  A("renew-credential", "doctors", 2, ["Renew a credential", "تجديد ترخيص"], ["Update a doctor's SCFHS license before it runs out.", "حدّث ترخيص الهيئة للطبيب قبل ما ينتهي."], [
    s("Open the doctor's Credentials", "افتح تراخيص الطبيب", "Ones ending soon are amber.", "اللي قرب ينتهي برتقالي."),
    s("Upload the new license", "ارفع الترخيص الجديد", "With its new end date.", "مع تاريخ انتهائه الجديد."),
    s("Save", "احفظ", "The reminder stops.", "التذكير يوقف."),
  ]),
  A("doctor-hours", "doctors", 2, ["Set a doctor's hours", "تحديد أوقات الطبيب"], ["Set the days and hours a doctor takes bookings.", "حدد الأيام والأوقات اللي ياخذ فيها الطبيب حجوزات."], [
    s("Open the doctor's Schedule", "افتح جدول الطبيب"),
    s("Set hours for each day", "حدد الأوقات لكل يوم", "And the length of a visit.", "ومدة الزيارة."),
    s("Save", "احفظ", "Booking uses the new hours.", "الحجز يمشي على الأوقات الجديدة."),
  ]),
  // Lab
  A("receive-samples", "lab", 2, ["Receive and scan samples", "استلام العينات ومسحها"], ["What to do when a result comes back critical.", "وش تسوي لما ترجع نتيجة حرجة."], [
    s("Open the result", "افتح النتيجة", "Critical values are marked in red.", "القيم الحرجة مكتوبة بالأحمر."),
    s("Call the ordering doctor", "اتصل بالطبيب الطالب", "Within 30 minutes.", "خلال 30 دقيقة."),
    s("Log the call", "سجّل الاتصال", "Who you told and when, then release.", "مين بلغت ومتى، وبعدين اعتمد."),
  ]),
  A("critical-value", "lab", 2, ["Report a critical value", "التبليغ عن قيمة حرجة"], ["Tell the doctor and log it.", "بلّغ الطبيب وسجّل."], [
    s("Open the result marked red", "افتح النتيجة اللي بالأحمر"),
    s("Press Report critical value", "اضغط «بلّغ عن قيمة حرجة»", "Pick who you told.", "اختار مين بلغت."),
    s("Save", "احفظ", "It's logged with the time.", "ينسجل مع الوقت."),
  ]),
  A("release-results", "lab", 3, ["Release results", "اعتماد النتائج"], ["Check and release results to the doctor and patient.", "راجع واعتمد النتائج للطبيب والمريض."], [
    s("Open Results to check", "افتح النتائج اللي تبي مراجعة"),
    s("Check values and flags", "راجع القيم والتنبيهات"),
    s("Press Release", "اضغط «اعتمد»", "The doctor gets them, and the patient by SMS, WhatsApp, email or print, plus the Nabdi app.", "توصل للطبيب، وللمريض برسالة نصية أو واتساب أو إيميل أو مطبوعة، ومعها تطبيق نبضي."),
  ]),
  // Imaging (v14.0)
  A("start-scan", "imaging", 2, ["Check in and start a scan", "تسجيل الحضور وبدء التصوير"], ["Check the patient's ID, tick the exams and start.", "تأكد من هوية المريض، علّم على الفحوصات وابدأ."], [
    s("Scan the wristband in Check in", "امسح السوار من «سجّل الحضور»", "Contrast without a recent kidney test shows a warning.", "الصبغة بدون تحليل كلى حديث يطلع لها تنبيه."),
    s("Press Start scan", "اضغط «ابدأ التصوير»", "Confirm 2 identifiers and tick the exams you scan now.", "أكّد معرّفين وعلّم على الفحوصات اللي بتصوّرها الحين."),
    s("Unticked exams wait", "اللي ما علّمت عليه ينتظر", "They stay on the worklist as to scan.", "تبقى في القائمة بانتظار التصوير."),
  ]),
  A("critical-finding", "imaging", 2, ["Report a critical finding", "التبليغ عن نتيجة حرجة"], ["Call the doctor and log it before you sign.", "اتصل بالطبيب وسجّل البلاغ قبل ما توقّع."], [
    s("Open the exam with the red banner", "افتح الفحص اللي فيه الشريط الأحمر"),
    s("Press Log critical call", "اضغط «سجّل البلاغ الحرج»", "Who you spoke to, the time, read-back and their instruction.", "مين كلّمت، والوقت، وإنه عاد النتيجة، وتوجيهه."),
    s("Sign and send", "وقّع وأرسل", "The report can't go out until the call is logged.", "التقرير ما يطلع إلا بعد ما ينسجل البلاغ."),
  ]),
  A("sign-report", "imaging", 3, ["Write, sign and send a report", "كتابة التقرير وتوقيعه وإرساله"], ["From template to the patient.", "من القالب لين يوصل المريض."], [
    s("Open Write report", "افتح «اكتب التقرير»", "The template fills most sections; add what's missing.", "القالب يعبّي أغلب الأقسام، كمّل الناقص."),
    s("Send to sign", "أرسل للتوقيع", "A radiologist checks it.", "يراجعه طبيب الأشعة."),
    s("Sign & send", "وقّع وأرسل", "Pick the app, SMS or the doctor's inbox.", "اختار التطبيق أو الرسالة أو بريد الطبيب."),
  ]),
  A("ask-rescan", "imaging", 1, ["Ask for a rescan", "طلب إعادة تصوير"], ["Pick the reason; the doctor is told.", "اختار السبب، والطبيب يوصله خبر."], [
    s("Press Ask to rescan", "اضغط «اطلب إعادة تصوير»"),
    s("Pick a reason", "اختار السبب", "Patient moved, wrong position, not prepared, metal or wrong side.", "المريض تحرّك، الوضعية غلط، ما كان مستعد، معادن، أو الجهة غلط."),
  ]),
  A("contrast-kidney", "imaging", 2, ["Contrast and the kidney test", "الصبغة وتحليل الكلى"], ["Contrast needs a kidney test from the last 3 months.", "الصبغة تحتاج تحليل كلى من آخر 3 شهور."], [
    s("Check in shows a warning", "يطلع تنبيه وقت تسجيل الحضور"),
    s("Do a quick kidney test first", "سوّ تحليل كلى سريع أول", "It orders one from Lab when Lab is on.", "يطلب تحليل من المختبر إذا المختبر شغّال."),
  ]),
  A("add-exam", "imaging", 2, ["Add an exam to the catalog", "إضافة فحص للدليل"], ["Name, room, report time, price and who can have it.", "الاسم والغرفة ووقت التقرير والسعر ومين يقدر ياخذه."], [
    s("Open Exam catalog › Add exam", "افتح دليل الفحوصات › أضف فحص"),
    s("Fill the 2 steps", "عبّ الخطوتين", "Details, then report template and safety.", "التفاصيل، بعدين قالب التقرير والسلامة."),
  ]),
  // Physiotherapy (v15.0)
  A("physio-session-note", "physiotherapy", 2, ["Start and write a session note", "ابدأ الجلسة واكتب ملاحظتها"], ["Check the ID, tick today's exercises, then write and sign the note.", "تأكد من الهوية، علّم على تمارين اليوم، بعدين اكتب الملاحظة ووقّعها."], [
    s("Press Start session", "اضغط «ابدأ الجلسة»", "Confirm 2 identifiers, tick today's exercises and ask for the pain score.", "أكّد معرّفين، علّم على تمارين اليوم واسأل عن درجة الألم."),
    s("Write the note after the session", "اكتب الملاحظة بعد الجلسة", "Subjective, objective, treatment, assessment and plan.", "وش قال المريض، وش لاحظت، العلاج، التقييم والخطة."),
    s("Sign the note", "وقّع الملاحظة", "Until it's signed, the session shows under Notes to write.", "لين ما تتوقّع، الجلسة تظهر تحت «ملاحظات ما انكتبت»."),
  ]),
  A("physio-red-flag", "physiotherapy", 2, ["Report a red flag", "التبليغ عن علامة خطر"], ["Stop the session, call the referring doctor and log it.", "وقّف الجلسة، اتصل بالطبيب المحوّل وسجّل البلاغ."], [
    s("Stop the session", "وقّف الجلسة", "Calf swelling, chest pain or new numbness.", "تورّم السمانة أو ألم الصدر أو تنميل جديد."),
    s("Press Report a red flag", "اضغط «بلاغ علامة خطر»", "Who you spoke to, the time, read-back and their instruction.", "مين كلّمت، والوقت، وإنه عاد الملاحظة، وتوجيهه."),
    s("The plan pauses", "الخطة توقف", "It stays paused until the doctor clears the patient.", "تبقى موقفة لين يسمح الطبيب للمريض."),
  ]),
  A("physio-progress-report", "physiotherapy", 3, ["Send a progress report to the doctor", "إرسال تقرير التقدم للطبيب"], ["Every 6 sessions, from today's measures to the doctor and the insurer.", "كل 6 جلسات، من قياسات اليوم للطبيب والتأمين."], [
    s("Add today's measures", "أضف قياسات اليوم", "Assessment & progress › Measures.", "التقييم والتقدم › القياسات."),
    s("Open Progress report", "افتح «تقرير التقدم»", "It fills itself from the measures and notes.", "يتعبّى من القياسات والملاحظات."),
    s("Sign & send", "وقّع وأرسل", "The doctor's inbox, the insurer and the patient by SMS, WhatsApp, email or print.", "بريد الطبيب والتأمين، والمريض برسالة نصية أو واتساب أو إيميل أو مطبوعة."),
  ]),
  A("physio-check-in", "physiotherapy", 1, ["Check in physio patients", "تسجيل حضور مرضى العلاج الطبيعي"], ["Scan the app QR or the wristband.", "امسح كود التطبيق أو السوار."], [
    s("Open Check in on Today", "افتح «تسجيل الحضور» من اليوم"),
    s("Check the insurance warning", "انتبه لتنبيه التأمين", "If the approved sessions are used up, request approval before you start.", "إذا خلصت الجلسات الموافق عليها، اطلب الموافقة قبل ما تبدأ."),
  ]),
  A("physio-home-program", "physiotherapy", 2, ["Prescribe a home exercise program", "وصف برنامج تمارين منزلي"], ["Pick exercises from the library and set each dose.", "اختار التمارين من المكتبة وحدد جرعة كل واحد."], [
    s("Open Prescriptions › Edit program", "افتح الوصفات › عدّل البرنامج"),
    s("Send it to the patient", "أرسله للمريض", "Medicines show read-only from the doctor.", "الأدوية تظهر من الطبيب للقراءة بس."),
  ]),
  A("physio-food-plan", "physiotherapy", 2, ["Give a food plan", "إعطاء خطة غذائية"], ["Start from a template; the dietitian signs it.", "ابدأ من قالب، وأخصائي التغذية يوقّعها."], [
    s("Open Food plan › Edit food plan", "افتح الخطة الغذائية › عدّل الخطة الغذائية"),
    s("Pick a template", "اختار قالب", "Calories, protein and meals fill in.", "السعرات والبروتين والوجبات تتعبّى."),
  ]),
  A("physio-add-exercise", "physiotherapy", 2, ["Add an exercise to the library", "إضافة تمرين للمكتبة"], ["Details, then the dose by stage and who can do it.", "التفاصيل، بعدين الجرعة حسب المرحلة ومين يقدر يسويه."], [
    s("Open Exercises › Add exercise", "افتح التمارين › أضف تمرين"),
    s("Fill the 2 steps", "عبّ الخطوتين", "Details, then dose and safety.", "التفاصيل، بعدين الجرعة والسلامة."),
  ]),
  // Pharmacy (v16.0); "Show me in the app" starts the matching guided workflow (v17.0).
  A("ph-sell-counter", "pharmacy", 3, ["Sell at the pharmacy counter", "البيع من نقطة البيع في الصيدلية"], ["Scan or search, check the batch, take payment; the receipt goes by SMS.", "امسح أو دوّر، تأكد من التشغيلة، واستلم الدفع، والإيصال يروح برسالة نصية."], [
    s("Start a new sale", "ابدأ بيع جديد", "An unfinished sale waits in Held sales, nothing is lost.", "البيع اللي ما خلص ينتظر في البيع المعلّق، ما يضيع شي."),
    s("Scan the pack or type its name", "امسح العلبة أو اكتب اسمها", "Press Add; the line gets the batch that expires first.", "اضغط «أضف»، والسطر ياخذ التشغيلة اللي تنتهي أول."),
    s("Check the quantity and how they pay", "راجع الكمية وطريقة الدفع", "Card, cash or split.", "بطاقة أو كاش أو تقسيم."),
    s("Take payment", "استلم الدفع", "The receipt goes to the patient by SMS.", "الإيصال يوصل للمريض برسالة نصية."),
  ]),
  A("ph-change-batch", "pharmacy", 2, ["Sell from another batch", "البيع من تشغيلة ثانية"], ["The counter picks the batch that expires first; changing it needs a reason.", "نقطة البيع تختار التشغيلة اللي تنتهي أول، وتغييرها يبي سبب."], [
    s("Press the batch on the line", "اضغط التشغيلة اللي على السطر", "Change batch lists the batches in selling order.", "«غيّر التشغيلة» تعرض التشغيلات بترتيب البيع."),
    s("Pick the batch and the reason", "اختار التشغيلة والسبب", "The reason is saved in the sale log; the skipped batch stays first in line.", "السبب ينحفظ في سجل البيع، والتشغيلة اللي تخطيتها تبقى أول وحدة."),
  ]),
  A("ph-add-product", "pharmacy", 3, ["Add a new product", "إضافة منتج جديد"], ["Name, barcode, category, storage, prescription and reorder level.", "الاسم والباركود والفئة والتخزين والوصفة وحد إعادة الطلب."], [
    s("Open Products › Add product", "افتح المنتجات › أضف منتج"),
    s("Fill the name, barcode and category", "عبّ الاسم والباركود والفئة", "Write the strength and pack in the name, e.g. Omeprazole 20 mg · 14 capsules.", "اكتب التركيز والعبوة مع الاسم، مثل أوميبرازول 20 ملغ · 14 كبسولة."),
    s("Set storage, prescription and reorder level", "حدد التخزين والوصفة وحد إعادة الطلب", "We warn you when stock drops under the reorder level.", "ننبهك لما ينزل المخزون تحت حد إعادة الطلب."),
    s("Save, then receive its first batch", "احفظ، بعدين استلم أول تشغيلة له"),
  ]),
  A("ph-receive-batch", "pharmacy", 2, ["Receive a batch", "استلام تشغيلة"], ["Supplier, batch number, expiry as printed, packs, cost and price.", "المورد ورقم التشغيلة والانتهاء مثل ما هو مطبوع والعلب والتكلفة والسعر."], [
    s("Press Receive batch", "اضغط «استلام تشغيلة»"),
    s("Type the batch details from the pack", "اكتب بيانات التشغيلة من العلبة", "Expiry is the Gregorian date printed on the pack.", "الانتهاء هو التاريخ الميلادي المطبوع على العلبة."),
    s("Check the margin and save", "شيّك على هامش الربح واحفظ", "The batch joins the selling order by its expiry.", "التشغيلة تدخل ترتيب البيع حسب انتهائها."),
  ]),
  A("ph-write-off", "pharmacy", 2, ["Write off an expired batch", "إتلاف تشغيلة منتهية"], ["Expired packs leave stock and count against profit at cost.", "العلب المنتهية تطلع من المخزون وتنحسب خسارة بالتكلفة."], [
    s("Open Batches & expiry › Expired", "افتح التشغيلات والصلاحية › المنتهية"),
    s("Press Write off and confirm", "اضغط «إتلاف» وأكّد", "You see the packs and their cost before you confirm.", "تشوف العلب وتكلفتها قبل ما تأكد."),
    s("See it in Profit & loss", "شوفها في الأرباح والخسائر", "Write-offs come off the profit.", "الإتلاف ينخصم من الربح."),
  ]),
  A("ph-pnl", "pharmacy", 2, ["Read profit by batch and supplier", "قراءة الربح حسب التشغيلة والمورد"], ["Each batch keeps its own cost and the prices it really sold at.", "كل تشغيلة لها تكلفتها والأسعار اللي انباعت فيها فعلاً."], [
    s("Open Profit & loss", "افتح الأرباح والخسائر"),
    s("Compare suppliers", "قارن بين الموردين", "Margin and write-offs per supplier.", "الهامش والإتلاف لكل مورد."),
  ]),
  // Home care (v16.0)
  A("hc-assign", "homeCare", 2, ["Assign an ambulance to a request", "تعيين سيارة إسعاف لطلب"], ["The suggested unit carries what the visit needs and can arrive in time.", "السيارة المقترحة فيها اللي تحتاجه الزيارة وتقدر توصل في الوقت."], [
    s("Open Requests or Live map › Waiting", "افتح الطلبات أو الخريطة › بانتظار التعيين"),
    s("Press Assign", "اضغط «عيّن»", "Units missing a needed service are greyed out with the reason.", "السيارات اللي ناقصها شي تطلع رمادية ومعها السبب."),
    s("Confirm", "أكّد", "The patient is told the time window.", "المريض يوصله وقت الزيارة."),
  ]),
  A("hc-send-link", "homeCare", 1, ["Send the tracking link", "إرسال رابط التتبع"], ["By SMS, WhatsApp or email, plus the Nabdi app. It stops when the visit ends.", "برسالة نصية أو واتساب أو إيميل، ومعها تطبيق نبضي. يوقف لما تخلص الزيارة."], [
    s("Press Send tracking link", "اضغط «أرسل رابط التتبع»"),
    s("Pick the channel", "اختار طريقة الإرسال", "The message has only the time, the link and the hospital phone.", "الرسالة فيها الوقت والرابط ورقم المستشفى بس."),
  ]),
  A("hc-reorder", "homeCare", 2, ["Change the order of today's visits", "تغيير ترتيب زيارات اليوم"], ["Drag a visit; arrival times are worked out again.", "اسحب الزيارة، وأوقات الوصول تنحسب من جديد."], [
    s("Open the ambulance page", "افتح صفحة السيارة"),
    s("Drag a patient up or down", "اسحب المريض فوق أو تحت", "Only patients whose time changed are told the new time.", "بس المرضى اللي تغير وقتهم يوصلهم الوقت الجديد."),
  ]),
  A("hc-new-request", "homeCare", 2, ["Take a home care request by phone", "استقبال طلب رعاية منزلية بالتلفون"], ["Patient, service, what the ambulance needs, area and time window.", "المريض والخدمة واللي تحتاجه السيارة والحي ووقت الزيارة."], [
    s("Press New request", "اضغط «طلب جديد»"),
    s("Fill the request and save", "عبّ الطلب واحفظ", "The patient gets the time window right away.", "المريض يوصله وقت الزيارة على طول."),
  ]),
  A("hc-delay", "homeCare", 1, ["When an ambulance is late", "لما تتأخر السيارة"], ["Delays show in Alerts; the patient gets the new time automatically.", "التأخير يطلع في التنبيهات، والمريض يوصله الوقت الجديد لحاله."], [
    s("Check Alerts on the Live map", "شيّك على التنبيهات في الخريطة المباشرة"),
    s("Call the crew if needed", "كلّم الطاقم إذا احتجت"),
  ]),
  // Billing and claims
  A(
    "send-claims",
    "billing",
    5,
    ["Send claims to NPHIES", "إرسال المطالبات لنفيس"],
    ["Claims go to insurers through NPHIES in batches. Here's how to send them and follow the answers.", "المطالبات تروح لشركات التأمين عن طريق نفيس على دفعات. هنا طريقة إرسالها ومتابعة الردود."],
    [
      s("Open Billing › Claims", "افتح الفواتير › المطالبات", "Use the Ready filter. It shows claims whose visit is closed, coded and priced.", "اختار فلتر «جاهزة». يطلع لك المطالبات اللي زيارتها مقفلة ومرمّزة ومسعّرة."),
      s("Pick the claims to send", "اختار المطالبات اللي بترسلها", "Tick them, or tick the header to pick the whole page. A bar shows how many you picked and their total.", "حدّدها، أو حدّد العنوان عشان تختار الصفحة كلها. يطلع شريط فيه عددها ومجموعها."),
      s("Press Submit claims and check the batch", "اضغط «أرسل المطالبات» وراجع الدفعة", "You'll see one batch per insurer with its total. Fix anything marked in red before you send.", "بتشوف دفعة لكل شركة تأمين بمجموعها. صحّح أي شي بالأحمر قبل الإرسال."),
      s("Follow the answers", "تابع الردود", "Most insurers answer within a day: Accepted, Partly paid or Rejected. Rejected claims show the reason and a Fix claim button.", "أغلب الشركات ترد خلال يوم: مقبولة، أو مدفوعة جزئياً، أو مرفوضة. المرفوضة يطلع سببها وزر «صحّح المطالبة»."),
    ],
    {
      section: CLAIMS,
      page: true,
      updated: "2026-11-24",
      snippet: bi("…Rejected claims show the reason and a Fix claim button…", "…المرفوضة يطلع سببها وزر «صحّح المطالبة»…"),
      before: [
        bi("You have the Claims or Billing role", "عندك دور المطالبات أو الفواتير"),
        bi("The visit is closed and has a diagnosis code", "الزيارة مقفلة وفيها رمز تشخيص"),
        bi("The insurer is connected in Settings › Integrations", "شركة التأمين مربوطة في الإعدادات › الربط"),
      ],
      shotAfter: 2,
      shotCaption: bi("Billing › Claims with 2 claims picked", "الفواتير › المطالبات وفيها مطالبتين محددة"),
      tip: bi("Each insurer has its own deadline after the visit. Check it in Billing › Insurers › Terms.", "كل شركة تأمين لها موعد نهائي بعد الزيارة. تلقاه في الفواتير › شركات التأمين › الشروط."),
      related: ["fix-rejected", "why-rejects"],
    }
  ),
  A("fix-rejected", "billing", 4, ["Fix a rejected claim", "تصحيح مطالبة مرفوضة"], ["Read why a claim was rejected, fix it and send it again.", "اعرف ليش انرفضت المطالبة، صححها وأرسلها من جديد."], [
    s("Open the rejected claim", "افتح المطالبة المرفوضة", "The reason shows on top.", "السبب يطلع فوق."),
    s("Change what's wrong", "عدّل الغلط", "Codes, pre-auth number or price.", "الرموز أو رقم الموافقة أو السعر."),
    s("Press Send again", "اضغط «أرسلها من جديد»", "It joins the next batch.", "تنضاف للدفعة الجاية."),
  ], { section: CLAIMS, snippet: bi("…when a claim is rejected, open it to see the reason, change what's wrong and send it again…", "…لما تنرفض مطالبة، افتحها وشوف السبب، وعدّل الغلط وأرسلها من جديد…"), related: ["why-rejects", "send-claims"] }),
  A("why-rejects", "billing", 6, ["Why NPHIES rejects claims", "ليش نفيس يرفض المطالبات"], ["The most common rejection codes and what to change for each.", "أكثر رموز الرفض وإيش تعدّل في كل واحد."], [
    s("Find the code on the claim", "شوف الرمز في المطالبة", "For example CE-04 or MN-11.", "مثلاً CE-04 أو MN-11."),
    s("Look it up in section 3", "دوّر عليه في الجزء 3", "Each code says what's missing.", "كل رمز يقول وش الناقص."),
    s("Fix and send again", "صحّح وأرسل من جديد"),
  ], { section: CLAIMS, snippet: bi("…the 12 most common rejection codes and what to change for each one…", "…أكثر 12 رمز رفض وإيش تعدّل في كل واحد…"), related: ["fix-rejected", "send-claims"] }),
  A("check-eligibility", "billing", 2, ["Check eligibility before the visit", "التحقق من التأمين قبل الزيارة"], ["Make sure the insurer covers the visit before it starts.", "تأكد إن التأمين يغطي الزيارة قبل ما تبدأ."], [
    s("Open the booking", "افتح الحجز"),
    s("Press Check eligibility", "اضغط «تحقق من التأمين»", "The answer comes from NPHIES in seconds.", "الرد يجي من نفيس خلال ثواني."),
    s("Read the cover and co-pay", "شوف التغطية ونسبة التحمل"),
  ], { section: CLAIMS }),
  A("invoice-by-hand", "billing", 3, ["Create an invoice by hand", "إنشاء فاتورة يدوياً"], ["Invoice something that didn't come from a visit.", "فوتر شي ما جا من زيارة."], [
    s("Press New invoice", "اضغط «فاتورة جديدة»"),
    s("Pick the patient and the services", "اختار المريض والخدمات"),
    s("Issue it", "أصدرها", "It goes to ZATCA right away.", "تروح لزاتكا على طول."),
  ], { section: INVOICES }),
  A("credit-note", "billing", 3, ["Issue a credit note", "إصدار إشعار دائن"], ["Correct or refund an invoice that's already issued.", "صحّح أو استرجع فاتورة منصدرة."], [
    s("Open the invoice", "افتح الفاتورة"),
    s("Press Credit note", "اضغط «إشعار دائن»", "Pick the lines and the reason.", "اختار البنود والسبب."),
    s("Issue it", "أصدره", "It's linked to the invoice.", "يرتبط بالفاتورة."),
  ], { section: INVOICES }),
  A("zatca-checks", "billing", 4, ["ZATCA e-invoice: what's checked", "الفاتورة الإلكترونية: وش ينفحص"], ["What ZATCA checks on each invoice and how to fix a warning.", "وش تفحص زاتكا في كل فاتورة وكيف تصحح التنبيه."], [
    s("Open the invoice's ZATCA status", "افتح حالة زاتكا في الفاتورة"),
    s("Read the warning", "اقرأ التنبيه", "VAT number, address or totals.", "الرقم الضريبي أو العنوان أو المجاميع."),
    s("Fix it with a credit note", "صححه بإشعار دائن"),
  ], { section: INVOICES }),
  A("insurer-prices", "billing", 4, ["Add an insurer's price list", "إضافة قائمة أسعار شركة تأمين"], ["Load the prices an insurer agreed with you.", "حمّل الأسعار اللي اتفقت عليها مع شركة التأمين."], [
    s("Open Billing › Insurers", "افتح الفواتير › شركات التأمين"),
    s("Pick the insurer and Price list", "اختار الشركة وقائمة الأسعار", "Import the file or type the prices.", "استورد الملف أو اكتب الأسعار."),
    s("Save", "احفظ", "New claims use them.", "المطالبات الجديدة تستخدمها."),
  ], { section: INSURERS }),
  A("nafath-contract", "billing", 3, ["Sign a partner contract with Nafath", "توقيع عقد شريك بنفاذ"], ["Sign a contract online with Nafath.", "وقّع العقد أونلاين بنفاذ."], [
    s("Open the contract", "افتح العقد"),
    s("Press Sign with Nafath", "اضغط «وقّع بنفاذ»", "Pick the number shown in the Nafath app.", "اختار الرقم اللي يطلع في تطبيق نفاذ."),
    s("The other side signs", "الطرف الثاني يوقّع"),
  ], { section: INSURERS }),
  A("record-payment", "billing", 2, ["Record a payment", "تسجيل دفعة"], ["Take a payment against an invoice.", "سجّل دفعة على فاتورة."], [
    s("Open the invoice", "افتح الفاتورة"),
    s("Press Take payment", "اضغط «خذ الدفع»", "mada, cash or bank transfer.", "مدى أو كاش أو تحويل."),
    s("Print or send the receipt", "اطبع أو أرسل الإيصال"),
  ], { section: PAYMENTS }),
  A("approve-refund", "billing", 2, ["Approve a refund", "اعتماد استرجاع"], ["Refunds over the limit wait for your approval.", "الاسترجاع فوق الحد ينتظر اعتمادك."], [
    s("Open Refunds to approve", "افتح الاسترجاعات اللي تبي اعتماد"),
    s("Check the reason", "شوف السبب"),
    s("Approve or send back", "اعتمد أو رجّعه"),
  ], { section: PAYMENTS }),
  // Medical records
  A("sign-note", "records", 2, ["Sign a visit note", "توقيع ملاحظة الزيارة"], ["Sign a note so it's final.", "وقّع الملاحظة عشان تصير نهائية."], [
    s("Open the visit note", "افتح ملاحظة الزيارة", "Notes to sign are on the overview.", "الملاحظات اللي تبي توقيع في النظرة العامة."),
    s("Check the diagnosis code", "تأكد من رمز التشخيص", "A note can't be signed without one.", "ما تنوقّع الملاحظة بدونه."),
    s("Sign with your PIN", "وقّع برمزك", "Changes after that go in an addendum.", "أي تعديل بعدها يكون إضافة."),
  ]),
  A("seha-leave", "records", 3, ["Issue a sick leave through Seha", "إصدار إجازة مرضية من صحة"], ["Issue a sick leave the employer can check on Seha.", "أصدر إجازة مرضية يقدر جهة العمل يتحقق منها في صحة."], [
    s("Open the visit", "افتح الزيارة"),
    s("Press Sick leave", "اضغط «إجازة مرضية»", "Pick the days.", "اختار الأيام."),
    s("Send to Seha", "أرسلها لصحة", "The patient gets the link by SMS.", "المريض يوصله الرابط برسالة."),
  ]),
  A("release-copy", "records", 4, ["Release a copy of a file", "تسليم نسخة من الملف"], ["Give a patient or another hospital a copy of the file.", "عطِ المريض أو مستشفى ثاني نسخة من الملف."], [
    s("Open Release of information", "افتح «تسليم المعلومات»"),
    s("Check who's asking and the consent", "تأكد مين يطلب والموافقة"),
    s("Pick the parts and release", "اختار الأجزاء وسلّم", "It's logged.", "ينسجل."),
  ]),
  // Reports
  A("build-report", "reports", 4, ["Build your own report", "بناء تقرير خاص فيك"], ["Make a report with the numbers you need.", "سوّ تقرير بالأرقام اللي تبيها."], [
    s("Open Report builder", "افتح «بناء التقرير»", "Start from a blank report or a copy.", "ابدأ من تقرير فاضي أو نسخة."),
    s("Pick what to count", "اختار وش تحسب", "Visits, patients, invoices or claims.", "الزيارات أو المرضى أو الفواتير أو المطالبات."),
    s("Save and share", "احفظ وشارك", "Only people with access see the numbers.", "ما يشوف الأرقام إلا اللي عنده صلاحية."),
  ]),
  A("schedule-report", "reports", 2, ["Schedule a report by email", "جدولة تقرير بالإيميل"], ["Get a report by email every week or month.", "يوصلك التقرير بالإيميل كل أسبوع أو شهر."], [
    s("Open the report", "افتح التقرير"),
    s("Press Schedule", "اضغط «جدول»", "Pick how often and who gets it.", "اختار كل قد إيش ومين يوصله."),
    s("Save", "احفظ"),
  ]),
  A("moh-return", "reports", 5, ["Submit the MOH monthly return", "رفع الإحصائية الشهرية للوزارة"], ["Check and send the monthly numbers to the Ministry.", "راجع وأرسل الأرقام الشهرية للوزارة."], [
    s("Open Reports › MOH return", "افتح التقارير › إحصائية الوزارة"),
    s("Check the numbers", "راجع الأرقام", "Anything missing is marked.", "الناقص يطلع عليه تنبيه."),
    s("Submit", "أرسل"),
  ]),
  // Messages
  A("connect-mail", "messages", 3, ["Connect your Outlook or Gmail", "ربط Outlook أو Gmail"], ["See your work mail next to the team's.", "شوف بريد العمل جنب بريد الفريق."], [
    s("Open Mail accounts", "افتح «حسابات البريد»", "In Messages, from the folders list.", "في الرسائل، من قائمة المجلدات."),
    s("Press Connect", "اضغط «اربط»", "Sign in with your work account.", "ادخل بحساب العمل."),
    s("Pick what to sync", "اختار وش يتزامن", "Your mail shows next to the team's.", "بريدك يطلع جنب بريد الفريق."),
  ]),
  A("whatsapp", "messages", 2, ["Message a patient on WhatsApp", "مراسلة مريض على واتساب"], ["Send a patient a WhatsApp message from the app.", "أرسل للمريض رسالة واتساب من النظام."], [
    s("Open the patient's conversation", "افتح محادثة المريض"),
    s("Pick WhatsApp", "اختار واتساب", "Only if the patient agreed to it.", "بس إذا المريض وافق."),
    s("Write and send", "اكتب وأرسل"),
  ]),
  A("shared-mailbox", "messages", 3, ["Share a mailbox with your team", "مشاركة صندوق بريد مع فريقك"], ["Let a team answer from one mailbox.", "خلّ الفريق يرد من صندوق واحد."], [
    s("Open Mail accounts", "افتح «حسابات البريد»"),
    s("Press Share", "اضغط «شارك»", "Pick the team.", "اختار الفريق."),
    s("Set who can reply", "حدد مين يقدر يرد"),
  ]),
  A("reply-patient", "messages", 2, ["Reply to a patient", "الرد على مريض"], ["Answer a patient who wrote back, by WhatsApp or SMS.", "رد على المريض اللي كتب لكم، بالواتساب أو برسالة."], [
    s("Show replies", "اعرض الردود", "In Messages › Patients, press Replies.", "في الرسائل › المرضى، اضغط «ردود»."),
    s("Open the conversation and read it", "افتح المحادثة واقرأها", "Each of your messages shows how it was delivered.", "مع كل رسالة منكم حالة توصيلها."),
    s("Pick a ready reply or write your own", "اختار رد جاهز أو اكتب ردك", "Results and diagnoses never go by message.", "النتايج والتشخيص ما تنرسل برسالة أبد."),
    s("Send", "أرسل", "If WhatsApp doesn't reach them, it goes by SMS when they agreed to that.", "لو الواتساب ما وصل، تروح برسالة نصية إذا المريض موافق."),
  ]),
  // Settings and admin
  A("reset-2step", "settings", 2, ["Reset someone's 2-step verification", "إعادة ضبط التحقق بخطوتين لموظف"], ["When someone loses their phone.", "لما يضيع جوال الموظف."], [
    s("Open Settings › Users", "افتح الإعدادات › المستخدمين", "Find the person by name.", "دوّر على الشخص باسمه."),
    s("Press Reset 2-step", "اضغط «أعد ضبط التحقق»", "Say how you checked it's them.", "قل كيف تأكدت إنه هو."),
    s("They set it up again", "يضبطه من جديد", "At their next sign-in.", "بدخوله الجاي."),
  ]),
  A("module-off", "settings", 4, ["Turn a module off for one branch", "إقفال قسم في فرع واحد"], ["Hide a module at a branch that doesn't use it.", "اخفِ قسم في فرع ما يستخدمه."], [
    s("Open Settings › Modules per branch", "افتح الإعدادات › الأقسام لكل فرع"),
    s("Pick the branch and switch the module off", "اختار الفرع واقفل القسم", "It says what replaces it.", "يقول لك وش يحل محله."),
    s("Save", "احفظ", "Everyone at that branch sees it at their next sign-in.", "كل اللي في الفرع يشوفونه بدخولهم الجاي."),
  ]),
  A("invite-user", "settings", 2, ["Invite a user", "دعوة مستخدم"], ["Give a new colleague access.", "عطِ زميل جديد صلاحية."], [
    s("Open Settings › Users", "افتح الإعدادات › المستخدمين"),
    s("Press Invite", "اضغط «ادعُ»", "Pick their roles and branches.", "اختار أدوارهم وفروعهم."),
    s("They get an SMS and email", "توصلهم رسالة وإيميل"),
  ]),
  A("role-permissions", "settings", 3, ["Change what a role can do", "تغيير وش يقدر يسوي الدور"], ["Give a role one more permission and save it.", "عطِ الدور صلاحية زيادة واحفظها."], [
    s("Open Settings › Roles and access and pick the role", "افتح الإعدادات › الأدوار والصلاحيات واختار الدور"),
    s("Open the module and set the permission", "افتح القسم وحدد الصلاحية", "One press gives all branches, the next makes it their own branch only.", "أول ضغطة تعطي كل الفروع، والثانية تخليها فرعهم بس."),
    s("Save the role", "احفظ الدور", "People in the role get it at their next sign-in. The change is in the audit log.", "أصحاب الدور ياخذونها من دخولهم الجاي، والتغيير ينحفظ في سجل التدقيق."),
  ]),
  A("zatca-renew", "settings", 3, ["Renew the ZATCA certificate", "تجديد شهادة زاتكا"], ["Renew a branch's e-invoicing certificate before it runs out.", "جدّد شهادة الفوترة الإلكترونية للفرع قبل تنتهي."], [
    s("Open Settings › Integrations › ZATCA", "افتح الإعدادات › الربط › زاتكا", "Press Manage on the ZATCA · Fatoora card.", "اضغط «إدارة» في بطاقة «زاتكا · فاتورة»."),
    s("Get a code from the Fatoora portal", "خذ رمز من بوابة فاتورة", "It's 6 digits and valid for 1 hour.", "الرمز 6 أرقام وصالح ساعة وحدة."),
    s("Type it and press Renew", "اكتبه واضغط «جدّد»", "Invoices keep going to ZATCA while it renews.", "الفواتير تكمّل تروح لزاتكا وقت التجديد."),
  ]),
  // Stock and Sales (v11.0; no topic yet)
  A("receive-delivery", undefined, 3, ["Receive a delivery", "استلام شحنة"], ["Receive a supplier's delivery against the purchase order.", "استلم شحنة المورد على طلب الشراء."], [
    s("Open the purchase order", "افتح طلب الشراء", "From Purchasing, or scan the delivery note.", "من المشتريات، أو امسح سند التسليم."),
    s("Scan each box", "امسح كل علبة", "Batch and expiry fill in from GS1 barcodes.", "التشغيلة والانتهاء ينكتبون من باركود GS1."),
    s("Confirm receipt", "أكد الاستلام", "Stock goes up and the supplier bill goes to Billing.", "المخزون يزيد وفاتورة المورد تروح للفواتير."),
  ]),
  A("move-stock", undefined, 2, ["Move stock between branches", "نقل مخزون بين الفروع"], ["Send stock to a branch that's running out.", "أرسل مخزون لفرع قرب يخلص عنده."], [
    s("Press New transfer", "اضغط «نقل جديد»", "Pick the product, from and to.", "اختار المنتج ومن وين ولوين."),
    s("Send it", "أرسله", "Stock leaves your branch.", "المخزون يطلع من فرعك."),
    s("They confirm on arrival", "يأكدون لما يوصل", "Only then it enters their stock.", "وقتها بس يدخل مخزونهم."),
  ]),
  A("stock-count", undefined, 4, ["Run a stock count", "إجراء جرد"], ["Count a shelf area and fix the differences.", "اجرد منطقة رفوف وصحح الفروقات."], [
    s("Press Start a count", "اضغط «ابدأ جرد»", "Pick the area and who counts.", "اختار المنطقة ومين يجرد."),
    s("Count each item", "اجرد كل صنف", "Blind counts hide the system number.", "الجرد الأعمى يخفي رقم النظام."),
    s("Finish the count", "خلّص الجرد", "Big differences wait for the branch manager.", "الفروقات الكبيرة تنتظر مدير الفرع."),
  ]),
  A("sell-counter", undefined, 3, ["Sell at the counter", "البيع على الكاونتر"], ["Sell products and take payment at the counter.", "بيع المنتجات وخذ الدفع على الكاونتر."], [
    s("Scan or search the product", "امسح المنتج أو دوّر عليه", "It goes straight into the cart.", "ينضاف للسلة على طول."),
    s("Add the customer", "أضف العميل", "Patients get their insurance and points.", "المرضى ينحسب لهم التأمين والنقاط."),
    s("Take payment", "خذ الدفع", "mada, cash, split or points. The ZATCA receipt goes by SMS.", "مدى أو كاش أو تقسيم أو نقاط، وفاتورة زاتكا توصل برسالة."),
  ]),
  A("dispense-rx", undefined, 4, ["Dispense a prescription", "صرف وصفة"], ["Dispense from the pharmacy queue with SFDA serials.", "اصرف من قائمة الصيدلية مع أرقام الهيئة التسلسلية."], [
    s("Open the prescription", "افتح الوصفة", "From the Pharmacy queue.", "من قائمة الصيدلية."),
    s("Scan each box", "امسح كل علبة", "Serials are reported to SFDA.", "الأرقام التسلسلية تنرفع للهيئة."),
    s("Dispense and counsel", "اصرف واشرح للمريض"),
  ]),
  A("refill-plan", undefined, 3, ["Set up a monthly refill plan", "إعداد خطة تعبئة شهرية"], ["Sign a patient up for monthly refills.", "سجّل المريض في التعبئة الشهرية."], [
    s("Open the patient's prescription", "افتح وصفة المريض"),
    s("Press Monthly refill", "اضغط «تعبئة شهرية»", "Pick delivery or pick-up.", "اختار توصيل أو استلام."),
    s("Save the card", "احفظ البطاقة", "Refills go while the prescription has refills left.", "التعبئة تمشي طول ما في الوصفة تعبئات."),
  ]),
  // Treasury (v12.0): the module's help panel guides.
  A("hand-over-drawer", undefined, 3, ["Count and hand over your drawer", "عِد درجك وسلّمه"], ["Count your drawer at the end of a shift and hand it to the treasurer.", "عِد درجك آخر الوردية وسلّمه لأمين الخزينة."], [
    s("Count the drawer", "عِد الدرج", "Enter the cash you counted, note by note.", "اكتب الكاش اللي عديته فئة فئة."),
    s("Check the difference", "شيّك على الفرق", "Short or over by more than SAR 100 needs a note.", "إذا الزيادة أو العجز فوق 100 ر.س لازم ملاحظة."),
    s("Hand over", "سلّم", "The treasurer reviews it, then accepts or returns it.", "أمين الخزينة يراجعه ويقبله أو يرجّعه."),
  ]),
  A("open-shift", undefined, 4, ["Open a shift", "افتح وردية"], ["Start a cashier's shift with a float from the main treasury.", "ابدأ وردية الكاشير بفكّة من الخزينة الرئيسية."], [
    s("Press Open a shift", "اضغط «افتح وردية»", "From Treasury › Shifts.", "من الخزينة › الورديات."),
    s("Pick the cashier and the float", "اختار الكاشير والفكّة", "The float comes out of the main treasury.", "الفكّة تطلع من الخزينة الرئيسية."),
    s("Count it together", "عدّوها سوا", "You both sign on the screen, and the float receipt prints.", "الاثنين توقّعون على الشاشة وينطبع إيصال الفكّة."),
  ]),
  A("approve-discount", undefined, 3, ["Approve a discount request", "الموافقة على طلب خصم"], ["Decide on a discount a cashier asked for in Billing or Sales.", "قرّر على خصم طلبه الكاشير من الفواتير أو المبيعات."], [
    s("Open Treasury › Requests", "افتح الخزينة › الطلبات", "Discounts waiting for you are at the top.", "الخصومات اللي تنتظرك فوق."),
    s("Check the reason and the amount", "شيّك على السبب والمبلغ", "Over 15% goes on to the finance manager.", "اللي فوق 15% يروح للمدير المالي."),
    s("Approve or reject", "وافق أو ارفض", "The cashier sees your answer on the invoice.", "الكاشير يشوف ردّك على الفاتورة."),
  ]),
  // v15.1: the general ledger tab.
  A("print-ledger", undefined, 3, ["Print the general ledger", "اطبع دفتر الأستاذ"], ["Export an account's ledger as the formal signed print, Excel or CSV.", "صدّر دفتر أستاذ أي حساب كنسخة رسمية للتوقيع أو Excel أو CSV."], [
    s("Open Treasury › Ledger", "افتح الخزينة › دفتر الأستاذ", "Pick the account and the month.", "اختار الحساب والشهر."),
    s("Press Export", "اضغط «تصدير»", "PDF formal print is the default: every page carries the brought-forward balance, page totals and a verification code.", "النسخة الرسمية PDF هي الأساس: كل صفحة فيها رصيد ما قبله ومجموع الصفحة ورمز تحقق."),
    s("Sign and file it", "وقّعها واحفظها", "Check a printed copy any time from ⋯ › Verify a printed copy.", "تقدر تتحقق من أي نسخة مطبوعة من ⋯ › تحقق من نسخة مطبوعة."),
  ]),
]
export const articleBySlug = (slug: string) => ARTICLES.find((a) => a.slug === slug)

/** Most read this month (home). */
export const MOST_READ = ["send-claims", "book-followup", "seha-leave", "reset-2step", "module-off", "merge-patients"]
/** Popular searches (home). */
export const POPULAR: { label: Bi; q: Bi }[] = [
  { label: bi("Send claims", "إرسال المطالبات"), q: bi("send claims", "إرسال المطالبات") },
  { label: bi("Reset 2-step", "إعادة ضبط التحقق"), q: bi("2-step", "التحقق") },
  { label: bi("Sick leave (Seha)", "إجازة مرضية (صحة)"), q: bi("sick leave", "إجازة مرضية") },
  { label: bi("Turn off a module", "إقفال قسم"), q: bi("module", "قسم") },
  { label: bi("Merge patient files", "دمج ملفات المرضى"), q: bi("merge", "دمج") },
]

/* ------------------------------------------------------------------ Al Noor guides */

export type Block =
  | { id: string; kind: "heading"; text: Bi }
  | { id: string; kind: "steps"; items: Bi[] }
  | { id: string; kind: "picture"; caption: Bi }
  | { id: string; kind: "tip"; tone: "info" | "warning"; text: Bi }
  | { id: string; kind: "link"; label: Bi; route: string; screen: Bi }
export type BlockKind = Block["kind"]
export type Role = "reception" | "nurses" | "doctors" | "lab" | "billing" | "claims"
export const ROLES: Role[] = ["reception", "nurses", "doctors", "lab", "billing", "claims"]
export type GuideStatus = "draft" | "published" | "reviewDue"
/** Screens a guide can show on (help panel). */
export const SCREENS: { id: string; module: string; name: Bi }[] = [
  { id: "patients.new", module: "patients", name: bi("Patients › New patient", "المرضى › مريض جديد") },
  { id: "appointments.waiting", module: "appointments", name: bi("Appointments › Waiting room", "المواعيد › غرفة الانتظار") },
  { id: "lab.results", module: "lab", name: bi("Lab › Results", "المختبر › النتائج") },
  { id: "billing.claims", module: "billing", name: bi("Billing › Claims", "الفواتير › المطالبات") },
  { id: "billing.invoices", module: "billing", name: bi("Billing › Invoices", "الفواتير › الفواتير") },
  { id: "doctors.list", module: "doctors", name: bi("Doctors", "الأطباء") },
]
export type Guide = {
  id: string
  title: Bi
  short?: Bi
  summary: Bi
  blocks: Block[]
  /** "all" = every branch. */
  branches: BranchId[] | "all"
  roles: Role[]
  status: GuideStatus
  owner: string
  reviewMonths: number
  nextReview: string
  screens: string[]
  reads: number
  updated: string
  publishedSince?: string
}
export const OWNERS: Record<string, Bi> = {
  huda: bi("Huda Al-Qahtani", "هدى القحطاني"),
  khaled: bi("Dr. Khaled Mansour", "د. خالد منصور"),
  rawan: bi("Rawan Al-Saleh", "روان الصالح"),
  nora: bi("Nora Al-Fahad", "نورة الفهد"),
}
export const GUIDES: Guide[] = [
  {
    id: "walk-ins-olaya",
    title: bi("How we register walk-ins at Olaya", "طريقتنا في تسجيل المراجعين بدون موعد في العليا"),
    short: bi("Walk-ins at Olaya", "المراجعين بدون موعد في العليا"),
    summary: bi("For the front desk at Olaya. Takes 3 minutes per patient.", "لموظفين الاستقبال في العليا. تاخذ 3 دقايق لكل مريض."),
    blocks: [
      { id: "b1", kind: "heading", text: bi("At the desk", "عند الكاونتر") },
      {
        id: "b2",
        kind: "steps",
        items: [
          bi("Ask for the national ID or iqama and check it with Yakeen.", "اطلب الهوية أو الإقامة وتحقق منها بيقين."),
          bi("Open Patients › New patient and pick Quick (walk-in).", "افتح المرضى › مريض جديد واختار «سريع (بدون موعد)»."),
          bi("Book the first free slot in Waiting room and hand over the number.", "احجز أول وقت فاضي في غرفة الانتظار وعطه رقمه."),
        ],
      },
      { id: "b3", kind: "picture", caption: bi("Patients › New patient · Quick", "المرضى › مريض جديد · سريع") },
      { id: "b4", kind: "tip", tone: "warning", text: bi("Never skip the Yakeen check, even for a returning patient with a new ID.", "لا تتخطى تحقق يقين أبد، حتى لو المريض قديم وهويته جديدة.") },
      { id: "b5", kind: "link", label: bi("Open New patient", "افتح مريض جديد"), route: "/patients", screen: bi("Patients › New patient", "المرضى › مريض جديد") },
    ],
    branches: ["olaya"],
    roles: ["reception", "nurses"],
    status: "published",
    owner: "huda",
    reviewMonths: 6,
    nextReview: "2027-05-18",
    screens: ["patients.new", "appointments.waiting"],
    reads: 214,
    updated: "2026-11-18",
    publishedSince: "2026-11-18",
  },
  {
    id: "critical-values",
    title: bi("Critical lab values: who to call", "القيم الحرجة: مين نبلّغ"),
    summary: bi("Who to call, and how fast, when a result is critical.", "مين تبلّغ وبأي سرعة لما تطلع نتيجة حرجة."),
    blocks: [
      { id: "c1", kind: "heading", text: bi("When a value is critical", "لما تكون القيمة حرجة") },
      { id: "c2", kind: "steps", items: [bi("Call the ordering doctor within 30 minutes.", "اتصل بالطبيب الطالب خلال 30 دقيقة."), bi("No answer? Call the on-call doctor of the department.", "ما رد؟ اتصل بالمناوب في القسم."), bi("Log who you told and when.", "سجّل مين بلغت ومتى.")] },
    ],
    branches: "all",
    roles: ["lab", "nurses", "doctors"],
    status: "published",
    owner: "khaled",
    reviewMonths: 6,
    nextReview: "2027-04-12",
    screens: ["lab.results"],
    reads: 402,
    updated: "2026-10-12",
    publishedSince: "2026-10-12",
  },
  {
    id: "rehab-red-flags",
    title: bi("Red flags in rehab: when to stop", "علامات الخطر في التأهيل: متى توقف"),
    summary: bi("Stop the session and call the referring doctor for these signs.", "وقّف الجلسة واتصل بالطبيب المحوّل لو شفت هالعلامات."),
    blocks: [
      { id: "r1", kind: "heading", text: bi("Stop the session now", "وقّف الجلسة الحين") },
      {
        id: "r2",
        kind: "steps",
        items: [
          bi("Calf swelling and pain after surgery: a possible clot.", "تورّم وألم بالسمانة بعد العملية: احتمال جلطة."),
          bi("Chest pain or shortness of breath.", "ألم بالصدر أو ضيق نفس."),
          bi("New numbness, weakness or loss of bladder control.", "تنميل أو ضعف جديد أو فقدان التحكم بالمثانة."),
        ],
      },
      { id: "r3", kind: "tip", tone: "warning", text: bi("Call the referring doctor within minutes and log the call with Report a red flag.", "اتصل بالطبيب المحوّل خلال دقايق وسجّل الاتصال من «بلاغ علامة خطر».") },
    ],
    branches: "all",
    roles: ["nurses", "doctors"],
    status: "published",
    owner: "khaled",
    reviewMonths: 6,
    nextReview: "2027-05-19",
    screens: [],
    reads: 96,
    updated: "2026-11-19",
    publishedSince: "2026-11-19",
  },
  {
    id: "cash-count",
    title: bi("End-of-day cash count", "جرد الكاش آخر اليوم"),
    summary: bi("How reception and billing close the cash box every evening.", "كيف الاستقبال والفواتير يقفلون صندوق الكاش كل مساء."),
    blocks: [{ id: "d1", kind: "steps", items: [bi("Print the day's cash report.", "اطبع تقرير الكاش لليوم."), bi("Count the box with a colleague.", "اجرد الصندوق مع زميل."), bi("Sign the report and hand it to billing.", "وقّع التقرير وسلّمه للفواتير.")] }],
    branches: "all",
    roles: ["reception", "billing"],
    status: "published",
    owner: "rawan",
    reviewMonths: 6,
    nextReview: "2027-05-02",
    screens: ["billing.invoices"],
    reads: 168,
    updated: "2026-11-02",
    publishedSince: "2026-11-02",
  },
  {
    id: "bupa-preauth",
    title: bi("Bupa pre-auth checklist", "قائمة موافقات بوبا"),
    summary: bi("Most Bupa rejections at Al Noor are a missing pre-auth number. Check these 5 things.", "أغلب رفض بوبا عندنا بسبب رقم موافقة ناقص. تأكد من هالـ5 أشياء."),
    blocks: [
      { id: "e1", kind: "tip", tone: "info", text: bi("Most Bupa rejections at Al Noor are a missing pre-auth number.", "أغلب رفض بوبا عندنا بسبب رقم موافقة ناقص.") },
      { id: "e2", kind: "steps", items: [bi("Pre-auth number on the visit.", "رقم الموافقة على الزيارة."), bi("Diagnosis code matches the pre-auth.", "رمز التشخيص يطابق الموافقة."), bi("Class covers the service.", "الفئة تغطي الخدمة."), bi("Price matches the Bupa list.", "السعر يطابق قائمة بوبا."), bi("Sent within 30 days.", "انرسلت خلال 30 يوم.")] },
    ],
    branches: "all",
    roles: ["claims"],
    status: "reviewDue",
    owner: "rawan",
    reviewMonths: 6,
    nextReview: "2026-11-14",
    screens: ["billing.claims"],
    reads: 96,
    updated: "2026-05-14",
    publishedSince: "2026-05-14",
  },
  {
    id: "jeddah-alborg",
    title: bi("Jeddah: sending samples to Al Borg", "جدة: إرسال العينات للبرج"),
    summary: bi("Packing and handing samples to the Al Borg courier.", "تغليف العينات وتسليمها لمندوب البرج."),
    blocks: [{ id: "f1", kind: "steps", items: [bi("Label and bag each sample.", "حط ملصق وكيس لكل عينة."), bi("Fill the send-out list.", "عبّ قائمة الإرسال.")] }],
    branches: ["jeddah"],
    roles: ["lab"],
    status: "draft",
    owner: "khaled",
    reviewMonths: 6,
    nextReview: "2027-05-25",
    screens: ["lab.results"],
    reads: 0,
    updated: "2026-11-25",
  },
  {
    id: "new-doctor",
    title: bi("New doctor's first day", "أول يوم للطبيب الجديد"),
    summary: bi("Accounts, PIN, schedule and a walk around the clinic.", "الحسابات والرمز والجدول وجولة في العيادة."),
    blocks: [{ id: "g1", kind: "steps", items: [bi("Set up the account and PIN.", "جهّز الحساب والرمز."), bi("Load the schedule.", "حمّل الجدول."), bi("Show the clinic and the rooms.", "ورّه العيادة والغرف.")] }],
    branches: "all",
    roles: ["doctors"],
    status: "published",
    owner: "nora",
    reviewMonths: 12,
    nextReview: "2027-09-30",
    screens: ["doctors.list"],
    reads: 57,
    updated: "2026-09-30",
    publishedSince: "2026-09-30",
  },
]
/** The rest of Al Noor's 19 guides (Show more). */
const MORE_TITLES: [string, string, Role, GuideStatus][] = [
  ["Booking interpreters for patients", "حجز مترجم للمرضى", "reception", "published"],
  ["Filling the daily fridge log", "تعبئة سجل الثلاجة اليومي", "nurses", "published"],
  ["Who signs discharge summaries", "مين يوقّع ملخص الخروج", "doctors", "published"],
  ["Tawuniya claims: our checks", "مطالبات التعاونية: تحققاتنا", "claims", "published"],
  ["Refunds over SAR 500", "الاسترجاع فوق 500 ريال", "billing", "published"],
  ["Lab samples after 9 pm", "عينات المختبر بعد 9 مساءً", "lab", "published"],
  ["Calling no-shows back", "الاتصال بالي ما حضروا", "reception", "published"],
  ["Vaccine fridge power cut", "انقطاع كهرباء ثلاجة اللقاحات", "nurses", "reviewDue"],
  ["Malaz parking for patients", "مواقف المرضى في الملز", "reception", "published"],
  ["Sending reports to MOH", "إرسال التقارير للوزارة", "doctors", "published"],
  ["Insurance cards that won't scan", "بطاقات تأمين ما تنمسح", "reception", "reviewDue"],
  ["Night shift handover", "تسليم الشفت الليلي", "nurses", "published"],
  ["Writing a new guide", "كتابة دليل جديد", "doctors", "draft"],
]
export const MORE_GUIDES: Guide[] = MORE_TITLES.map(([en, ar, role, status], i) => ({
  id: `g-${i + 7}`,
  title: bi(en, ar),
  summary: bi(en, ar),
  blocks: [{ id: `m${i}`, kind: "heading", text: bi(en, ar) }],
  branches: "all",
  roles: [role],
  status,
  owner: ["huda", "rawan", "nora", "khaled"][i % 4],
  reviewMonths: 6,
  nextReview: "2027-03-01",
  screens: [],
  reads: status === "draft" ? 0 : 20 + ((i * 37) % 140),
  updated: `2026-${String(9 - (i % 6)).padStart(2, "0")}-${String(3 + i).padStart(2, "0")}`,
  publishedSince: status === "draft" ? undefined : "2026-06-01",
}))
export const GUIDE_FIGURES = { readThisMonth: 1284 }
export const GUIDE_REVIEW_DEFAULT = 6

/* ------------------------------------------------------------------ what's new */

export type ChangeKind = "new" | "improved" | "changed" | "fixed"
export type Change = { kind: ChangeKind; module: Bi; moduleId?: string; title: Bi; text: Bi; showMe?: string }
export type Release = { version: string; date: string; changes: Change[]; older?: boolean }
export const RELEASES: Release[] = [
  {
    version: "26.11.3",
    date: "2026-11-24",
    changes: [
      { kind: "new", module: bi("Help & support", "المساعدة والدعم"), title: bi("Help on every screen", "المساعدة في كل شاشة"), text: bi("Press ? in the top bar to see guides for the screen you're on, and ask support without leaving it.", "اضغط ؟ فوق عشان تشوف أدلة الشاشة اللي انت فيها، واسأل الدعم بدون ما تطلع منها."), showMe: "/help" },
      { kind: "improved", module: bi("Billing", "الفواتير"), moduleId: "billing", title: bi("Billing overview is easier to read", "نظرة الفواتير صارت أوضح"), text: bi("Money in now splits patients and insurers per day. Who paid, contracts and renewals each have their own card.", "الدخل صار يفصل المرضى وشركات التأمين لكل يوم، واللي دفعوا والعقود والتجديدات كل واحد له بطاقة."), showMe: "/billing" },
      { kind: "fixed", module: bi("Messages", "الرسائل"), moduleId: "messages", title: bi("Partner names match Billing", "أسماء الشركاء صارت مثل الفواتير"), text: bi("Al Borg Diagnostics and Gulf Medical show the same contracts in Messages and Billing.", "مختبرات البرج والخليج الطبي يطلعون بنفس العقود في الرسائل والفواتير.") },
      { kind: "new", module: bi("Sales · Stock", "المبيعات · المخزون"), moduleId: "sales", title: bi("Sales and stock in one place", "المبيعات والمخزون في مكان واحد"), text: bi("Sell at the counter, dispense prescriptions and keep stock and batches up to date in two new modules.", "بيع على الكاونتر واصرف الوصفات وتابع المخزون والتشغيلات من قسمين جداد."), showMe: "/sales" },
      { kind: "improved", module: bi("Everywhere", "كل مكان"), title: bi("Help is now in the collapsed sidebar", "المساعدة صارت في الشريط المختصر"), text: bi("When the sidebar is collapsed, the ? near Settings opens Help & support.", "لما يكون الشريط الجانبي مختصر، علامة ؟ جنب الإعدادات تفتح المساعدة والدعم."), showMe: "/help" },
    ],
  },
  {
    version: "26.11.2",
    date: "2026-11-17",
    changes: [
      { kind: "new", module: bi("Patients", "المرضى"), moduleId: "patients", title: bi("Act on many patients at once", "إجراء على أكثر من مريض مرة وحدة"), text: bi("Pick patients in the list to message, export, print, mark VIP or archive them together.", "حدّد مرضى من القائمة عشان ترسل لهم أو تصدّر أو تطبع أو تحطهم VIP أو تأرشفهم مرة وحدة."), showMe: "/patients" },
      { kind: "improved", module: bi("Everywhere", "كل مكان"), title: bi("Buttons are easier to see", "الأزرار صارت أوضح"), text: bi("Text buttons in cards and tables now have an outline.", "أزرار النص في البطاقات والجداول صار لها إطار.") },
    ],
  },
  {
    version: "26.11.1",
    date: "2026-11-10",
    changes: [
      { kind: "new", module: bi("Patients · Doctors", "المرضى · الأطباء"), moduleId: "patients", title: bi("Birth dates start with the year", "تاريخ الميلاد يبدأ بالسنة"), text: bi("Pick the year first, switch to Hijri, or say only the year is known.", "اختار السنة أول، أو حوّل للهجري، أو حدد إن السنة بس معروفة.") },
      { kind: "changed", module: bi("Billing", "الفواتير"), moduleId: "billing", title: bi("Staff contracts moved out of Billing", "عقود الموظفين طلعت من الفواتير"), text: bi("Contracts are now for partners and insurers. Staff contracts come back in the HR module.", "العقود صارت للشركاء وشركات التأمين بس، وعقود الموظفين بترجع في قسم الموارد البشرية.") },
    ],
  },
  {
    version: "26.10.2",
    date: "2026-10-20",
    older: true,
    changes: [
      { kind: "improved", module: bi("Billing", "الفواتير"), moduleId: "billing", title: bi("Rejected claims now show the reason", "المطالبات المرفوضة صار يطلع سببها"), text: bi("No need to open NPHIES to read why a claim was rejected.", "ما تحتاج تفتح نفيس عشان تعرف ليش انرفضت."), showMe: "/billing/claims" },
    ],
  },
]
export type RoadmapStatus = "planned" | "testing" | "exploring" | "later"
export const ROADMAP: { title: Bi; when: Bi; status: RoadmapStatus }[] = [
  { title: bi("HR module: staff contracts, leave and pay", "قسم الموارد البشرية: العقود والإجازات والرواتب"), when: bi("Early 2027", "بداية 2027"), status: "planned" },
  { title: bi("Patients book online", "حجز المرضى أونلاين"), when: bi("Testing at Malaz", "تحت التجربة في الملز"), status: "testing" },
  { title: bi("Voice notes in visit notes", "ملاحظات صوتية في ملاحظة الزيارة"), when: bi("Asked by 9 clinics", "طلبتها 9 منشآت"), status: "exploring" },
  { title: bi("Dark mode", "الوضع الليلي"), when: bi("After the HR module", "بعد قسم الموارد البشرية"), status: "later" },
]

/* ------------------------------------------------------------------ system status */

export type ServiceState = "ok" | "delays" | "down"
const days = (issues: number[]) => Array.from({ length: 30 }, (_, i) => (issues.includes(i) ? "issue" : "ok")) as ("ok" | "issue")[]
export const SERVICES: { id: string; name: Bi; usedFor: Bi; state: ServiceState; uptime: string; days: ("ok" | "issue")[]; onHome?: boolean }[] = [
  { id: "app", name: bi("Nabdi app", "تطبيق نبضي"), usedFor: bi("Everything you use every day", "كل اللي تستخدمونه يومياً"), state: "ok", uptime: "99.98%", days: days([]), onHome: true },
  { id: "nphies", name: bi("NPHIES claims", "مطالبات نفيس"), usedFor: bi("Insurance checks, pre-auth and claims", "التحقق والموافقات والمطالبات"), state: "ok", uptime: "99.71%", days: days([8]), onHome: true },
  { id: "zatca", name: bi("ZATCA · Fatoora", "زاتكا · فاتورة"), usedFor: bi("E-invoices", "الفواتير الإلكترونية"), state: "ok", uptime: "100%", days: days([]) },
  { id: "nafath", name: bi("Nafath", "نفاذ"), usedFor: bi("Sign-in and e-signatures", "الدخول والتوقيع الإلكتروني"), state: "ok", uptime: "99.94%", days: days([22]), onHome: true },
  { id: "yakeen", name: bi("Yakeen", "يقين"), usedFor: bi("ID and nationality checks", "التحقق من الهوية والجنسية"), state: "ok", uptime: "100%", days: days([]) },
  { id: "sms", name: bi("SMS · Unifonic", "الرسائل · Unifonic"), usedFor: bi("Reminders and codes", "التذكيرات ورموز الدخول"), state: "delays", uptime: "99.12%", days: days([29]), onHome: true },
  { id: "whatsapp", name: bi("WhatsApp", "واتساب"), usedFor: bi("Patient messages", "رسائل المرضى"), state: "ok", uptime: "100%", days: days([]) },
  { id: "email", name: bi("Email", "الإيميل"), usedFor: bi("Outlook and Gmail mailboxes", "صناديق Outlook و Gmail"), state: "ok", uptime: "100%", days: days([]) },
]
export type IncidentStage = "looking" | "found" | "update" | "solved"
export const INCIDENT = {
  title: bi("SMS delays", "تأخير الرسائل"),
  banner: bi("SMS messages are delayed", "الرسائل النصية فيها تأخير"),
  bannerShort: bi("SMS reminders arrive 10–15 min late. We're on it.", "رسائل التذكير توصل متأخرة 10–15 دقيقة، وقاعدين نتابعها."),
  since: "08:10",
  updatedAt: "10:20",
  updates: [
    { time: "10:20", stage: "update" as IncidentStage, text: bi("Messages arrive 10–15 min late. Reminders still go out.", "الرسائل توصل متأخرة 10–15 دقيقة، والتذكيرات للحين تطلع.") },
    { time: "09:05", stage: "found" as IncidentStage, text: bi("A queue at Unifonic for numbers in the western region.", "زحمة عند Unifonic على أرقام المنطقة الغربية.") },
    { time: "08:10", stage: "looking" as IncidentStage, text: bi("Some clinics report late SMS codes.", "بعض المنشآت بلّغت إن رموز الدخول توصل متأخرة.") },
  ],
}
export const MAINTENANCE = { date: "2026-11-28", from: "01:00", to: "03:00", effect: bi("Read only: you can look things up but not save.", "قراءة بس: تقدرون تشوفون بس ما تقدرون تحفظون.") }
export const PAST_INCIDENTS = [
  { title: bi("NPHIES didn't answer for 40 min", "نفيس ما رد 40 دقيقة"), date: "2026-11-17" },
  { title: bi("Nafath sign-in was slow", "الدخول بنفاذ كان بطيء"), date: "2026-11-03" },
]

/* ------------------------------------------------------------------ support requests */

export type ReqType = "problem" | "howto" | "idea"
export type Priority = "low" | "normal" | "high" | "urgent"
export type ReqStatus = "waiting" | "inProgress" | "planned" | "solved"
export type Msg = { from: "staff" | "support" | "system"; name?: Bi; role?: Bi; initials?: string; at: string; text: Bi; files?: string[] }
export type SupportRequest = {
  id: string
  subject: Bi
  type: ReqType
  area: Bi
  /** Module the request is about (Ask support pre-fills it). */
  module: string
  branch: BranchId | "all"
  priority: Priority
  status: ReqStatus
  openedBy: Bi
  openedAt: string
  updated: string
  assignee?: Bi
  firstReply?: string
  messages: Msg[]
  tech?: { screen: Bi; release: string; browser: Bi; lastError?: Bi }
  rating?: number
}
const RAWAN = bi("Rawan Al-Saleh", "روان الصالح")
const TURKI = bi("Turki Al-Mutlaq", "تركي المطلق")
const SUPPORT = bi("Nabdi support", "دعم نبضي")
const CLAIMS_TEAM = bi("Claims · Al Noor", "المطالبات · مجمع النور")
export const REQUESTS: SupportRequest[] = [
  {
    id: "SR-2611-0231",
    subject: bi("Bupa claims stay “Sent” since Thursday", "مطالبات بوبا واقفة على «انرسلت» من الخميس"),
    type: "problem",
    area: bi("Billing › Claims", "الفواتير › المطالبات"),
    module: "billing",
    branch: "all",
    priority: "high",
    status: "waiting",
    openedBy: RAWAN,
    openedAt: "2026-11-22T09:12",
    updated: "2026-11-25T09:30",
    assignee: TURKI,
    firstReply: "1:51",
    messages: [
      { from: "staff", name: RAWAN, role: CLAIMS_TEAM, initials: "RS", at: "2026-11-22T09:12", text: bi("The Bupa claims we sent on Thursday still say “Sent”. 38 claims, SAR 41,260 in total.", "مطالبات بوبا اللي أرسلناها الخميس للحين مكتوب عليها «انرسلت». 38 مطالبة، مجموعها 41,260 ر.س."), files: ["claims-sent.png"] },
      { from: "system", at: "2026-11-22T09:12", text: bi("High priority · first reply within 4 hours", "أولوية عالية · أول رد خلال 4 ساعات") },
      { from: "support", name: TURKI, role: SUPPORT, at: "2026-11-22T11:03", text: bi("Thanks Rawan. NPHIES received the batch but Bupa hasn't answered yet. Could you send the batch number from Billing › Claims?", "شكراً روان. نفيس استلم الدفعة بس بوبا ما ردّت للحين. ممكن ترسلين رقم الدفعة من الفواتير › المطالبات؟") },
      { from: "staff", name: RAWAN, role: CLAIMS_TEAM, initials: "RS", at: "2026-11-22T11:40", text: bi("It's BAT-2611-019.", "رقمها BAT-2611-019") },
      { from: "support", name: TURKI, role: SUPPORT, at: "2026-11-25T09:30", text: bi("Bupa answered: 31 claims are accepted. 7 were rejected for a missing pre-auth number. Can you add the numbers and send those 7 again? We'll keep this open until they're through.", "بوبا ردّت: 31 مطالبة انقبلت، و7 انرفضت لأن رقم الموافقة ناقص. ممكن تضيفين الأرقام وترسلين الـ7 من جديد؟ بنخلي الطلب مفتوح لين تمشي.") },
    ],
    tech: { screen: bi("Billing › Claims", "الفواتير › المطالبات"), release: "26.11.3", browser: bi("Chrome on Windows", "Chrome على Windows"), lastError: bi("NPHIES timeout at 09:02", "نفيس ما رد الساعة 09:02") },
  },
  {
    id: "SR-2611-0219",
    subject: bi("SMS reminders arrive late at Jeddah", "التذكيرات توصل متأخرة في جدة"),
    type: "problem",
    area: bi("Messages", "الرسائل"),
    module: "messages",
    branch: "jeddah",
    priority: "normal",
    status: "inProgress",
    openedBy: bi("Nora Al-Fahad", "نورة الفهد"),
    openedAt: "2026-11-24T10:05",
    updated: "2026-11-24T16:20",
    assignee: TURKI,
    firstReply: "2:40",
    messages: [
      { from: "staff", name: bi("Nora Al-Fahad", "نورة الفهد"), role: bi("Reception · Jeddah", "الاستقبال · جدة"), initials: "NF", at: "2026-11-24T10:05", text: bi("Patients at Jeddah get their reminder after the visit time.", "مرضى جدة يوصلهم التذكير بعد وقت الموعد.") },
      { from: "support", name: TURKI, role: SUPPORT, at: "2026-11-24T12:45", text: bi("We see a queue at Unifonic for western-region numbers. Following it on the status page.", "نشوف زحمة عند Unifonic على أرقام المنطقة الغربية، ونتابعها في صفحة الحالة.") },
    ],
  },
  {
    id: "SR-2611-0188",
    subject: bi("Add a “referred by” field to new patients", "إضافة حقل «محوّل من» للمريض الجديد"),
    type: "idea",
    area: bi("Patients", "المرضى"),
    module: "patients",
    branch: "all",
    priority: "low",
    status: "planned",
    openedBy: bi("Dr. Khaled Mansour", "د. خالد منصور"),
    openedAt: "2026-11-08T13:00",
    updated: "2026-11-12T09:00",
    messages: [
      { from: "staff", name: bi("Dr. Khaled Mansour", "د. خالد منصور"), role: bi("Medical director · Al Noor", "المدير الطبي · مجمع النور"), initials: "KM", at: "2026-11-08T13:00", text: bi("We'd like to know which doctor or company referred a new patient.", "نبي نعرف مين الطبيب أو الشركة اللي حوّلت المريض الجديد.") },
      { from: "support", name: TURKI, role: SUPPORT, at: "2026-11-12T09:00", text: bi("Good idea. It's planned for a release in December.", "فكرة حلوة، ومخطط لها في إصدار ديسمبر.") },
    ],
  },
  {
    id: "SR-2610-0142",
    subject: bi("Label printer cuts lab barcodes", "طابعة الملصقات تقص باركود المختبر"),
    type: "problem",
    area: bi("Lab", "المختبر"),
    module: "lab",
    branch: "olaya",
    priority: "normal",
    status: "solved",
    openedBy: bi("Majed Al-Sahli", "ماجد السهلي"),
    openedAt: "2026-11-05T08:30",
    updated: "2026-11-09T10:00",
    messages: [{ from: "staff", name: bi("Majed Al-Sahli", "ماجد السهلي"), role: bi("Lab · Olaya", "المختبر · العليا"), initials: "MS", at: "2026-11-05T08:30", text: bi("The new label printer cuts the barcode in half.", "طابعة الملصقات الجديدة تقص الباركود بالنص.") }],
    rating: 4,
  },
  {
    id: "SR-2610-0127",
    subject: bi("Can't sign visit notes with my PIN", "ما أقدر أوقّع الملاحظات برمزي"),
    type: "problem",
    area: bi("Medical records", "الملفات الطبية"),
    module: "records",
    branch: "malaz",
    priority: "urgent",
    status: "solved",
    openedBy: bi("Dr. Sami Al-Otaibi", "د. سامي العتيبي"),
    openedAt: "2026-11-02T07:40",
    updated: "2026-11-02T08:15",
    messages: [{ from: "staff", name: bi("Dr. Sami Al-Otaibi", "د. سامي العتيبي"), role: bi("Cardiology · Malaz", "القلب · الملز"), initials: "SO", at: "2026-11-02T07:40", text: bi("My PIN is refused when I sign.", "رمزي ينرفض لما أوقّع.") }],
    rating: 4,
  },
]
/** Al Noor's other 36 requests (Show more). */
export const MORE_REQUESTS: SupportRequest[] = Array.from({ length: 36 }, (_, i) => {
  const mods: [string, Bi][] = [
    ["patients", bi("Patients", "المرضى")],
    ["appointments", bi("Appointments", "المواعيد")],
    ["billing", bi("Billing", "الفواتير")],
    ["lab", bi("Lab", "المختبر")],
    ["reports", bi("Reports", "التقارير")],
  ]
  const [module, area] = mods[i % 5]
  const subjects: Bi[] = [
    bi("Export cuts Arabic names", "التصدير يقص الأسماء العربية"),
    bi("How do I move a whole day?", "كيف أنقل يوم كامل؟"),
    bi("Invoice shows the wrong VAT number", "الفاتورة تطلع رقم ضريبي غلط"),
    bi("Result PDF has no logo", "ملف النتيجة بدون شعار"),
    bi("Report totals don't match Billing", "مجاميع التقرير ما تطابق الفواتير"),
  ]
  const d = 30 - Math.floor(i / 2)
  const month = d > 0 ? "10" : "09"
  const day = String(d > 0 ? d : 28 + d).padStart(2, "0")
  return {
    id: `SR-26${month}-${String(120 - i).padStart(4, "0")}`,
    subject: subjects[i % 5],
    type: i % 7 === 0 ? "howto" : "problem",
    area,
    module,
    branch: "all",
    priority: i % 9 === 0 ? "high" : "normal",
    status: "solved",
    openedBy: [RAWAN, bi("Nora Al-Fahad", "نورة الفهد"), bi("Majed Al-Sahli", "ماجد السهلي")][i % 3],
    openedAt: `2026-${month}-${day}T10:00`,
    updated: `2026-${month}-${day}T15:00`,
    messages: [],
    rating: 4,
  } satisfies SupportRequest
})
export const REQUEST_FIGURES = { firstReply: "1 h 52 min", firstReplyAr: "1 س 52 د", solvedThisMonth: 9 }
export const NEXT_REQUEST = 236
export const REPLY_TARGET: Record<Priority, Bi> = {
  urgent: bi("30 min · any time", "30 دقيقة · بأي وقت"),
  high: bi("4 hours", "4 ساعات"),
  normal: bi("1 working day", "يوم عمل"),
  low: bi("3 working days", "3 أيام عمل"),
}

/* ------------------------------------------------------------------ help panel (per screen) */

/** What the help panel shows on each module ("<Page> · Help panel" sections). */
export const PANEL: Record<string, { articles: string[]; guide?: string; news?: Bi }> = {
  dashboard: { articles: ["home-numbers", "switch-branch", "find-patient"], news: bi("Help on every screen", "المساعدة في كل شاشة") },
  patients: { articles: ["register-patient", "bulk-patients", "merge-patients"], guide: "walk-ins-olaya", news: bi("Act on many patients at once", "إجراء على أكثر من مريض مرة وحدة") },
  appointments: { articles: ["book-followup", "move-bookings", "waiting-room"], guide: "walk-ins-olaya" },
  eyesdental: { articles: ["dental-chart", "eye-simulator", "dental-codes"] },
  clinics: { articles: ["pause-clinic", "service-prices", "add-room"] },
  doctors: { articles: ["leave-cover", "renew-credential", "doctor-hours"] },
  lab: { articles: ["receive-samples", "critical-value", "release-results"], guide: "critical-values" },
  imaging: { articles: ["start-scan", "critical-finding", "sign-report"], news: bi("Imaging is here", "الأشعة وصلت") },
  physiotherapy: { articles: ["physio-session-note", "physio-red-flag", "physio-progress-report"], guide: "rehab-red-flags" },
  homeCare: { articles: ["hc-assign", "hc-send-link", "hc-reorder"], news: bi("Home care is here", "الرعاية المنزلية وصلت") },
  pharmacy: { articles: ["ph-sell-counter", "ph-receive-batch", "ph-write-off"], news: bi("Do it step by step in Pharmacy", "سوّها خطوة بخطوة في الصيدلية") },
  billing: { articles: ["send-claims", "fix-rejected", "why-rejects"], guide: "bupa-preauth", news: bi("Billing overview is easier to read", "نظرة الفواتير صارت أوضح") },
  records: { articles: ["sign-note", "seha-leave", "release-copy"] },
  reports: { articles: ["build-report", "schedule-report", "moh-return"] },
  messages: { articles: ["connect-mail", "whatsapp", "shared-mailbox"], news: bi("SMS reminders are delayed today", "رسائل التذكير متأخرة اليوم") },
  settings: { articles: ["reset-2step", "module-off", "invite-user"] },
  stock: { articles: ["receive-delivery", "move-stock", "stock-count"], news: bi("Sales and stock are here", "المبيعات والمخزون وصلت") },
  sales: { articles: ["sell-counter", "dispense-rx", "refill-plan"], news: bi("Sales and stock are here", "المبيعات والمخزون وصلت") },
  treasury: { articles: ["hand-over-drawer", "open-shift", "approve-discount", "print-ledger"], news: bi("Treasury is here", "الخزينة وصلت") },
  help: { articles: ["home-numbers", "find-patient", "switch-branch"] },
}
/** Request areas (New request › Where), one per module. */
export const AREAS: { module: string; name: Bi }[] = [
  { module: "dashboard", name: bi("Home", "الرئيسية") },
  { module: "patients", name: bi("Patients", "المرضى") },
  { module: "appointments", name: bi("Appointments", "المواعيد") },
  { module: "doctors", name: bi("Doctors", "الأطباء") },
  { module: "clinics", name: bi("Clinics", "العيادات") },
  { module: "records", name: bi("Medical records", "الملفات الطبية") },
  { module: "lab", name: bi("Lab", "المختبر") },
  { module: "imaging", name: bi("Imaging", "الأشعة") },
  { module: "physiotherapy", name: bi("Physiotherapy", "العلاج الطبيعي") },
  { module: "homeCare", name: bi("Home care", "الرعاية المنزلية") },
  { module: "billing", name: bi("Billing › Claims", "الفواتير › المطالبات") },
  { module: "sales", name: bi("Sales", "المبيعات") },
  { module: "pharmacy", name: bi("Pharmacy", "الصيدلية") },
  { module: "treasury", name: bi("Treasury", "الخزينة") },
  { module: "stock", name: bi("Stock", "المخزون") },
  { module: "reports", name: bi("Reports", "التقارير") },
  { module: "messages", name: bi("Messages", "الرسائل") },
  { module: "settings", name: bi("Settings", "الإعدادات") },
  { module: "eyesdental", name: bi("Eyes and dental", "العيون والأسنان") },
]
export const VIEWER = { first: bi("Khaled", "خالد"), email: "khaled.mansour@alnoor.sa", roles: bi("Medical director · admin", "المدير الطبي · مشرف") }
