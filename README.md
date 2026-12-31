<p align="center">
  <img src="src/client/public/logo.png" alt="AI Study Assistant logo" width="96" height="96" />
</p>

<h1 align="center">StudyPilot · AI Study Assistant</h1>

<p align="center">
  A study planner for university students: courses, deadlines, study hours and an AI study coach, all in one place.<br />
  <a href="https://gvsu-cis641-aistudyassistant.onrender.com"><b>Open the live app</b></a>
  ·
  <a href="https://apps.microsoft.com/detail/9PJZX6KSS8TH"><b>Get it from the Microsoft Store</b></a>
  ·
  <a href="#how-to-use-the-app">How to use it</a>
  ·
  <a href="#7-write-your-notes">Notes</a>
  ·
  <a href="#14-work-with-classmates">Work with classmates</a>
  ·
  <a href="#15-track-things-in-a-database">Databases</a>
  ·
  <a href="#16-find-classmates">People</a>
  ·
  <a href="#17-connect-your-calendars">Calendars</a>
  ·
  <a href="#19-use-studypilot-from-claude-or-chatgpt">Claude &amp; ChatGPT</a>
  ·
  <a href="#20-papers-and-the-notebook">Papers</a>
  ·
  <a href="src/README.md">Developer guide</a>
  ·
  <a href="docs/software_requirements_specification_final.md">Requirements</a>
</p>

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="The dashboard: what to study next, study progress, today's sessions" width="900" />
</p>

---

