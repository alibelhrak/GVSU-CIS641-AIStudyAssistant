/**
 * Tells a student by email (and push notification, if they turned it on) that a classmate
 * shared a note page with them or added them to a study group.
 * Written in the invited student's own language. Sending never blocks or breaks the invite:
 * errors are only logged.
 */
import { config } from '../config.js';
import { User } from '../models/index.js';
import { sendMail } from './mailer.js';
import { sendPush } from './reminders.js';
import { dirOf, LOCALES } from '../i18n.js';
import { calendarLinks, meetingIcs } from './calendar.js';
import { inbox } from './notify.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fill = (s, v) => Object.entries(v).reduce((out, [k, x]) => out.replaceAll(`{${k}}`, String(x)), s);

const T = {
  hi: { en: 'Hi {name},', fr: 'Bonjour {name},', es: 'Hola, {name}:', ar: 'مرحبًا {name}،', zh: '{name}，你好：', hi: 'नमस्ते {name},' },
  pageSubject: {
    en: '{from} shared "{title}" with you',
    fr: '{from} a partagé « {title} » avec vous',
    es: '{from} compartió «{title}» contigo',
    ar: 'شارك {from} «{title}» معك',
    zh: '{from} 与你共享了“{title}”',
    hi: '{from} ने "{title}" आपके साथ साझा किया',
  },
  pageEdit: {
    en: '{from} shared a note page with you on StudyPilot. You can edit it, and everyone on the page sees changes as they are typed.',
    fr: '{from} a partagé une page de notes avec vous sur StudyPilot. Vous pouvez la modifier, et chacun voit les changements pendant la saisie.',
    es: '{from} compartió una página de notas contigo en StudyPilot. Puedes editarla y todos ven los cambios mientras se escriben.',
    ar: 'شارك {from} صفحة ملاحظات معك على StudyPilot. يمكنك تعديلها، ويرى الجميع التغييرات أثناء كتابتها.',
    zh: '{from} 在 StudyPilot 上与你共享了一个笔记页面。你可以编辑，所有人都能实时看到更改。',
    hi: '{from} ने StudyPilot पर आपके साथ एक नोट पेज साझा किया है। आप इसे संपादित कर सकते हैं, और सभी बदलाव टाइप होते ही देखते हैं।',
  },
  pageView: {
    en: '{from} shared a note page with you on StudyPilot. You can read it.',
    fr: '{from} a partagé une page de notes avec vous sur StudyPilot. Vous pouvez la consulter.',
    es: '{from} compartió una página de notas contigo en StudyPilot. Puedes leerla.',
    ar: 'شارك {from} صفحة ملاحظات معك على StudyPilot. يمكنك قراءتها.',
    zh: '{from} 在 StudyPilot 上与你共享了一个笔记页面。你可以查看。',
    hi: '{from} ने StudyPilot पर आपके साथ एक नोट पेज साझा किया है। आप इसे पढ़ सकते हैं।',
  },
  pageWhere: {
    en: 'You will also find it in Notes, under "Shared with me".',
    fr: 'Vous la trouverez aussi dans Notes, sous « Partagé avec moi ».',
    es: 'También la encontrarás en Notas, en «Compartido conmigo».',
    ar: 'ستجدها أيضًا في الملاحظات، تحت «تمت مشاركتها معي».',
    zh: '你也可以在“笔记”的“与我共享”中找到它。',
    hi: 'यह आपको नोट्स में "मेरे साथ साझा" में भी मिलेगा।',
  },
  pageButton: { en: 'Open the page', fr: 'Ouvrir la page', es: 'Abrir la página', ar: 'فتح الصفحة', zh: '打开页面', hi: 'पेज खोलें' },
  groupSubject: {
    en: '{from} added you to the study group "{title}"',
    fr: '{from} vous a ajouté au groupe d’étude « {title} »',
    es: '{from} te añadió al grupo de estudio «{title}»',
    ar: 'أضافك {from} إلى مجموعة الدراسة «{title}»',
    zh: '{from} 把你加入了学习小组“{title}”',
    hi: '{from} ने आपको स्टडी ग्रुप "{title}" में जोड़ा',
  },
  groupBody: {
    en: '{from} added you to a study group on StudyPilot. The group shares deadlines, note pages you edit together, and a group chat.',
    fr: '{from} vous a ajouté à un groupe d’étude sur StudyPilot. Le groupe partage des échéances, des pages de notes modifiées ensemble et une discussion.',
    es: '{from} te añadió a un grupo de estudio en StudyPilot. El grupo comparte fechas límite, páginas de notas que editáis juntos y un chat.',
    ar: 'أضافك {from} إلى مجموعة دراسة على StudyPilot. تتشارك المجموعة المواعيد النهائية وصفحات ملاحظات تعدّلونها معًا ودردشة جماعية.',
    zh: '{from} 在 StudyPilot 上把你加入了一个学习小组。小组共享截止日期、共同编辑的笔记页面和小组聊天。',
    hi: '{from} ने आपको StudyPilot पर एक स्टडी ग्रुप में जोड़ा है। ग्रुप समय-सीमाएँ, साथ में संपादित नोट पेज और ग्रुप चैट साझा करता है।',
  },
  inviteSubject: {
    en: '{from} invited you to the study group "{title}"',
    fr: '{from} vous invite dans le groupe d’étude « {title} »',
    es: '{from} te invitó al grupo de estudio «{title}»',
    ar: 'دعاك {from} إلى مجموعة الدراسة «{title}»',
    zh: '{from} 邀请你加入学习小组“{title}”',
    hi: '{from} ने आपको स्टडी ग्रुप "{title}" में आमंत्रित किया',
  },
  inviteBody: {
    en: '{from} invited you to join a study group on StudyPilot. A group shares deadlines, note pages you edit together, and a group chat. You join only if you accept; you can also decline.',
    fr: '{from} vous invite à rejoindre un groupe d’étude sur StudyPilot. Un groupe partage des échéances, des pages de notes modifiées ensemble et une discussion. Vous ne le rejoignez que si vous acceptez ; vous pouvez aussi refuser.',
    es: '{from} te invitó a unirte a un grupo de estudio en StudyPilot. Un grupo comparte fechas límite, páginas de notas que editáis juntos y un chat. Solo te unes si aceptas; también puedes rechazarla.',
    ar: 'دعاك {from} للانضمام إلى مجموعة دراسة على StudyPilot. تتشارك المجموعة المواعيد النهائية وصفحات ملاحظات تعدّلونها معًا ودردشة جماعية. لن تنضم إلا إذا قبلت، ويمكنك أيضًا الرفض.',
    zh: '{from} 邀请你加入 StudyPilot 上的学习小组。小组共享截止日期、共同编辑的笔记页面和小组聊天。只有你接受后才会加入，你也可以拒绝。',
    hi: '{from} ने आपको StudyPilot पर एक स्टडी ग्रुप में शामिल होने के लिए आमंत्रित किया है। ग्रुप समय-सीमाएँ, साथ में संपादित नोट पेज और ग्रुप चैट साझा करता है। आप तभी जुड़ेंगे जब आप स्वीकार करेंगे; आप मना भी कर सकते हैं।',
  },
  inviteButton: { en: 'Accept or decline', fr: 'Accepter ou refuser', es: 'Aceptar o rechazar', ar: 'قبول أو رفض', zh: '接受或拒绝', hi: 'स्वीकार या अस्वीकार करें' },
  inviteAccepted: { en: '{from} joined "{title}"', fr: '{from} a rejoint « {title} »', es: '{from} se unió a «{title}»', ar: 'انضم {from} إلى «{title}»', zh: '{from} 加入了“{title}”', hi: '{from} "{title}" में शामिल हुए' },
  inviteDeclined: { en: '{from} declined the invitation to "{title}"', fr: '{from} a refusé l’invitation à « {title} »', es: '{from} rechazó la invitación a «{title}»', ar: 'رفض {from} الدعوة إلى «{title}»', zh: '{from} 拒绝了加入“{title}”的邀请', hi: '{from} ने "{title}" का आमंत्रण अस्वीकार किया' },
  groupButton: { en: 'Open the group', fr: 'Ouvrir le groupe', es: 'Abrir el grupo', ar: 'فتح المجموعة', zh: '打开小组', hi: 'ग्रुप खोलें' },
  why: {
    en: 'You got this email because {from} invited your StudyPilot account. If you don\'t want to work with them, you can leave the page or group in the app.',
    fr: 'Vous recevez cet e-mail car {from} a invité votre compte StudyPilot. Si vous ne souhaitez pas collaborer, vous pouvez quitter la page ou le groupe dans l’application.',
    es: 'Recibes este correo porque {from} invitó a tu cuenta de StudyPilot. Si no quieres colaborar, puedes salir de la página o del grupo en la aplicación.',
    ar: 'وصلك هذا البريد لأن {from} دعا حسابك في StudyPilot. إن لم ترغب في التعاون، يمكنك مغادرة الصفحة أو المجموعة من التطبيق.',
    zh: '你收到这封邮件是因为 {from} 邀请了你的 StudyPilot 账号。如果不想参与，可以在应用中退出该页面或小组。',
    hi: 'आपको यह ईमेल इसलिए मिला क्योंकि {from} ने आपके StudyPilot खाते को आमंत्रित किया। अगर आप साथ काम नहीं करना चाहते, तो ऐप में पेज या ग्रुप छोड़ सकते हैं।',
  },
  mentionSubject: {
    en: '{from} mentioned you in "{title}"', fr: '{from} vous a mentionné dans « {title} »', es: '{from} te mencionó en «{title}»',
    ar: 'أشار إليك {from} في «{title}»', zh: '{from} 在“{title}”中提到了你', hi: '{from} ने "{title}" में आपका ज़िक्र किया',
  },
  mentionBody: {
    en: '{from} mentioned you on a shared page in StudyPilot.', fr: '{from} vous a mentionné sur une page partagée dans StudyPilot.',
    es: '{from} te mencionó en una página compartida de StudyPilot.', ar: 'أشار إليك {from} في صفحة مشتركة على StudyPilot.',
    zh: '{from} 在 StudyPilot 的共享页面中提到了你。', hi: '{from} ने StudyPilot के एक साझा पेज पर आपका ज़िक्र किया।',
  },
  mentionWhy: {
    en: 'You got this email because someone @mentioned you on a page you can open.', fr: 'Vous recevez cet e-mail car quelqu’un vous a @mentionné sur une page à laquelle vous avez accès.',
    es: 'Recibes este correo porque alguien te @mencionó en una página a la que tienes acceso.', ar: 'وصلك هذا البريد لأن أحدهم أشار إليك (@) في صفحة يمكنك فتحها.',
    zh: '你收到这封邮件是因为有人在你可以打开的页面中 @ 了你。', hi: 'आपको यह ईमेल इसलिए मिला क्योंकि किसी ने ऐसे पेज पर आपका @ज़िक्र किया जिसे आप खोल सकते हैं।',
  },
  meetNowSubject: {
    en: '{from} started a meeting in "{group}"', fr: '{from} a lancé une réunion dans « {group} »', es: '{from} inició una reunión en «{group}»',
    ar: 'بدأ {from} اجتماعًا في «{group}»', zh: '{from} 在“{group}”中发起了会议', hi: '{from} ने "{group}" में मीटिंग शुरू की',
  },
  meetLaterSubject: {
    en: 'Meeting in "{group}": {topic}, {when}', fr: 'Réunion dans « {group} » : {topic}, {when}', es: 'Reunión en «{group}»: {topic}, {when}',
    ar: 'اجتماع في «{group}»: {topic}، {when}', zh: '“{group}”会议：{topic}，{when}', hi: '"{group}" में मीटिंग: {topic}, {when}',
  },
  meetNowBody: {
    en: '{from} started a video meeting for your study group. Join now:', fr: '{from} a lancé une réunion vidéo pour votre groupe d’étude. Rejoignez-la maintenant :',
    es: '{from} inició una videollamada para tu grupo de estudio. Únete ahora:', ar: 'بدأ {from} اجتماع فيديو لمجموعة الدراسة. انضم الآن:',
    zh: '{from} 为你的学习小组发起了视频会议。立即加入：', hi: '{from} ने आपके स्टडी ग्रुप के लिए वीडियो मीटिंग शुरू की है। अभी जुड़ें:',
  },
  meetLaterBody: {
    en: '{from} scheduled a video meeting for your study group.', fr: '{from} a programmé une réunion vidéo pour votre groupe d’étude.',
    es: '{from} programó una videollamada para tu grupo de estudio.', ar: 'حدّد {from} موعد اجتماع فيديو لمجموعة الدراسة.',
    zh: '{from} 为你的学习小组安排了视频会议。', hi: '{from} ने आपके स्टडी ग्रुप के लिए वीडियो मीटिंग तय की है।',
  },
  meetWhen: { en: 'When: {when} ({minutes} min)', fr: 'Quand : {when} ({minutes} min)', es: 'Cuándo: {when} ({minutes} min)', ar: 'الموعد: {when} ({minutes} دقيقة)', zh: '时间：{when}（{minutes} 分钟）', hi: 'कब: {when} ({minutes} मिनट)' },
  meetPass: { en: 'Passcode: {code}', fr: 'Code secret : {code}', es: 'Código de acceso: {code}', ar: 'رمز المرور: {code}', zh: '密码：{code}', hi: 'पासकोड: {code}' },
  meetYouBody: {
    en: 'You scheduled a video meeting for your study group. The group was told by email.', fr: 'Vous avez programmé une réunion vidéo pour votre groupe d’étude. Le groupe a été prévenu par e-mail.',
    es: 'Programaste una videollamada para tu grupo de estudio. El grupo recibió un correo.', ar: 'حدّدت اجتماع فيديو لمجموعة الدراسة. تم إبلاغ المجموعة بالبريد.',
    zh: '你为学习小组安排了视频会议，已通过邮件通知小组。', hi: 'आपने अपने स्टडी ग्रुप के लिए वीडियो मीटिंग तय की है। ग्रुप को ईमेल से बताया गया।',
  },
  meetCal: {
    en: 'Add to your calendar:', fr: 'Ajouter à votre agenda :', es: 'Añadir a tu calendario:', ar: 'أضِف إلى تقويمك:', zh: '添加到日历：', hi: 'अपने कैलेंडर में जोड़ें:',
  },
  meetCalFile: {
    en: 'The invitation (invite.ics) is attached: open it to add the meeting to Outlook, Apple Calendar or any calendar app.',
    fr: 'L’invitation (invite.ics) est jointe : ouvrez-la pour ajouter la réunion à Outlook, Calendrier Apple ou toute autre application d’agenda.',
    es: 'La invitación (invite.ics) va adjunta: ábrela para añadir la reunión a Outlook, Calendario de Apple o cualquier app de calendario.',
    ar: 'الدعوة (invite.ics) مرفقة: افتحها لإضافة الاجتماع إلى Outlook أو تقويم Apple أو أي تطبيق تقويم.',
    zh: '已附上邀请（invite.ics）：打开即可将会议添加到 Outlook、Apple 日历或其他日历应用。',
    hi: 'निमंत्रण (invite.ics) संलग्न है: मीटिंग को Outlook, Apple Calendar या किसी भी कैलेंडर ऐप में जोड़ने के लिए इसे खोलें।',
  },
  meetCancelSubject: {
    en: 'Cancelled: {topic} ({group}), {when}', fr: 'Annulée : {topic} ({group}), {when}', es: 'Cancelada: {topic} ({group}), {when}',
    ar: 'أُلغي: {topic} ({group})، {when}', zh: '已取消：{topic}（{group}），{when}', hi: 'रद्द: {topic} ({group}), {when}',
  },
  meetCancelBody: {
    en: '{from} cancelled this study group meeting. If it is in your calendar, it is removed (or you can delete it).',
    fr: '{from} a annulé cette réunion du groupe d’étude. Si elle est dans votre agenda, elle en est retirée (ou vous pouvez la supprimer).',
    es: '{from} canceló esta reunión del grupo de estudio. Si está en tu calendario, se quita (o puedes borrarla).',
    ar: 'ألغى {from} اجتماع مجموعة الدراسة هذا. إن كان في تقويمك فستتم إزالته (أو يمكنك حذفه).',
    zh: '{from} 取消了这次学习小组会议。如果它在你的日历中，会被移除（你也可以手动删除）。',
    hi: '{from} ने स्टडी ग्रुप की यह मीटिंग रद्द कर दी। अगर यह आपके कैलेंडर में है, तो हटा दी जाएगी (या आप इसे हटा सकते हैं)।',
  },
  meetButton: { en: 'Join the meeting', fr: 'Rejoindre la réunion', es: 'Unirse a la reunión', ar: 'الانضمام إلى الاجتماع', zh: '加入会议', hi: 'मीटिंग से जुड़ें' },
  meetWhy: {
    en: 'You got this email because you are a member of the study group "{group}" on StudyPilot. Leave the group to stop these emails.',
    fr: 'Vous recevez cet e-mail car vous êtes membre du groupe d’étude « {group} » sur StudyPilot. Quittez le groupe pour ne plus les recevoir.',
    es: 'Recibes este correo porque eres miembro del grupo de estudio «{group}» en StudyPilot. Sal del grupo para dejar de recibirlos.',
    ar: 'وصلك هذا البريد لأنك عضو في مجموعة الدراسة «{group}» على StudyPilot. غادر المجموعة لإيقاف هذه الرسائل.',
    zh: '你收到这封邮件是因为你是 StudyPilot 学习小组“{group}”的成员。退出小组即可停止接收。',
    hi: 'आपको यह ईमेल इसलिए मिला क्योंकि आप StudyPilot पर स्टडी ग्रुप "{group}" के सदस्य हैं। ये ईमेल रोकने के लिए ग्रुप छोड़ दें।',
  },
  untitled: { en: 'Untitled', fr: 'Sans titre', es: 'Sin título', ar: 'بلا عنوان', zh: '无标题', hi: 'बिना शीर्षक' },
};
T.dmSubject = {
  en: '{from} sent you a message on StudyPilot',
  fr: '{from} vous a envoyé un message sur StudyPilot',
  es: '{from} te envió un mensaje en StudyPilot',
  ar: 'أرسل لك {from} رسالة على StudyPilot',
  zh: '{from} 在 StudyPilot 上给你发了一条消息',
  hi: '{from} ने आपको StudyPilot पर एक संदेश भेजा',
};
T.dmBody = {
  en: 'You aren\'t contacts yet, so it is waiting in your Message requests. Reply or accept to chat; they won\'t know you have read it until you do.',
  fr: 'Vous n’êtes pas encore contacts : le message attend dans vos Demandes de message. Répondez ou acceptez pour discuter ; la personne ne saura pas que vous l’avez lu avant.',
  es: 'Aún no son contactos, así que espera en tus Solicitudes de mensajes. Responde o acepta para chatear; no sabrán que lo leíste hasta entonces.',
  ar: 'لستما جهتي اتصال بعد، لذا الرسالة في طلبات الرسائل. رُدّ أو اقبل للدردشة؛ لن يعرف المرسل أنك قرأتها قبل ذلك.',
  zh: '你们还不是联系人，所以这条消息在“消息请求”中等待。回复或接受后即可聊天；在此之前对方不会知道你已读。',
  hi: 'आप अभी संपर्क नहीं हैं, इसलिए यह संदेश अनुरोधों में इंतज़ार कर रहा है। चैट करने के लिए जवाब दें या स्वीकार करें; तब तक उन्हें पता नहीं चलेगा कि आपने पढ़ लिया।',
};
T.dmButton = { en: 'Open the message', fr: 'Ouvrir le message', es: 'Abrir el mensaje', ar: 'افتح الرسالة', zh: '打开消息', hi: 'संदेश खोलें' };
T.dmWhy = {
  en: 'You got this email because {from} messaged you on StudyPilot. If you don\'t want messages from them, delete the request or block them.',
  fr: 'Vous recevez cet e-mail car {from} vous a écrit sur StudyPilot. Si vous ne voulez pas de ses messages, supprimez la demande ou bloquez cette personne.',
  es: 'Recibes este correo porque {from} te escribió en StudyPilot. Si no quieres sus mensajes, elimina la solicitud o bloquéale.',
  ar: 'وصلك هذا البريد لأن {from} راسلك على StudyPilot. إن لم ترغب في رسائله، احذف الطلب أو احظره.',
  zh: '你收到这封邮件是因为 {from} 在 StudyPilot 上给你发了消息。如果不想收到对方的消息，可以删除请求或屏蔽对方。',
  hi: 'आपको यह ईमेल इसलिए मिला क्योंकि {from} ने आपको StudyPilot पर संदेश भेजा। अगर आप उनके संदेश नहीं चाहते, तो अनुरोध हटाएँ या उन्हें ब्लॉक करें।',
};
T.contactSubject = {
  en: '{from} wants to add you on StudyPilot',
  fr: '{from} veut vous ajouter sur StudyPilot',
  es: '{from} quiere agregarte en StudyPilot',
  ar: 'يريد {from} إضافتك على StudyPilot',
  zh: '{from} 想在 StudyPilot 上添加你',
  hi: '{from} आपको StudyPilot पर जोड़ना चाहते हैं',
};
T.contactBody = {
  en: 'When you accept, you become contacts: you can see each other\'s email and invite each other to study groups.',
  fr: 'Si vous acceptez, vous devenez contacts : vous voyez l’e-mail de l’autre et pouvez vous inviter dans des groupes d’étude.',
  es: 'Si aceptas, serán contactos: podrán ver el correo del otro e invitarse a grupos de estudio.',
  ar: 'عند القبول تصبحان جهتي اتصال: يرى كل منكما بريد الآخر ويمكنكما دعوة بعضكما إلى مجموعات الدراسة.',
  zh: '接受后你们将成为联系人：可以看到彼此的邮箱，并互相邀请加入学习小组。',
  hi: 'स्वीकार करने पर आप संपर्क बन जाएंगे: एक-दूसरे का ईमेल देख सकेंगे और स्टडी ग्रुप में आमंत्रित कर सकेंगे।',
};
T.contactWhy = {
  en: 'You got this email because {from} sent you a contact request on StudyPilot. If you don\'t know them, decline it or block them on their profile.',
  fr: 'Vous recevez cet e-mail car {from} vous a envoyé une demande de contact sur StudyPilot. Si vous ne le connaissez pas, refusez-la ou bloquez cette personne depuis son profil.',
  es: 'Recibes este correo porque {from} te envió una solicitud de contacto en StudyPilot. Si no le conoces, recházala o bloquéale desde su perfil.',
  ar: 'وصلك هذا البريد لأن {from} أرسل لك طلب تواصل على StudyPilot. إن لم تكن تعرفه، ارفض الطلب أو احظره من ملفه الشخصي.',
  zh: '你收到这封邮件是因为 {from} 在 StudyPilot 上向你发送了联系人请求。如果不认识对方，可以拒绝或在其个人资料中屏蔽。',
  hi: 'आपको यह ईमेल इसलिए मिला क्योंकि {from} ने StudyPilot पर आपको संपर्क अनुरोध भेजा। अगर आप उन्हें नहीं जानते, तो अस्वीकार करें या उनकी प्रोफ़ाइल से ब्लॉक करें।',
};

const tr = (key, lang, v = {}) => fill(T[key][lang] || T[key].en, v);

function layout({ lang, title, lines, quote, button, path, href, note, after = '' }) {
  const url = href || `${config.appUrl}${path}`;
  const html = `<!doctype html><html lang="${lang}" dir="${dirOf(lang)}"><body style="margin:0;background:#f7f7f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="100%" style="max-width:560px;background:#fff;border:1px solid #e9e9e7;border-radius:14px" cellspacing="0" cellpadding="0"><tr><td style="padding:28px">
    <img src="${config.appUrl}/logo.png" width="40" height="40" alt="" style="display:block;border-radius:10px">
    <h2 style="margin:16px 0 12px;font-size:20px;line-height:1.3;color:#37352f">${esc(title)}</h2>
    ${lines.map((l) => `<p style="margin:0 0 10px;color:#37352f;font-size:14px;line-height:1.55">${esc(l)}</p>`).join('')}
    ${quote ? `<p style="margin:14px 0 0;padding:12px 14px;border:1px solid #e9e9e7;border-radius:10px;background:#fbfbfa;font-size:15px;font-weight:600;color:#37352f">${esc(quote)}</p>` : ''}
    ${button ? `<p style="margin:22px 0 4px"><a href="${url}" style="display:inline-block;background:#2383e2;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 18px;border-radius:9px">${esc(button)}</a></p>` : ''}
    ${after}
  </td></tr></table>
  <p style="max-width:560px;margin:14px auto 0;color:#9b9a97;font-size:12px;line-height:1.5">${esc(note)}</p>
  </td></tr></table></body></html>`;
  const text = [...lines, ...(quote ? ['', quote] : []), ...(button ? ['', `${button}: ${url}`] : []), '', note].join('\n');
  return { html, text };
}