StudyPilot (the AI Study Assistant) is a web application, also available as a Windows app in the [Microsoft Store](https://apps.microsoft.com/detail/9PJZX6KSS8TH), that helps students organize their school work in one place. Students manage their courses, assignments, exams, study schedule and course materials, write Notion-style notes and databases (alone or together with classmates), and track how many hours they study for each course. The app works out where the student is behind, recommends what to study next with a concrete plan of study sessions, and includes an AI chat coach that knows the student's own deadlines, hours and notes and can add things to the planner for them. The same AI also works inside the notes, where it writes, explains, summarizes and quizzes.

Built for **CIS 641 (Software Engineering)** at Grand Valley State University.

> The live app runs on a free server that sleeps when unused. The first visit can take about a minute to wake up.

## Features

| Area | What the student can do |
|---|---|
| **Dashboard** | See what to study next, hours studied this week against each course's goal, today's sessions and what is due soon |
| **Courses** | Add courses with a color and an optional weekly study-hour goal; **Edit course** changes the code, name, goal and color |
| **Assignments & Exams** | Add tasks with a type, due date, priority and the hours they need; tick them off when done |
| **Study Schedule** | Plan study sessions on a weekly calendar and tick them off; deadlines show in red. **Drag** a session to another day or time, or click it to change it |
| **Materials** | Upload files (PDFs, slides, notes, up to 50 MB each when cloud storage is set up, 15 MB otherwise) or save links for each course |
| **Notes** | Notion-style pages with sub-pages, emoji icons, covers (gradients or your own picture), favorites, course tags and search. The list groups pages **by course** and into **your own folders**. Each page can use small, default or large text and full width. Type **/** for headings, lists, to-dos, tables, code, quotes and pictures. Saves while you type |
| **Code in notes** | Code blocks for about 45 languages with 16 color themes, VS Code shortcuts and AI completions. **Run** Python, JavaScript, SQL and HTML right in the page; the output appears below the code (it runs in your browser, never on the server) |
| **AI in your notes** | Select text or press **Ctrl+J** to have AI improve, shorten, explain, translate or turn it into a table; or type **/** for Continue writing, Summarize, Key takeaways, Practice quiz and Flashcards. Every answer is a preview first: **Replace**, **Insert**, **Try again** or **Discard** |
| **Notes AI chat** | An **Ask AI** panel next to every page, like Notion AI: ask about the page, attach files or pictures, or ask it to fix, rewrite or add to the page. Each change is listed as a step, highlighted in the page, and can be undone in one click. Answers have Copy, Add to page, 👍 / 👎 and Undo |
| **On this page** | Long note pages, the Dashboard and other long pages get an outline at the right edge, like Notion: a line per section that opens into the list of headings on hover. In notes, each heading shows a one-line AI summary of its section |
| **Papers** | A library for research papers: add one by **DOI**, **arXiv id** or **PDF**, read and highlight it, add notes and tags, and copy its citation in **APA, IEEE, MLA or BibTeX** |
| **Notebook** | Like NotebookLM: pick papers and ask questions. The answer comes **only** from passages of those papers, and every citation number opens the PDF **at that page with the passage marked** |
| **Practice exams** | The AI writes an exam from your pages, files or pasted text. Take it **timed**, get it **graded** (short answers graded by the AI), review every answer, and see the **topics you miss most** |
| **Flashcards** | Decks of cards, made by hand or **by the AI from any page**, reviewed with **spaced repetition** (Again / Hard / Good / Easy) and a **Study now** button for every card that is due |
| **Focus timer** | A Pomodoro timer (25 minutes of focus, then a break) for anything, or for a course or one of its tasks. Open it **full screen** with a choice of **clock styles and backgrounds**. Finished focus time is added to your study hours by itself |
| **Connections** | Use StudyPilot **from Claude, ChatGPT, Cursor, VS Code or Claude Code**: one **Add** button connects it (it turns into **Remove** once connected). The AI app can then read your deadlines, schedule, notes, papers and flashcards, and add tasks, study sessions and notes. Calendars and Zoom are on the same **Connections** page (sidebar, under Dashboard) |
| **AI recommendations** | Advice on what to study next, with a session plan the student can **accept** (added to the schedule) or **dismiss** |
| **Ask AI** | Chat with an AI study coach that sees the student's courses, deadlines, hours and notes. It explains, plans and quizzes, and it can **add courses, exams, assignments and study sessions**, and **search, read and write notes**, each change with an **Undo** button |
| **Files, pictures and voice** | Attach almost any file to a question: PDFs (scanned ones too), Word, PowerPoint, Excel, OpenDocument, EPUB, RTF, ZIP folders of code, any text or code file, and pictures. **Whole files are read, up to about 250 pages each**: for every question the AI gets the parts that matter (or pieces from the whole file for a summary or quiz) and says which **page or slide** its answer comes from. Files stay available for the whole conversation. Dictate with the microphone, or use **Voice mode** to talk and hear the answers |
| **Chat history** | Every conversation is saved; go back to any of them or delete them |
| **Share pages** | **Share** a note page with classmates by email as **Can view** or **Can edit**, with a study group, or on the web with a public **read-only link** (no account needed to read it). Pages shared with you appear under **Shared with me** |
| **Export, import, duplicate, move** | The **⋯** menu of a page: **Duplicate** (or *Duplicate to my notes* on a page shared with you), **Move to…** another page, and **Export** as **PDF**, **Word (.docx)** or **Markdown**. **Import** (next to *New page*) turns a Word, Excel (.xlsx, .ods, .csv), Markdown, text or HTML file into a page; each sheet becomes a table |
| **Quick Find** | **Ctrl+K** (⌘K on a Mac), **Ctrl+P**, or **Search** in the sidebar: search the text of every page (yours and shared with you), assignments, courses and study groups, or jump anywhere. Arrow keys and Enter |
| **@ mentions** | Type `@` in a note to mention a classmate (they get an email), link to another page, or add a date (Today, Tomorrow, "dec 5"…). A page that is linked to shows **Linked from N pages** under its title |
| **More blocks** | Type `/` for **Callout** 💡, **Equation** and **Inline equation** (LaTeX, drawn with KaTeX), **Table of contents**, **2 / 3 columns**, **Embed** (YouTube, Google Drive / Docs / Slides, Figma, Loom, Desmos, PDF) and **Web bookmark** (a link card with the page's title and picture) |
| **Page chat** | Every shared page has a **Chat** button: everyone who can open the page talks about it next to it, with a red badge for new messages |
| **Page history** | The 🕘 button shows earlier versions of a page (saved before a big part is removed, and every 15 minutes while editing) and restores one in a click, for everyone editing live |
| **Databases** | A page that holds a list of pages with **properties**: text, number, select, multi-select, status, date, checkbox, link and person. See the same rows as a **Table**, a **Board** (drag cards between statuses), a **Calendar** (drag to another day) or a **Gallery**, each view with its own **filters**, **sorts** and hidden properties. Every row opens as a full page with its properties on top. Start from **Assignment tracker**, **Reading list**, **Exam prep** or an empty database, or type `/database` in a page. Shared databases share their rows; **⋯ › Export › CSV** opens in Excel or Google Sheets |
| **Comments** | Select words and press **Comment** to start a thread about them; the words stay highlighted and clicking them opens the thread. Anyone who can open the page can reply; **Resolve** removes the highlight. The page owner and everyone in the thread are notified |
| **Suggested edits** | People who can only **view** a shared page click **Suggest edits**, change their own copy and send it. The owner sees what changed line by line (added in green, removed in red) and clicks **Accept** (the old version stays in Page history) or **Reject** |
| **Lock page** | **⋯ › Lock page** stops everyone, the owner included, from changing a page (by typing, live editing or the AI) until it is unlocked |
| **Inbox** | 🔔 **Inbox** in the sidebar, with a count of unread items: pages shared with you, @mentions, comments and replies, suggested edits, study groups and meetings. Click one to go straight to it |
| **Connected calendars** | Connect **Blackboard, Canvas, Moodle, Google Calendar, Outlook, Apple Calendar** or any calendar's private `.ics` link (up to 8). Each one can add its **deadlines** (courses are created; assignment / quiz / exam / project guessed) and show its **events** (classes, work, meetings, including repeating ones) in **Study Schedule**, where Ask AI also sees them as busy times. StudyPilot reads every calendar again every few hours: new deadlines are added, moved ones are updated, nothing is added twice, and deleted items stay deleted. Links are stored encrypted and never shown again |
| **Messages** | Private chats from anyone's profile (**Message**), with reactions, "Seen", reporting and the same blocking as People. Contacts chat right away; someone who isn't a contact yet sends a **message request**: it waits in the other person's **Requests** tab, they get an **email** (at most one a day per conversation), and they reply or accept to start chatting, or delete it. Until then the sender can send up to 3 messages and doesn't see whether they were read **Mute** a chat for 1 hour, 8 hours, a day, a week or until you turn it back on: no notifications and no unread badge for it |
| **People** | Like GroupMe: a **profile** (picture, major, year, about you), **People you may know** from the same school email domain, your study groups and your contacts' contacts, each with a reason (*In CIS 641 with you*, *In Team X*, *2 mutual contacts*). **Add** sends a request by email, notification and push; once accepted you are **contacts**, see each other's email and can invite each other to a study group in one click. Hide your profile, choose whether your course codes show, and **block** anyone |
| **Live co-editing** | Everyone who can edit a shared page sees the changes **as they are typed**, with each person's colored cursor and name, and their faces at the top of the page |
| **Study groups** | Make a group for a project team or a study circle and **invite** classmates (they **Accept** or **Decline**; nobody is added without agreeing): members, a **group chat**, **shared deadlines** (each member can copy one into their own assignments) and the **pages the group edits together** |
| **Group meetings** | **Start Zoom** in a study group starts a Zoom call right away; **Schedule** plans one for later. Everyone in the group gets an email (and a push notification) with the Join link; for scheduled meetings the email carries a **calendar invitation** (Outlook, Gmail and Apple Calendar can add it in one click), and cancelling removes it from everyone's calendar. Each meeting also has an **Add to calendar** button (Google, Outlook, Apple). Only the person starting the meeting links their Zoom account (Settings › Connected apps). Groups can also schedule a meeting with a pasted Microsoft Teams or Google Meet link |
| **Contact us** | A [Contact](https://gvsu-cis641-aistudyassistant.onrender.com/contact) page (footer of every page, and Settings › About) for questions, bugs, copyright or privacy requests |
| **Safety** | [Terms of Service](https://gvsu-cis641-aistudyassistant.onrender.com/terms) (accepted at sign-up, with a "13 or older" check) and [community guidelines](https://gvsu-cis641-aistudyassistant.onrender.com/guidelines) for everything shared. A **Report** button (🚩) on shared pages, public pages and group chat messages sends the report to the moderator, who can take the content down with one click |
| **Trash** | Anything you delete (courses, tasks, sessions, files, pages, chats) waits in the Trash for 30 days. **Undo** right after deleting, or **Restore** it later |
| **Reminders** | Turn on a morning summary of your top priorities, deadline alerts, study-session alerts and a Sunday progress email, sent by **email** and as **push notifications** on your phone or computer |
| **Accounts** | Sign up with a 6-digit code sent to your email (so nobody can use someone else's address), sign in, reset a forgotten password through an emailed link (valid for 30 minutes, works once), and delete the account with all its data from the [privacy page](https://gvsu-cis641-aistudyassistant.onrender.com/privacy) |
| **Languages** | Use the whole app in **English, Français, Español, العربية (right to left), 中文 or हिन्दी**. The AI answers, the advice on what to study, the reminder emails and the password emails follow your language |
| **Settings** | A Notion-style Settings window (sidebar, or `Ctrl+,`): edit your name, change email (with a code) and password, sign out of other devices, delete the account; profile picture; theme, accent, font (Default, System (SF / Segoe), Serif, Mono, Easy to read), text size, **spacing** (comfortable or compact), **page width** (centered or full) and reduce motion; language, time zone, first day of the week and start page; export all your data. Preferences follow you to every device |
| **Themes** | Light, Dark, Paper, Midnight or System theme, plus five accent colors. Drag the edges of the sidebar, the notes list, the Notes AI panel and the chat list to resize them. Small animations throughout (respecting "reduce motion"), and thin scrollbars in the theme's colors |
| **Download the app** | A **Download app** button installs it on a laptop or phone in one click (Chrome and Edge), or shows the steps for other browsers. The installed app opens full screen in its own window, with an icon on the taskbar, Dock or home screen |

## What's new

- **The AI always answers (December 2026):** when Google Gemini is overloaded ("high demand") or slow, StudyPilot asks again, can try a second Gemini model, and then switches to the backup (gpt-oss-120b on Groq), shortening long pages so they fit its free plan. If the AI still can't answer, you get a clear message instead of a spinner that never stops.
- **On this page (December 2026):** an outline at the right edge of long notes and pages, like Notion's: one line per section, the list of headings on hover, and in notes a one-line AI summary of each section.
- **Bigger files with cloud storage (December 2026):** when the server has cloud storage set up (Backblaze B2, or Cloudflare R2 first), files can be up to **50 MB** (videos in notes too) with 1 GB per student; without it, files stay in the database (15 MB each).
- **Use StudyPilot from Claude and ChatGPT (December 2026):** the new **Connections** page adds StudyPilot to Claude, ChatGPT, Cursor or VS Code in one click, so you can ask them about your deadlines and notes, or have them plan study sessions. See [Use StudyPilot from Claude or ChatGPT](#19-use-studypilot-from-claude-or-chatgpt).
- **Full-screen focus timer (December 2026):** the Pomodoro timer can fill the screen, with several clock styles and backgrounds, and no longer needs a course.
- **Drag sessions in Study Schedule (December 2026):** drag a study session to another day or time, or click it to change it.
- **Papers, notebook, practice exams and flashcards (December 2026):** a research-paper library with citations, a notebook that answers only from the papers you pick (citing the page), AI-written practice exams with grading, and flashcards with spaced repetition. See [Papers and the notebook](#20-papers-and-the-notebook) and [Practice exams, flashcards and focus](#21-practice-exams-flashcards-and-focus).
- **Contact us (December 2026):** a contact form for questions, bugs and privacy requests.
- **Tips on the Dashboard (December 2026):** six short animations at the bottom of the Dashboard show how to import from Blackboard, plan your week, use Ask AI, take notes, make a study group and message a classmate. Click one to watch it larger, or hide the tips.
- **Messages (December 2026):** private chats from any profile. Messages from people who aren't your contacts arrive as message requests, by email too, and wait in a Requests tab until you accept.
- **Connected calendars (December 2026):** import courses and deadlines from Blackboard, Canvas or Moodle, and show classes, work and meetings from Google Calendar, Outlook or Apple Calendar in Study Schedule, all kept up to date (Courses or Study Schedule page).
- **Ask AI reads whole files (December 2026):** attach a PDF, slide deck, Word or Excel file of up to about 250 pages. The whole file is read; for each question the AI gets the most relevant passages (or pieces spread over the whole file for *summarize*, *quiz me* or *study guide*, and always the page or slide you name), and it says which page or slide its answer comes from. Files stay available for the whole conversation, also after you reopen a saved chat.
- **Gemini, with Groq as a backup (December 2026):** Ask AI and the Notes AI now run on Google Gemini. When Gemini's free plan runs out, the same question goes to Groq automatically, so students never see an error.
- **People (December 2026):** profiles, *People you may know* from your school, contact requests by email and notification, one-click group invitations for contacts, and blocking. See [Find classmates](#16-find-classmates).
- **Design refresh (December 2026):** Notes and Ask AI fill the whole window like Apple Notes, calmer page headers and sidebar, and new **Settings › Appearance › Layout** options: compact spacing, full-width pages, and the Mac's or Windows' own font.
- **Ask AI does what you ask (December 2026):** it sees your whole planner (groups, finished work, sessions, materials) and adds things right away instead of asking you to confirm.

- **Reactions and "Seen" in chats (November 2026):** in the study group chat and the chat on shared pages, react to any message with 👍 ❤️ 😂 😮 😢 🙏 🎉 ✅ (hover a message and click 🙂, or click a reaction to add yours). Under your latest message you see **Sent**, then **Seen by Sara** (or *Seen by Sara and Omar*) once they have opened the chat.
- **Microsoft Store (November 2026):** StudyPilot is published in the [Microsoft Store](https://apps.microsoft.com/detail/9PJZX6KSS8TH). The Store app opens this same website, so every update reaches it as soon as it is deployed.
- **Study group invitations (November 2026):** adding a classmate to a study group now sends an **invitation**. They see it in their 🔔 Inbox and by email and click **Accept** or **Decline**; until they accept, they see nothing of the group. Invited people show as *Invited* in the group, and the invitation can be cancelled.
- **Databases (November 2026):** track assignments, readings or exam topics in a **database**: a page that holds a list of pages with properties (text, number, select, multi-select, status, date, checkbox, link, person). See the same rows as a **Table**, a **Board** (drag cards between statuses), a **Calendar** (drag rows to another day) or a **Gallery**, each view with its own filters, sorts and hidden columns. Every row opens as its own page. Templates: **Assignment tracker**, **Reading list**, **Exam prep**. Export to **CSV**. See [Track things in a database](#15-track-things-in-a-database).
- **Working together on notes (November 2026):** **comments** on any words of a page, with reply threads; **suggested edits** from people who can only view a page, which the owner accepts or rejects line by line; **Lock page**; a **🔔 Inbox** in the sidebar for mentions, comments, suggestions, shared pages and invitations; a **Chat** on every shared page; and **Page history** to bring back an earlier version.
- **More in Notes (November 2026):** new blocks (**equations** with LaTeX, **callouts**, **columns**, **table of contents**, **embeds** for YouTube, Google Docs, Figma and more, **web bookmarks**), **@mentions** of classmates, pages and dates, **Linked from** backlinks, **Quick Find** (`Ctrl+K`) over everything, a Notion-style emoji picker, and the **⋯** menu to **duplicate**, **move**, and **export** a page as **PDF**, **Word** or **Markdown** (or **Import** a Word, Markdown or HTML file).
- **Team collaboration (November 2026):** click **Share** on any note page to invite classmates by email (**Can view** or **Can edit**), share it with a **study group**, or turn on **Share to web** for a read-only link anyone can open. People who can edit work on the page **at the same time** and see each other's typing and cursors live. The new **Study groups** page (sidebar) holds each group's members, chat, shared deadlines and shared pages. Only people who already have an account can be invited; they get an email and accept or decline the invitation. Shared content follows the new [community guidelines](https://gvsu-cis641-aistudyassistant.onrender.com/guidelines), and anything that breaks them can be reported with the 🚩 button on a shared page, a public page or a chat message.
- **Trash, folders, profile picture (November 2026):** deleting a course, task, study session, file, page or Ask AI chat moves it to the **Trash** (bottom of the sidebar) with an **Undo** button; restore it any time in the next 30 days, after which it is deleted for good. A course goes to the Trash together with its tasks, sessions and files. In Notes, the list groups pages **by course** and into **your own folders** (drag a page onto a folder, or use its folder button). Each page has a **text size** (small, default, large) and **full width** option (the *T* button). Drag the edge of the **sidebar**, the **notes list**, the **Notes AI panel** or the **Ask AI chat list** to make it wider or narrower (double-click resets). Add a **profile picture** in Settings › Account. A course's **weekly study goal is now optional**: leave it empty or choose *None*. **Edit course** on a course card changes its code, name, goal and color.
- **Run code in Notes (November 2026):** code blocks in **Python, JavaScript, SQL and HTML** get a **Run** button (or press `Ctrl+Enter` / `⌘+Enter`). What the program prints appears in an *Output* block right below; running again replaces it. Everything runs in your own browser, not on the server: Python is real CPython (Pyodide, downloaded once on the first run, about 10 MB, and `numpy`, `pandas` ... load when you import them), SQL is SQLite (each run starts with an empty database, so create your tables in the same block), and HTML opens in a safe preview window. A run is stopped after 10–20 seconds, so an endless loop can't freeze the page. Java, C++ and other compiled languages can't run in the browser yet.
- **Code like in VS Code (November 2026):** code blocks in Notes get VS Code shortcuts (Tab / Shift+Tab, `Ctrl+/` comment, `Alt+↑/↓` move lines, `Shift+Alt+↑/↓` copy lines, `Ctrl+Shift+K` delete line, auto-indent, auto-closing brackets) and **AI suggestions** in grey while you type: `Tab` accepts, `Ctrl+→` takes one word, `Esc` hides. Turn suggestions off in Settings › Appearance. The full list is in Settings › About.
- **Code blocks in Notes (November 2026):** type ``` or pick *Code* in the / menu. Choose from about 45 languages (Python, Java, C++, SQL, JavaScript ...), get syntax highlighting, and copy the code with one click. Pick a code theme (GitHub, Dracula, Monokai, One Dark Pro, Tokyo Night, Nord, Catppuccin, Solarized and more) from the 🎨 button on a code block or in **Settings › Appearance**. Code written by the AI is highlighted too.
- **Hide the sidebar (November 2026):** click « at the top of the sidebar or press `Ctrl+\` for more room; touch the left edge to peek at it, or click the button in the corner to bring it back.
- **Settings (November 2026):** one window for your account, appearance, language and region, notifications and your data, with fonts, text size, reduce motion, data export, password and email changes, and "sign out of other devices".
- **Languages (November 2026):** the app now works in English, French, Spanish, Arabic, Chinese and Hindi. Pick one with the 🌐 menu on the welcome page and the sign-in page, or in **Settings › Language & region**. Your choice is saved to your account.
- **Notes (November 2026):** a Notion-style notes space with sub-pages, covers (including your own pictures), icons, favorites, course tags and search.
- **AI in your notes:** edit or explain selected text, `/` AI commands, and the **Notes AI** chat panel that can edit the page for you with steps, Show changes and Undo.
- **Ask AI knows your notes:** it can search, read, write and add to them.
- **Reminders:** a morning summary of your priorities, deadline alerts, study-session alerts and a weekly progress email, by email and push notification.
- **Password reset emails** are sent through Brevo, and the app can be **downloaded** to laptops and phones.

## How to use the app

The screenshots below use sample data.

### 1. Create your account

Open the [live app](https://gvsu-cis641-aistudyassistant.onrender.com) and click **Get started**. Enter your name, email and a password of at least 8 characters, then click **Create account**.

<p align="center">
  <img src="docs/screenshots/landing.png" alt="Welcome page" width="49%" />
  <img src="docs/screenshots/sign-up.png" alt="Create your account" width="49%" />
</p>

The welcome page also shows Ask AI and Notes in action with short animations:

<p align="center"><img src="docs/screenshots/landing-notes.png" alt="Welcome page section showing Notes with AI inside" width="900" /></p>

Forgot your password? On the sign-in page, click **Forgot password?**, type your email, and open the link in the email you receive to choose a new password.

### 2. Add your courses

Go to **Courses**. Fill in the **Course code** (for example `CIS 641`), the **Course name**, your **Weekly study goal (hrs)** (optional: clear it with × for no goal) and a **Color**, then click **Add course**. Each course card shows its open tasks, the hours you studied this week, its weekly goal and its materials. Click **Edit course** on a card to change its code, name, goal or color.

<p align="center"><img src="docs/screenshots/courses.png" alt="Courses page" width="900" /></p>

### 3. Add your assignments and exams

Go to **Assignments & Exams**. Give each task a **Title**, pick the **Course** and **Type** (Assignment, Exam, Quiz, Project or Reading), set the **Due date**, the **Priority** and the **Study hours needed**, then click **Add**. Tick the box when a task is done. Use the filters to see one course or finished work.

<p align="center"><img src="docs/screenshots/assignments-exams.png" alt="Assignments and Exams page" width="900" /></p>

> **Tip:** "Study hours needed" is what the assistant plans around, so give an honest estimate.

### 4. Follow the plan on the Dashboard

The **Dashboard** shows:

- **What to study next**: the tasks where you are furthest behind, with a suggested plan of study sessions before the deadline. Click **Accept and add to schedule** to put those sessions in your calendar, or **Dismiss** to hide the advice.
- **Study progress**: hours studied in the last 7 days compared with each course's weekly goal.
- **Today's sessions**: tick them off when you finish.
- **Log study time**: record studying you did outside a planned session.

See the screenshot at the top of this page.

### 5. Plan your week

Go to **Study Schedule**. Add a session with a **Course**, **Date**, **Start** time, **Hours** and a **Focus**, then click **Add session**. The week view shows your sessions, and deadlines appear as red boxes. Tick a session when you finish it, and its hours count toward your progress. Use **Previous**, **This week** and **Next** to move between weeks.

<p align="center"><img src="docs/screenshots/study-schedule.png" alt="Study Schedule week view" width="900" /></p>

### 6. Keep your materials together

Go to **Materials**. Choose a course under **Add to a course**, then drop files into **Upload files** or save a web address with **Add a link**. Click a file to download it.

<p align="center"><img src="docs/screenshots/materials.png" alt="Materials page" width="900" /></p>

### 7. Write your notes

Go to **Notes** and pick a template (Lecture notes, Study guide, Assignment plan) or start from an empty page. Your pages are listed on the left, the page is in the middle, and **Ask AI** opens the AI panel on the right. Everything saves by itself while you type.

<p align="center"><img src="docs/screenshots/notes.png" alt="A note with a cover, emoji icon, headings, lists and a table" width="900" /></p>

- Type **/** to add a heading, a list, a to-do, a toggle, a quote, a table, code, a divider or a picture. Markdown shortcuts work too: `# ` for a heading, `- ` for a list, `[] ` for a to-do.
- Hover the title to **Add icon** or **Add cover**. A cover can be one of 12 gradients or **your own picture** from your computer or phone (you can also drop a picture on the cover). Use **Reposition** to choose which part of the picture shows.
- Click **+** next to a page in the list, or **Add a sub-page** at the bottom, to put pages inside pages.
- Use the ⭐ to add a page to **Favorites**, the course menu to tag it with a course, and **Search notes** to find any word. **Quick Find** (`Ctrl+K`, or **Search** in the sidebar) searches every page, assignment, course and study group at once.
- The **/** menu also has **Equation** and **Inline equation** (LaTeX), **Callout** 💡, **2 / 3 columns**, **Table of contents**, **Embed** (YouTube, Google Docs, Slides, Figma, Loom, Desmos, PDF), **Web bookmark** and **Database**.
- Type **@** to mention a classmate (they get a notification), link to another page, or add a date. A page that other pages link to shows **Linked from** under its title.
- The **⋯** menu at the top of a page can **Duplicate** it, **Move** it inside another page, show its **Page history**, **Lock** it, and **Export** it as **PDF**, **Word (.docx)** or **Markdown**. **Import** (next to *New page*) turns a Word, Excel (.xlsx, .ods, .csv), Markdown, text or HTML file into a page.
- **Put any file into the page you're on:** drag it onto the page, type **/file**, or click **Insert a file** under the page. **Import** in the page list asks: **Into this page** or **As a new page**.
- **Tables work like small spreadsheets:** select cells and click **Merge cells** (or split them again), color cells and text, turn the first row or column into headers, drag column edges to resize, and add or remove rows and columns from the handles. Sheets from Excel keep their merged cells and column widths, and wide tables scroll sideways. **Notes AI** can format tables too: ask it to *color the header*, *add stripes*, *bold the group rows*, *merge these cells* or *center the numbers*, and it changes the table without retyping it (Undo works).
- **Drag any file onto a page.** Excel, CSV and OpenDocument sheets become tables, Word and Markdown files become text, and code files become a code block in their language, right where you drop them. Pictures are kept in the page; PDFs, slides, ZIPs, audio and video are stored with the page (up to 10 MB each, 100 MB per student) and shown as file, audio or video blocks that open by a private link.
- In **Notes AI**, an attached Excel or CSV file has an **Insert as table** button, and asking to *insert this table* copies every sheet into the page exactly, without the AI rewriting the numbers. **Undo** takes it back out.

**Organize your pages.** The list on the left groups your pages **by course** (from each page's course tag). Make your own **folders** with the folder button next to *Folders*, then drag a page onto a folder, or hover a page and click its folder icon. Click a group to open or close it. Drag the edge of the list to make it wider. The **T** button at the top of a page sets its **text size** and **full width**.

<p align="center"><img src="docs/screenshots/notes-folders.png" alt="The notes list with folders, course groups and the Move to folder menu" width="900" /></p>

<p align="center"><img src="docs/screenshots/notes-slash.png" alt="The / menu with AI actions and blocks" width="900" /></p>

**AI inside your notes.** Select some text and click **Ask AI** in the toolbar (or press **Ctrl+J**, or type **/ai**). Choose **Improve writing**, **Fix spelling & grammar**, **Make shorter**, **Explain this**, **Translate**, **Turn into a table** and more, or type your own request. The answer appears as a preview first; then click **Replace selection**, **Insert below**, **Try again** or **Discard**, or type a follow-up such as *"make it simpler"*. Press **Ctrl+Z** to undo an insert.

<p align="center"><img src="docs/screenshots/notes-ai.png" alt="AI explaining a selected sentence, with Replace, Insert, Try again and Discard" width="900" /></p>

**Chat with the AI next to your page.** Click **Ask AI** at the top of a note to open the **Notes AI** panel. It reads the page (the page chip in the message box; click it to leave the page out), and you can attach files or pictures with **+** or by dropping them on the panel. Ask a question, or ask it to change the page, for example *"Fix the spelling and formatting everywhere"* or *"Add a practice quiz at the end"*. The changes appear in the page right away and are highlighted; click **N steps** to see each one, **Show changes** to see before and after, and **Undo** to put the page back. Under each answer: **Copy**, **+** (add the answer to the page), 👍 / 👎 and **Undo**.

<p align="center"><img src="docs/screenshots/notes-chat.png" alt="The Notes AI panel after editing the page, with steps, Show changes and Undo" width="900" /></p>

Drag the left edge of the Notes AI panel to make it wider or narrower.

**Write and run code.** Type ```` ``` ```` or choose *Code* in the **/** menu, then pick the language at the top of the block. Code is colored as you type (choose a color theme with the 🎨 button) and works like VS Code: `Tab` / `Shift+Tab` indent, `Ctrl+/` comments, `Alt+↑/↓` moves lines, and grey **AI suggestions** appear as you type (`Tab` accepts). For **Python, JavaScript, SQL and HTML**, click **▷ Run** (or press `Ctrl+Enter`): the output appears in a block right under the code, and HTML opens in a preview window. Code runs in your own browser, so it is private and free, and a run is stopped after 10 to 20 seconds in case of an endless loop. The first Python run downloads Python once (about 10 MB).

<p align="center"><img src="docs/screenshots/code-run.png" alt="Python and SQL code blocks with their output under them" width="900" /></p>

### 8. Ask the AI

Go to **Ask AI**. Ask anything about your studies, or click one of the suggestions.

<p align="center"><img src="docs/screenshots/ask-ai.png" alt="Ask AI start screen with suggestions" width="900" /></p>

**Let it do the work.** Tell it what to add, for example:

> Add my CIS 641 final exam on December 12 and plan three 2-hour study sessions before it.

Each change appears as a card. Click **View** to open the page, or **Undo** to take the change back. The AI can add courses, assignments, exams and study sessions, log study time, change or finish tasks, and write notes. It cannot delete anything.

It also knows your notes. Try *"What did I write about lifelines?"*, *"Quiz me on my Sequence diagrams note"* or *"Save a study guide for exam 2 as a note"*.

<p align="center"><img src="docs/screenshots/ask-ai-actions.png" alt="Ask AI adding an exam and study sessions, with Undo buttons" width="900" /></p>

More things you can do in the chat:

| Button | What it does |
|---|---|
| 📎 **Attach** (or drag and drop, or paste with Ctrl+V) | Add a PDF, a Word, PowerPoint or Excel file, a ZIP of code, any text or code file, or a picture to your question, for example *"Add all the exams from this syllabus"*. Files are read in your browser; scanned PDFs are sent as pictures of their first pages |
| 🎤 **Dictate** | Speak instead of typing (Chrome and Edge) |
| **Voice** | A hands-free conversation: you talk, the assistant answers out loud, then listens again |
| **Copy**, **Read aloud**, **Retry** | Under each answer |
| ✏️ **Edit**, ↻ **Send again** | On your own messages |
| ■ **Stop** | Stops an answer that is being written |
| **Chats** panel | Every conversation is saved. Click one to go back to it, or the 🗑 icon to delete it. **New chat** starts a fresh one |

### 9. Get reminders

Open **Settings › Notifications › Open reminder settings** and turn on what you want:

- **Morning summary:** your top priorities, what is due today and tomorrow, and today's study sessions, at the hour you choose.
- **Deadline alerts:** the morning before something is due, and on the day itself.
- **Study session alerts:** 15 to 30 minutes before a planned session.
- **Weekly progress:** Sunday evening, hours studied against each course's goal and the week ahead.

Choose where they go: **Email**, and **Notifications on this device** (click **Turn on** on each phone or computer you use; on iPhone, add the app to the Home Screen first). **Send me a test** shows you what they look like. Every email has a one-click link to turn reminder emails off.

<p align="center">
  <img src="docs/screenshots/reminders.png" alt="The Reminders window with switches for each reminder" width="420" />
  <img src="docs/screenshots/reminder-email.png" alt="A morning summary email" width="420" />
</p>

### 10. Settings and your look

Click **Settings** at the bottom of the sidebar (or press `Ctrl+,`). **Account** has your profile picture (click it to upload one), name, email, password, *sign out of other devices* and *delete account*. **Appearance** has the theme (System, Light, Dark, Paper or Midnight), accent color, font, text size, code colors and *reduce motion*. **Language & region**, **Notifications**, **Data & privacy** (export everything) and **About** (all keyboard shortcuts) are there too.

<p align="center"><img src="docs/screenshots/settings.png" alt="Settings › Account with a profile picture" width="900" /></p>

<p align="center"><img src="docs/screenshots/themes.png" alt="Dark theme with Settings › Appearance open" width="900" /></p>

### 11. Choose your language

Pick a language with the 🌐 button on the welcome page or the sign-in page, or in **Settings › Language & region**. The menus, buttons, dates and messages change at once, Arabic switches the layout to right to left, and the note editor's menus follow too. The AI then answers in your language (unless you write to it in another one), the study advice is written in it, and reminder and password emails arrive in it. Your notes and course names stay exactly as you wrote them.

<p align="center"><img src="docs/screenshots/languages.png" alt="The dashboard in Arabic, right to left, and on a phone in Hindi" width="900" /></p>

### 12. Download the app to your laptop or phone

Click **Download app** at the top of the welcome page, or in the sidebar once you are signed in.

- **Chrome or Edge** (Windows, Mac, Chromebook, Android): the browser's **Install** window opens. Click **Install** and the app gets its own window and an icon in the Start menu, taskbar or Dock.
- **Other browsers:** a short guide shows the steps for your browser:
  - **iPhone (Safari):** tap **Share**, then **Add to Home Screen**.
  - **Mac (Safari):** click **File**, then **Add to Dock**.
  - **Firefox:** open the site in Chrome or Edge instead.

<p align="center">
  <img src="docs/screenshots/download-app.png" alt="The Download app window with installation steps" width="420" />
</p>

The installed app fills the whole screen on phones, follows your theme, and updates by itself every time a new version is deployed.

<p align="center"><img src="docs/screenshots/phone.png" alt="The app on a phone: dashboard, Ask AI and the menu" width="760" /></p>

**App stores:** the Windows app is in the **Microsoft Store**: [get StudyPilot](https://apps.microsoft.com/detail/9PJZX6KSS8TH) (published November 2026). An Android (Google Play) package has been built too. Both are made with [PWABuilder](https://www.pwabuilder.com) from this same web app, so they update whenever the website does. An iPhone App Store version needs a Mac to build.

### 13. Undo a mistake with the Trash

Deleting never loses your work right away. When you delete a course, task, study session, file, page or chat, a message says **Moved to Trash** with an **Undo** button. Later, click **Trash** at the bottom of the sidebar to search what you deleted and **Restore** it, or **Delete for good**. A deleted course comes back with its tasks, sessions and files. Things in the Trash are deleted for good after 30 days.

<p align="center"><img src="docs/screenshots/trash.png" alt="The Trash window with restore buttons" width="900" /></p>

### 14. Work with classmates

**Share a page.** Open a page in **Notes** and click **Share** at the top. Type a classmate's email, choose **Can edit** or **Can view**, and click **Invite**. They need an account with that email. They get an **email** (and a push notification, if they turned those on) with a button that opens the page, and it appears in their notes under **Shared with me**. Change someone's access or remove them from the same window. Classmates you share with can edit the text, title, icon and cover, but only you can delete, move or re-share the page.

**Edit together, live.** When a page is shared, everyone who has it open sees the others' changes as they are typed, each with a colored cursor and name. The faces of the people on the page show next to the Share button.

**Study groups.** Click **Study groups** in the sidebar, then **New group**. Invite classmates by email under **Members**. Each one gets an invitation by email and in their 🔔 Inbox, and joins only when they click **Accept** (or says no with **Decline**). Until then, they show as **Invited** and see nothing of the group; you can cancel the invitation with ×. Invitations also wait at the top of the Study groups page. Each group has:

- a **group chat**,
- **deadlines** for the whole team; **Add to my assignments** copies one into your own Assignments under the course you choose,
- **shared pages**: in a page's Share window, tick the group, and every member can edit it.
- **meetings** (see *Meet on Zoom* below).

<p align="center"><img src="docs/screenshots/study-group.png" alt="A study group with its chat, a scheduled meeting, shared deadlines and members" width="900" /></p>

**A public link.** In the Share window, turn on **Share to web** and click **Copy link**. Anyone with the link can read the page, without an account, but nobody can change it. Turn it off and the link stops working.

**Meet on Zoom.** In a study group, the **Meetings** panel has **Start Zoom** (a call right now: it opens Zoom for you as the host) and **Schedule** (pick a date, time and length). The first time, StudyPilot asks you to **Link Zoom**: Zoom asks you to allow StudyPilot, then sends you back. Everyone in the group, you included, gets an email with the **Join** link and passcode and a calendar invitation (open it, or click *Add to calendar* in Outlook or Gmail, and the meeting is in your laptop's or phone's calendar with a 10-minute reminder). The 📅 button next to a meeting adds it to Google Calendar, Outlook or Apple Calendar. Everyone sees the meeting in the panel; a live meeting shows **Live now**. Prefer Teams or Google Meet? Choose **Paste a link** in Schedule. Unlink Zoom any time in Settings › Connected apps.

**Chat on a shared page.** Click **Chat** at the top of a shared page to talk with everyone who can open it: split the work, ask a question, say what you changed. A red number on the button shows new messages.

**Get a page back.** Click 🕘 (**Page history**) at the top of a page. StudyPilot keeps a copy before a big part of a page is removed (by you, a classmate or the AI) and every 15 minutes while it is edited, for 60 days. Pick a time, look at it, and click **Restore this version**; Ctrl+Z undoes it.

**Comment on a page.** Select some words and click **Comment** in the toolbar that appears, write your comment and press Enter. The words are highlighted in yellow; click them (or the 💬 button at the top of the page) to see the thread. Reply, **Resolve** (✓) when it is sorted out, or open the **Resolved** tab to see old threads.

<p align="center"><img src="docs/screenshots/notes-collab.png" alt="A shared study guide with a classmate on the page and a comment thread on highlighted words" width="900" /></p>

**Suggest edits to a page you can only view.** Click **Suggest edits** at the top of the page. A green bar shows that you are changing your own copy; change what you want, add a note and click **Send suggestion**. The owner gets a notification, opens **1 suggestion**, sees exactly what you changed and accepts or rejects it. Until then, you can withdraw it under **Your suggestions**.

<p align="center"><img src="docs/screenshots/suggested-edits.png" alt="Reviewing a suggested edit: the removed line in red, the new line in green, with Accept and Reject" width="900" /></p>

**Lock a page.** When a page is finished (a final study guide, say), open **⋯** and choose **Lock page**. Nobody, you included, can change it until you click **Unlock**.

**Inbox.** 🔔 **Inbox** in the sidebar collects everything that happened for you: pages shared with you, @mentions, comments, suggested edits, study groups and meetings. A blue dot marks what you have not opened yet; **Mark all read** clears the count. In the group chat and the page chat, hover a message and click 🙂 to react, and look under your latest message to see who has **seen** it. Group invitations have **Accept** and **Decline** right in the Inbox.

<p align="center"><img src="docs/screenshots/inbox.png" alt="The Inbox with mentions, comments, a suggested edit and people joining a group" width="760" /></p>

**Report something.** If a shared page, a public page or a chat message breaks the [community guidelines](https://gvsu-cis641-aistudyassistant.onrender.com/guidelines), click the 🚩 flag (next to the owner's name on a page, **Report** at the top of a public page, or next to the time of a message), choose a reason and click **Send report**. The person is not told who reported them.

### 15. Track things in a database

On the Notes start screen, pick **Assignment tracker** (or Reading list, Exam prep, Empty database), or type `/database` in any page. Click a cell to change it; click a column name to rename it, change its type, edit its options or sort by it; **+** at the end of the header adds a property. **+ New** adds a row. The tabs above the table are views: **By status** is a board where you drag cards from *Not started* to *Done*, **Calendar** puts each row on its due date. Click a tab's name again for its settings, or **+** for a new view. **Filter** and **Sort** apply to the view you are on, so one view can show only this week's exams. Click a card, or **Open** next to a name, to write notes inside that row.

<p align="center"><img src="docs/screenshots/database-table.png" alt="The Assignment tracker database as a table with status, due date and course" width="900" /></p>

<p align="center"><img src="docs/screenshots/database-board.png" alt="The same database as a board, grouped by status" width="900" /></p>

<p align="center"><img src="docs/screenshots/database-calendar.png" alt="The same database as a calendar of due dates" width="900" /></p>

Change a property's type or options from its column menu: **Select** and **Status** have colored options (type a new one to create it), **Person** picks someone who can open the database, **Number** can show percents or currency. **Properties** (⚙) chooses which columns a view shows. Share a database like any page; everyone it is shared with sees and edits the same rows. **⋯ › Export › CSV** downloads the rows for Excel or Google Sheets.

### 16. Find classmates

Click **People** in the sidebar. Click **Edit profile** to add your major, year and a few words about yourself (your name and picture are changed in Settings › Account). Under **People you may know** you see classmates from your school (the same school email, so mail.gvsu.edu and gvsu.edu count as one school), people in your study groups and contacts of your contacts, each with the reason. Click **Add**: they get an email and a notification, and choose **Accept** or **Decline** (in their 🔔 Inbox or on the People page). Search by name, or type someone's exact email. Open anyone's profile to see what you have in common, **Invite to a group** or **Block** them. In **Edit profile** you can hide your profile from people at your school and choose whether your course codes show.

### 17. Connect your calendars

Open **Courses** or **Study Schedule** and click **Connect a calendar**, then pick where your calendar is. The app shows how to copy its private link:

| Calendar | Where the link is |
|---|---|
| Blackboard | Calendar › ⚙ Calendar settings › Share calendar |
| Canvas | Calendar › Calendar Feed (bottom right) |
| Google Calendar | calendar.google.com › ⚙ Settings › your calendar › Integrate calendar › Secret address in iCal format |
| Outlook | Outlook on the web › ⚙ Settings › Calendar › Shared calendars › Publish a calendar › ICS link |
| Apple Calendar | Calendar app › right-click the calendar › Share Calendar › Public Calendar › copy the link |
| Moodle / other | Calendar › Export calendar › Get calendar URL, or any link ending in `.ics` |

Paste it and choose what to import: **deadlines** (courses and assignments, quizzes and exams) and/or **events** (classes, work and meetings, shown in grey in Study Schedule for the next 10 weeks). StudyPilot reads each calendar again every few hours, or when you press **Sync now**. **Disconnect** stops the updates and keeps the imported deadlines.

### 18. Send a message

Open someone's profile on the **People** page and click **Message**. If you are contacts, the chat starts right away. If not, your message is a **message request**: they get an email and find it under **Messages › Requests**, where they **Accept**, reply, or **Delete** it. You can send up to 3 messages until they answer.

### 19. Use StudyPilot from Claude or ChatGPT

Open **Connections** in the sidebar (under Dashboard) and click **Add** next to Claude, ChatGPT, Cursor or VS Code. Sign in to StudyPilot when the app asks and approve it. The button then turns into **Remove**. Now ask that app things like *"What's due this week?"* or *"Plan two study sessions for my STA 610 quiz"*: it reads your StudyPilot data and adds what you ask for. Remove the connection any time from the same page.

### 20. Papers and the notebook

On **Papers**, add a paper by its DOI, arXiv id or PDF. Open it to read and highlight, add notes and tags, or copy its citation (APA, IEEE, MLA, BibTeX). To ask questions, tick a few papers and open the **Notebook**: the answers use only those papers, and each number like **[2]** opens the PDF at the page it comes from.

### 21. Practice exams, flashcards and focus

- **Practice exams:** choose pages, files or text (or use *Make a practice exam* in a note page's **⋯** menu) and the AI writes an exam. Take it with a timer, see your grade and every answer explained, and find your weakest topics.
- **Flashcards:** make a deck by hand, or from a note page's **⋯** menu (*Make flashcards*). **Study now** shows the cards that are due; rate each one Again, Hard, Good or Easy.
- **Focus timer:** start it from the sidebar, optionally for a course or task, and click the full-screen button to choose a clock style and a background. Finished focus time counts toward your study hours.

## How the AI works

The AI recommendations are designed so that the language model **can never invent hours or dates**:

1. **Rules find the study gap** for every open task due in the next 14 days:
   `gap = hours needed − hours studied − hours planned`
2. **Rules rank the tasks and build the plan:** score = gap × priority × task type × urgency. The top three get a plan of study sessions of up to 2 hours each, placed before the deadline.
3. **A language model writes the message** from those numbers only. If the model is off, slow or gives an invalid answer, the app uses rule-based text instead.
4. **The student decides:** accepting adds the sessions to the schedule; dismissing hides the advice.

The **Ask AI** chat sends the model a short summary of the student's own data (courses, open tasks, the computed study gaps and planned sessions) with each question, plus a guide to the app's pages. When the student asks it to add or change something, the model asks the server to run a **tool** (add a course, add a task, plan a session, log time, update a task, write a note or add to one, search or read a note). The server checks every value, finds the course or task by name, saves the change for that student only, and returns the result to the model. Nothing can be deleted this way, and every change can be undone.

**AI in the notes** sends the page (as Markdown), the selected text and the chosen action to the server, which asks the model for Markdown only and streams it back. The editor shows it as a preview and turns it into real blocks only when the student clicks Insert or Replace.

The **Notes AI panel** sends the page as a list of blocks, each with its ID, plus the conversation and any attached files. The model answers, or changes the page with four tools: edit a block, insert blocks, delete a block, or rewrite the page. The server checks every change (the block must exist on that page) and streams it to the browser, which applies it to the editor right away, highlights it, and keeps a copy of the page from before the answer, so **Undo** restores it exactly. Thumbs up / down are saved, so the team can see which answers help.

**Long files** are read whole in the browser (up to about 250 pages). The server cuts them into pieces of about 1,800 characters that keep their page or slide number, and with each question sends the AI the pieces that matter: the whole file if it fits, otherwise the best matches for the question (BM25 search), the start of the file and any page or slide that is named, or pieces spread over the whole file for a summary or quiz.

Any OpenAI-compatible model works: Google Gemini (free, used online, through its OpenAI-compatible address), with [Groq](https://console.groq.com) (gpt-oss-120b) as an automatic backup when Gemini is overloaded, slow or out of free requests (overloaded requests are tried again first, and long requests are shortened to fit the backup's free plan), OpenAI, or a local model through [Ollama](https://ollama.com). Without a model, the app still works and uses rule-based text; only the chat is turned off.

## Tech stack

| Part | Technology |
|---|---|
| Front end | React 18, Vite, React Router, plain CSS, PDF.js for reading attached PDFs, [BlockNote](https://www.blocknotejs.org) (with Mantine) for the Notion-style notes editor, Shiki for code colors |
| Running code | [Pyodide](https://pyodide.org) (Python in WebAssembly), [sql.js](https://sql.js.org) (SQLite), web workers and a sandboxed iframe, all in the browser |
| Back end | Node.js 22, Express 5, JSON Web Token login, bcrypt password hashing, Multer file uploads |
| Database | MongoDB (MongoDB Atlas online), Mongoose |
| File storage | S3-compatible cloud storage (Backblaze B2 online, Cloudflare R2 supported) through the AWS SDK, with MongoDB as the fallback |
| AI app connector | Model Context Protocol (MCP) server with OAuth 2.1 sign-in, for Claude, ChatGPT, Cursor and VS Code |
| AI | Any OpenAI-compatible chat API with tool calling (Google Gemini online, Groq as automatic backup); a vision model for pictures; BM25 search over long files |
| Voice | The browser's Web Speech API (speech to text and text to speech) |
| Email and notifications | Brevo email API (password reset and reminder emails), Web Push with VAPID keys (`web-push`), a GitHub Actions schedule that wakes the server every 30 minutes |
| Hosting | Render (one web service serves the API and the built React app) |
| Phone and desktop app | Installable web app (web app manifest, service worker, one-click install button); Android and Windows store packages made with PWABuilder |
| Local deployment | Docker Compose (MongoDB, API, and nginx serving the app) |

## Team Members and Roles

* [Ali Belhrak](https://github.com/alibelhrak/CIS641-HW2-Belhrak) (Project Manager, Analyst, Designer, Developer)

## Prerequisites

* [Git](https://git-scm.com/)
* **Either** [Docker Desktop](https://www.docker.com/products/docker-desktop/) (simplest: runs everything with one command)
* **Or** [Node.js 22](https://nodejs.org/) and a MongoDB database (a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster or a local MongoDB)
* Optional: a free [Groq](https://console.groq.com) API key (or [Ollama](https://ollama.com)) for the AI text and the chat
* Optional: a free [Brevo](https://www.brevo.com) account to send password reset emails

## Run Instructions

There are three ways to use StudyPilot. To try it, use the live app; to run your own copy, use Docker; to change the code, use Node.js.

### Option 0: Use it without installing anything

Open <https://gvsu-cis641-aistudyassistant.onrender.com> in Chrome, Edge, Firefox or Safari and create an account. The first visit can take about a minute while the free server wakes up. To install it as an app, click **Download app** in the sidebar, or on Windows get it from the [Microsoft Store](https://apps.microsoft.com/detail/9PJZX6KSS8TH).

### Option 1: Docker (one command)

1. Install [Git](https://git-scm.com/) and [Docker Desktop](https://www.docker.com/products/docker-desktop/), and start Docker Desktop.
2. Download the project and start it. On Windows (Command Prompt):
   ```
   git clone https://github.com/alibelhrak/GVSU-CIS641-AIStudyAssistant.git
   cd GVSU-CIS641-AIStudyAssistant\src
   copy .env.example .env
   docker compose up -d --build
   ```
   On macOS or Linux (Terminal):
   ```
   git clone https://github.com/alibelhrak/GVSU-CIS641-AIStudyAssistant.git
   cd GVSU-CIS641-AIStudyAssistant/src
   cp .env.example .env
   docker compose up -d --build
   ```
   The first build takes a few minutes. Docker starts three containers: MongoDB (`mongo`), the API (`server`) and the web app (`client`).
3. Open <http://localhost:8080>, create an account, add a course, then add an exam with the study hours it needs. The Dashboard shows the recommendation. Without email settings, the 6-digit sign-up code is printed in the API log: run `docker compose logs server` to see it.
4. Optional: to turn on the AI text and Ask AI, open `src/.env` in a text editor, fill in the AI settings (see the comments in the file), and run `docker compose up -d` again.
5. To stop StudyPilot, run `docker compose down` in the `src` folder. Your data is kept for the next start.

### Option 2: Node.js (for development)

1. Install [Git](https://git-scm.com/), [Node.js 22](https://nodejs.org/) and either a local MongoDB or a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster.
2. Clone the repository as in Option 1, then create `src/server/.env` with at least:
   ```
   MONGO_URI=your MongoDB connection string
   JWT_SECRET=any long random text
   ```
   To turn on the AI text and Ask AI, also add (Gemini, free key from aistudio.google.com):
   ```
   LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
   LLM_API_KEY=your Gemini key
   LLM_MODEL=gemini-3.5-flash-lite
   CHAT_MODEL=gemini-3.8-flash
   VISION_MODEL=gemini-3.5-flash-lite
   LLM_REASONING_EFFORT=low
   ```
   Optional backup, used automatically when the main service is out of free requests (Groq, free key from console.groq.com):
   ```
   LLM_BACKUP_BASE_URL=https://api.groq.com/openai/v1
   LLM_BACKUP_API_KEY=your Groq key
   LLM_BACKUP_MODEL=openai/gpt-oss-120b
   LLM_BACKUP_VISION_MODEL=qwen/qwen3.8-27b
   ```
   Never commit the `.env` file; it holds your keys.
3. Start the API (port 5000):
   ```
   cd src/server
   npm install
   npm run dev
   ```
4. In a second terminal, start the web app (port 5173):
   ```
   cd src/client
   npm install
   npm run dev
   ```
5. Open <http://localhost:5173>. Without email settings, the sign-up code is printed in the API terminal.

All settings (AI, email, push notifications, Zoom and others) are listed in the [developer guide](src/README.md#settings).

### Run the tests

```
cd src/server
npm install
npm test
```

### Troubleshooting

| Problem | Fix |
| --- | --- |
| `docker: command not found` or "Cannot connect to the Docker daemon" | Start Docker Desktop and wait until it says it is running, then try again. |
| Port 8080 is already in use | Change `APP_PORT` in `src/.env` (for example to `8081`) and open that port instead. |
| The API stops with a MongoDB error (Node.js) | Check `MONGO_URI`. For Atlas, allow your IP address under Network Access. |
| The AI says it is turned off | The AI settings are empty. The app still works with rule-based recommendations; add the AI settings to turn on Ask AI. |
| The live app keeps loading | The free server is waking up. Wait about a minute; the page loads by itself. |

## Project Documents and Artifacts

* [Software Requirements Specification (Final)](docs/software_requirements_specification_final.md): requirements, change management plan, traceability and links to every artifact
* [Software Requirements Specification (Midterm)](docs/software_requirements_specification.md)
* [Project Proposal](docs/proposal-template.md) ([PDF version](docs/project_proposal.pdf))
* [Midterm Presentation](docs/AI_Study_Assistant_Midterm.pptx), [Final Presentation (PDF)](docs/StudyPilot_CIS641_Final_Presentation.pdf) and [Product Presentation](docs/StudyPilot_Presentation.pptx)
* [Use Case Diagrams](artifacts/use_case_diagram.md)
* [Activity Diagrams](artifacts/activity_diagrams.md)
* [Class and Object Diagrams (final design)](artifacts/class_diagrams_hw5.md)
* [UML Class Diagram (midterm design)](artifacts/class_diagram.md)
* [CRC Cards](artifacts/crc_cards.md)
* [Sequence Diagram](artifacts/sequence_diagram.md)
* [State Machine Diagram](artifacts/state_machine_diagram.md)
* [Developer Guide](src/README.md): settings, API routes, deployment and project structure