async function people(toId, fromId) {
  const [to, from] = await Promise.all([
    User.findById(toId).select('name email language').lean(),
    User.findById(fromId).select('name email').lean(),
  ]);
  return { to, from, lang: to?.language || 'en', fromName: from?.name || from?.email || 'A classmate' };
}

/** A note page was shared with a student (role: 'viewer' or 'editor') */
export async function notifyPageShared({ toId, fromId, note, role }) {
  try {
    const { to, lang, fromName } = await people(toId, fromId);
    if (!to?.email) return;
    const name = (to.name || '').split(' ')[0] || to.email;
    const title = note.title?.trim() || tr('untitled', lang);
    const shown = `${note.icon ? `${note.icon} ` : ''}${title}`;
    const path = `/notes/${note._id}`;
    const subject = tr('pageSubject', lang, { from: fromName, title });
    await inbox(to._id, { actor: fromId, kind: 'share', title: subject, body: shown, url: path });   // in the app first: a failed email must not lose it
    await sendMail({
      to: to.email, toName: to.name, subject,
      ...layout({
        lang, title: subject, path, quote: shown, button: tr('pageButton', lang),
        lines: [tr('hi', lang, { name }), tr(role === 'viewer' ? 'pageView' : 'pageEdit', lang, { from: fromName }), tr('pageWhere', lang)],
        note: tr('why', lang, { from: fromName }),
      }),
    }).catch((err) => console.warn('Email failed:', err.message));   // the push and the inbox still go out
    await sendPush(to._id, { title: subject, body: shown, url: path, tag: `share-${note._id}` });
  } catch (err) {
    console.warn('Share email failed:', err.message);
  }
}

/** A student was added to a study group */
export async function notifyGroupAdded({ toId, fromId, group }) {
  try {
    const { to, lang, fromName } = await people(toId, fromId);
    if (!to?.email) return;
    const name = (to.name || '').split(' ')[0] || to.email;
    const path = `/groups/${group._id}`;
    const subject = tr('groupSubject', lang, { from: fromName, title: group.name });
    await inbox(to._id, { actor: fromId, kind: 'group', title: subject, body: group.description || '', url: path });   // in the app first: a failed email must not lose it
    await sendMail({
      to: to.email, toName: to.name, subject,
      ...layout({
        lang, title: subject, path, quote: group.description ? `${group.name} · ${group.description}` : group.name, button: tr('groupButton', lang),
        lines: [tr('hi', lang, { name }), tr('groupBody', lang, { from: fromName })],
        note: tr('why', lang, { from: fromName }),
      }),
    }).catch((err) => console.warn('Email failed:', err.message));   // the push and the inbox still go out
    await sendPush(to._id, { title: subject, body: group.description || group.name, url: path, tag: `group-${group._id}` });
  } catch (err) {
    console.warn('Group email failed:', err.message);
  }
}

/** An invitation to a study group: in the app, by email and as a push notification. They join only if they accept. */
export async function notifyGroupInvited({ toId, fromId, group }) {
  try {
    const { to, lang, fromName } = await people(toId, fromId);
    if (!to?.email) return;
    const name = (to.name || '').split(' ')[0] || to.email;
    const path = `/groups?invite=${group._id}`;
    const subject = tr('inviteSubject', lang, { from: fromName, title: group.name });
    await inbox(to._id, { actor: fromId, kind: 'invite', title: subject, body: group.description || '', url: path });
    await sendMail({
      to: to.email, toName: to.name, subject,
      ...layout({
        lang, title: subject, path, quote: group.description ? `${group.name} · ${group.description}` : group.name, button: tr('inviteButton', lang),
        lines: [tr('hi', lang, { name }), tr('inviteBody', lang, { from: fromName })],
        note: tr('why', lang, { from: fromName }),
      }),
    }).catch((err) => console.warn('Email failed:', err.message));
    await sendPush(to._id, { title: subject, body: group.description || group.name, url: path, tag: `invite-${group._id}` });
  } catch (err) {
    console.warn('Group invitation failed:', err.message);
  }
}

/** Tell whoever sent an invitation that it was accepted or declined (in the app and as a push notification) */
export async function notifyInviteAnswered({ toId, fromId, group, accepted }) {
  try {
    if (!toId || String(toId) === String(fromId)) return;
    const { to, lang, fromName } = await people(toId, fromId);
    if (!to) return;
    const title = tr(accepted ? 'inviteAccepted' : 'inviteDeclined', lang, { from: fromName, title: group.name });
    const path = `/groups/${group._id}`;
    await inbox(to._id, { actor: fromId, kind: 'group', title, body: '', url: path });
    await sendPush(to._id, { title, body: group.name, url: path, tag: `answer-${group._id}-${fromId}` });
  } catch (err) {
    console.warn('Invitation answer notice failed:', err.message);
  }
}

function whenText(date, lang, timezone) {
  let tz = timezone || 'America/Detroit';
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { tz = 'America/Detroit'; }
  return new Intl.DateTimeFormat(LOCALES[lang] || 'en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(date);
}

function calendarHtml(meeting, group, lang) {
  const l = calendarLinks(meeting, group.name);
  const a = (href, label) => `<a href="${href}" style="color:#2383e2;text-decoration:none;font-weight:600">${label}</a>`;
  return `<p style="margin:16px 0 4px;color:#37352f;font-size:13px">${esc(tr('meetCal', lang))} ${a(l.google, 'Google Calendar')} · ${a(l.outlook, 'Outlook')} · ${a(l.outlookLive, 'Outlook.com')}</p>
    <p style="margin:0;color:#787774;font-size:12px;line-height:1.5">${esc(tr('meetCalFile', lang))}</p>`;
}

/**
 * A study group meeting was started (now) or scheduled.
 * Now: the other members are told. Scheduled: everyone, the maker too, gets a calendar invitation (invite.ics).
 */
export async function notifyMeeting({ group, meeting, fromId, toIds, now }) {
  try {
    const from = await User.findById(fromId).select('name email').lean();
    const fromName = from?.name || from?.email || 'A classmate';
    const people = await User.find({ _id: { $in: now ? toIds : [...toIds, fromId] } }).select('name email language reminders.timezone').lean();
    for (const to of people) {
      const lang = to.language || 'en';
      const me = String(to._id) === String(fromId);
      const when = whenText(meeting.start, lang, to.reminders?.timezone);
      const subject = tr(now ? 'meetNowSubject' : 'meetLaterSubject', lang, { from: fromName, group: group.name, topic: meeting.topic, when });
      const lines = [tr('hi', lang, { name: (to.name || '').split(' ')[0] || to.email }), me ? tr('meetYouBody', lang) : tr(now ? 'meetNowBody' : 'meetLaterBody', lang, { from: fromName }),
        tr('meetWhen', lang, { when, minutes: meeting.duration }), ...(meeting.passcode ? [tr('meetPass', lang, { code: meeting.passcode })] : [])];
      try {
        await sendMail({
          to: to.email, toName: to.name, subject,
          ...layout({ lang, title: subject, lines, quote: meeting.topic, button: tr('meetButton', lang), href: meeting.joinUrl, note: tr('meetWhy', lang, { group: group.name }), after: now ? '' : calendarHtml(meeting, group, lang) }),
          attachments: now ? [] : [{ name: 'invite.ics', content: meetingIcs(meeting, group.name, { method: 'REQUEST', attendee: to }) }],
        });
      } catch (err) { console.warn('Meeting email failed:', err.message); }
      if (!me) await inbox(to._id, { actor: fromId, kind: 'meeting', title: subject, body: meeting.topic, url: `/groups/${group._id}` });
      if (!me) await sendPush(to._id, { title: subject, body: now ? meeting.topic : when, url: `/groups/${group._id}`, tag: `meet-${meeting._id}` }).catch(() => {});
    }
  } catch (err) {
    console.warn('Meeting notices failed:', err.message);
  }
}

/** A scheduled meeting was cancelled: everyone gets a cancellation that removes it from their calendar */
export async function notifyMeetingCancelled({ group, meeting, fromId, toIds }) {
  try {
    const from = await User.findById(fromId).select('name email').lean();
    const fromName = from?.name || from?.email || 'A classmate';
    const people = await User.find({ _id: { $in: toIds } }).select('name email language reminders.timezone').lean();
    for (const to of people) {
      const lang = to.language || 'en';
      const when = whenText(meeting.start, lang, to.reminders?.timezone);
      const subject = tr('meetCancelSubject', lang, { topic: meeting.topic, group: group.name, when });
      try {
        await sendMail({
          to: to.email, toName: to.name, subject,
          ...layout({ lang, title: subject, lines: [tr('hi', lang, { name: (to.name || '').split(' ')[0] || to.email }), tr('meetCancelBody', lang, { from: fromName })], quote: `${meeting.topic} · ${when}`, button: '', note: tr('meetWhy', lang, { group: group.name }) }),
          attachments: [{ name: 'cancel.ics', content: meetingIcs(meeting, group.name, { method: 'CANCEL', attendee: to }) }],
        });
      } catch (err) { console.warn('Cancellation email failed:', err.message); }
    }
  } catch (err) {
    console.warn('Cancellation notices failed:', err.message);
  }
}

/** Someone @mentioned a student on a page they can open */
export async function notifyMentioned({ toId, fromId, note }) {
  try {
    const { to, lang, fromName } = await people(toId, fromId);
    if (!to?.email) return;
    const title = note.title?.trim() || tr('untitled', lang);
    const path = `/notes/${note._id}`;
    const subject = tr('mentionSubject', lang, { from: fromName, title });
    await inbox(to._id, { actor: fromId, kind: 'mention', title: subject, body: '', url: path });   // in the app first: a failed email must not lose it
    await sendMail({
      to: to.email, toName: to.name, subject,
      ...layout({ lang, title: subject, path, quote: `${note.icon ? `${note.icon} ` : ''}${title}`, button: tr('pageButton', lang),
        lines: [tr('hi', lang, { name: (to.name || '').split(' ')[0] || to.email }), tr('mentionBody', lang, { from: fromName })], note: tr('mentionWhy', lang) }),
    }).catch((err) => console.warn('Email failed:', err.message));   // the push and the inbox still go out
    await sendPush(to._id, { title: subject, body: title, url: path, tag: `mention-${note._id}` });
  } catch (err) {
    console.warn('Mention email failed:', err.message);
  }
}

/** Someone wants to add a student as a contact (People page): in the app, by email and as a push notification */
export async function notifyContactRequest({ toId, fromId, about }) {
  try {
    const { to, lang, fromName } = await people(toId, fromId);
    if (!to?.email) return;
    const name = (to.name || '').split(' ')[0] || to.email;
    const path = `/people/${fromId}?request=1`;
    const subject = tr('contactSubject', lang, { from: fromName });
    await inbox(to._id, { actor: fromId, kind: 'contact', title: subject, body: about || '', url: path });
    await sendMail({
      to: to.email, toName: to.name, subject,
      ...layout({
        lang, title: subject, path, quote: about ? `${fromName} · ${about}` : fromName, button: tr('inviteButton', lang),
        lines: [tr('hi', lang, { name }), tr('contactBody', lang)],
        note: tr('contactWhy', lang, { from: fromName }),
      }),
    }).catch((err) => console.warn('Email failed:', err.message));
    await sendPush(to._id, { title: subject, body: about || '', url: path, tag: `contact-${fromId}` });
  } catch (err) {
    console.warn('Contact request notice failed:', err.message);
  }
}

/**
 * A private message. From someone who isn't a contact (a message request): in the Inbox, by email and as a
 * push notification. Between contacts: a push notification only (the Messages page shows the rest).
 */
export async function notifyDirectMessage({ toId, fromId, threadId, text, request }) {
  try {
    const path = `/messages/${threadId}`;
    if (!request) {
      const from = await User.findById(fromId).select('name').lean();
      await sendPush(toId, { title: from?.name || 'StudyPilot', body: text.slice(0, 140), url: path, tag: `dm-${threadId}` });
      return;
    }
    const { to, lang, fromName } = await people(toId, fromId);
    if (!to?.email) return;
    const name = (to.name || '').split(' ')[0] || to.email;
    const subject = tr('dmSubject', lang, { from: fromName });
    const quote = text.length > 400 ? `${text.slice(0, 400)}…` : text;
    await inbox(to._id, { actor: fromId, kind: 'message', title: subject, body: quote.slice(0, 200), url: path });
    await sendMail({
      to: to.email, toName: to.name, subject,
      ...layout({ lang, title: subject, path, quote, button: tr('dmButton', lang), lines: [tr('hi', lang, { name }), tr('dmBody', lang)], note: tr('dmWhy', lang, { from: fromName }) }),
    }).catch((err) => console.warn('Email failed:', err.message));
    await sendPush(to._id, { title: subject, body: quote.slice(0, 140), url: path, tag: `dm-${threadId}` });
  } catch (err) {
    console.warn('Message notice failed:', err.message);
  }
}
