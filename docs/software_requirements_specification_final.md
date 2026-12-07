# StudyPilot: Software Requirements Specification (Final)

**Project:** StudyPilot, the AI Study Assistant  
**Course:** CIS 641 System Analysis and Design, Grand Valley State University  
**Team:** Ali Belhrak  
**Live app:** <https://gvsu-cis641-aistudyassistant.onrender.com>

## Contents

* [Overview](#overview)
* [Software Requirements](#software-requirements)
  * [Functional Requirements](#functional-requirements)
  * [Non-Functional Requirements](#non-functional-requirements)
* [Change Management Plan](#change-management-plan)
* [Traceability Links](#traceability-links)
* [Software Artifacts](#software-artifacts)

# Overview

This document is the final Software Requirements Specification (SRS) for StudyPilot, a web application that helps university students keep their courses, deadlines, study schedule, materials and notes in one place, and that uses AI to recommend what to study next, to answer questions about their own work and to help them write notes. It updates the [midterm SRS](software_requirements_specification.md) so that the requirements match the finished product, adds a change management plan for bringing StudyPilot into an organization, links every requirement to the design artifacts that realize it, and links to all of the project's artifacts.

# Software Requirements

This section lists what StudyPilot must do (functional requirements) and how well it must do it (non-functional requirements). The functional requirements are grouped into 9 feature areas and the non-functional requirements into 6 quality areas, each with at least five requirements (67 functional and 35 non-functional in total). Every requirement has a unique ID (FR*n* or NFR*n*) that is used in the [traceability tables](#traceability-links), and every requirement is written so that it can be checked by a test or a demonstration. "The system" means the StudyPilot web app together with its server, and "student" means any signed-in user.

## Functional Requirements

### User Accounts

Signing up, signing in and controlling one's own account.

| ID | Requirement |
| :-------------: | :---------- |
| FR1 | The system shall allow a person to create an account with a name, an email address and a password of at least 8 characters, after the person confirms that they are 13 or older and accepts the Terms of Service. |
| FR2 | The system shall send a 6-digit code to the new account's email address and shall keep the account locked until the correct code is entered. |
| FR3 | The system shall allow a student with a verified email address to sign in with their email address and password, and to sign out. |
| FR4 | The system shall allow a student who forgot their password to request an emailed link that sets a new password; the link shall work only once and shall expire after 30 minutes. |
| FR5 | The system shall allow a student to change their name, profile picture and password, and to change their email address after confirming a code sent to the new address. |
| FR6 | The system shall allow a student to sign out of every other device on which they are signed in. |
| FR7 | The system shall allow a student to download all of their data and to delete their account together with all of its data. |

### Courses and Course Materials

The courses a student takes and the files and links kept with each course.

| ID | Requirement |
| :-------------: | :---------- |
| FR8 | The system shall allow a student to add a course with a course code, a course name, a color and an optional weekly study goal in hours. |
| FR9 | The system shall allow a student to edit a course's code, name, weekly study goal and color. |
| FR10 | The system shall allow a student to delete a course, which shall move the course and its tasks, study sessions and materials to the Trash. |
| FR11 | The system shall allow a student to upload up to 10 files at a time to a course, each up to 20 MB. |
| FR12 | The system shall allow a student to save web links to a course. |
| FR13 | The system shall allow a student to open, download and delete each material of a course. |

### Assignments, Exams and Study Schedule

The work a student has to do and the time they plan for it.

| ID | Requirement |
| :-------------: | :---------- |
| FR14 | The system shall allow a student to add a task to a course with a title, a type (assignment, exam, quiz, project or reading), a due date, a priority (high, medium or low) and the number of study hours it needs. |
| FR15 | The system shall allow a student to edit a task, mark it as done and delete it. |
| FR16 | The Dashboard shall list the student's open tasks that are due in the next 14 days, ordered by due date, and shall mark tasks whose due date has passed as overdue. |
| FR17 | The system shall allow a student to add a study session with a course, a date, a start time, a length in hours and a note. |
| FR18 | The system shall show the student's study sessions on a weekly calendar, together with the deadlines that fall in that week. |
| FR19 | The system shall allow a student to mark a study session as done, edit it and delete it. |
| FR20 | For each course, the Dashboard shall show the hours studied in the last 7 days next to the course's weekly study goal. |
| FR21 | The system shall allow a student to log study time for a course without a planned session. |

### AI Study Recommendations

The advice on what to study next, and the plan that comes with it.

| ID | Requirement |
| :-------------: | :---------- |
| FR22 | For each open task due in the next 14 days, the system shall compute the study gap as the hours the task needs minus the hours already studied for its course minus the hours already planned for it. |
| FR23 | The system shall recommend at most 3 tasks whose study gap is at least 45 minutes, ranked by the gap, the task's priority, the task's type and the number of days left. |
| FR24 | Each recommendation shall include a plan of study sessions, each at most 2 hours long, placed on the days before the due date and adding up to the study gap. |
| FR25 | Each recommendation shall show a short message and the reason for it, including the hours needed, studied and planned and the days left. |
| FR26 | The system shall allow a student to accept a recommendation, which shall add its planned sessions to the study schedule. |
| FR27 | The system shall allow a student to dismiss a recommendation, which shall hide it until its study gap changes. |

### Ask AI Study Coach

The chat in which a student talks to an AI coach that knows their own planner.

| ID | Requirement |
| :-------------: | :---------- |
| FR28 | The system shall allow a student to chat with an AI study coach whose answers take into account the student's courses, open tasks, study gaps and planned sessions. |
| FR29 | When the student asks for it, the AI coach shall add courses, tasks and study sessions, log study time, update tasks, and search, read, create and add to the student's notes. |
| FR30 | Every change made by the AI coach shall be shown in the chat with an Undo button that reverses it. |
| FR31 | The AI coach shall not be able to delete any of the student's data. |
| FR32 | The system shall allow a student to attach files to a question, including PDF, Word, PowerPoint, Excel, OpenDocument, EPUB, RTF, ZIP, text and code files, and pictures. |
| FR33 | The system shall allow a student to dictate a question with the microphone and to use a voice mode in which the answers are read aloud. |
| FR34 | The system shall save every conversation and allow the student to reopen or delete it. |

### Notes

Notion-style pages in which students write and organize what they learn.

| ID | Requirement |
| :-------------: | :---------- |
| FR35 | The system shall allow a student to create note pages with sub-pages, an icon, a cover, a course tag and a folder, and to mark pages as favorites. |
| FR36 | Typing "/" in a page shall open a menu of blocks that includes headings, lists, to-do items, tables, code, quotes, pictures, callouts, equations, columns and embeds. |
| FR37 | The system shall allow a student to merge and split table cells, color cells, add a header row and change column widths. |
| FR38 | Dropping or importing an Excel or CSV file into a page shall insert its sheets as tables, a Word or Markdown file as formatted text, and a code file as a code block; any other file up to 10 MB shall be stored with the page. |
| FR39 | The system shall run Python, JavaScript, SQL and HTML code blocks in the student's browser and show the output below the block. |
| FR40 | The system shall allow a student to create a database page whose rows have properties and can be shown as a table, a board, a calendar or a gallery, and to export its rows as CSV. |
| FR41 | The system shall allow a student to export a page as a PDF, a Word document or a Markdown file. |
| FR42 | Quick Find (Ctrl+K, or Cmd+K on a Mac) shall search the text of every page the student can open, along with their tasks, courses and study groups. |

### AI in Notes

AI help inside the notes editor.

| ID | Requirement |
| :-------------: | :---------- |
| FR43 | When a student selects text, the system shall offer AI actions to improve, shorten, explain, translate or turn the text into a table, and shall show the result as a preview that the student can replace, insert, try again or discard. |
| FR44 | The "/" menu shall offer the AI commands Continue writing, Summarize, Key takeaways, Practice quiz and Flashcards. |
| FR45 | The Notes AI panel shall answer questions about the open page and about files that the student attaches to the question. |
| FR46 | When a student asks the Notes AI panel to change the page, each change shall be listed as a step and highlighted in the page, and one Undo shall restore the page as it was before the answer. |
| FR47 | The Notes AI panel shall be able to read the tables in a page and change their header row, cell colors, column widths and merged cells. |
| FR48 | The system shall allow a student to rate each AI answer with a thumbs up or a thumbs down and shall save the rating. |

### Collaboration and Study Groups

Working on notes and studying together with classmates.

| ID | Requirement |
| :-------------: | :---------- |
| FR49 | The system shall allow the owner of a page to share it by email with another StudyPilot user as Can view or Can edit, and to share it with a study group. |
| FR50 | The system shall allow the owner of a page to turn on a public read-only link that anyone can open without an account. |
| FR51 | Everyone who can edit a shared page shall see the others' changes as they are typed, with each person's cursor and name. |
| FR52 | The system shall allow anyone who can open a page to comment on selected words, reply to a comment and resolve the thread. |
| FR53 | The system shall allow a person who can only view a page to suggest edits, which the owner shall see line by line and be able to accept or reject. |
| FR54 | The system shall keep earlier versions of each page and allow anyone who can edit the page to restore one. |
| FR55 | The system shall allow the owner to lock a page so that nobody, the owner included, can change it until it is unlocked. |
| FR56 | The system shall allow a student to create a study group and invite classmates, who shall join only after accepting the invitation; a group shall have at most 50 members. |
| FR57 | Each study group shall have a group chat, shared deadlines that each member can copy into their own tasks, and shared pages; each shared page shall have its own chat; both chats shall support emoji reactions and a "Seen by" line. |
| FR58 | The system shall allow a group member to start a Zoom meeting at once or schedule one for later, and shall email every member the join link with a calendar invitation. |
| FR59 | The Inbox shall list pages shared with the student, mentions, comments, suggested edits, group invitations and meetings, with a count of unread items. |
| FR60 | The system shall allow any user to report a shared page, a public page or a chat message, and shall send the report to the moderator, who can take the content down. |

### Reminders, Trash and Personalization

Keeping students on schedule, protecting them from mistakes and fitting the app to them.

| ID | Requirement |
| :-------------: | :---------- |
| FR61 | The system shall allow a student to turn on a morning summary of their priorities, deadline alerts, study-session alerts and a Sunday progress email, each delivered by email and as a push notification. |
| FR62 | The system shall send each reminder at the right time in the student's own time zone and shall not send the same reminder twice. |
| FR63 | Deleting a course, task, study session, logged time, material, note or Ask AI conversation shall move it to the Trash, with an Undo button shown right after deleting. |
| FR64 | The system shall allow a student to restore an item from the Trash within 30 days, after which it shall be deleted permanently. |
| FR65 | The system shall allow a student to use the whole app in English, French, Spanish, Arabic, Chinese or Hindi, and the AI answers, recommendations and emails shall follow the chosen language. |
| FR66 | The system shall allow a student to choose a theme (Light, Dark, Paper, Midnight or System), an accent color, a font, a text size, a time zone, the first day of the week and a start page. |
| FR67 | The system shall allow a student to install StudyPilot as an app on a computer or phone from the browser, and on Windows from the Microsoft Store. |

## Non-Functional Requirements

### Security and Privacy

How the system protects accounts and personal data.

| ID | Requirement |
| :-------------: | :---------- |
| NFR1 | The system shall store passwords only as bcrypt hashes and never as plain text. |
| NFR2 | Every request for a student's data shall require a signed sign-in token, and a token shall expire 7 days after sign-in. |
| NFR3 | A student shall only be able to read or change their own data and the pages and groups that were shared with them; any other request shall be refused. |
| NFR4 | A verification code shall stop working after 5 wrong attempts, and the system shall send at most one code per minute and five codes per hour to an account. |
| NFR5 | Changing the password or choosing "sign out of other devices" shall make every earlier sign-in token invalid. |
| NFR6 | Requests to the AI model for recommendation text shall contain only course codes, task titles, task types, priorities, hour counts and day counts, and no names or email addresses. |
| NFR7 | Files stored in notes shall be reachable only through signed links, and secret keys shall be kept in environment variables and never committed to the repository. |

### Performance and Availability

How fast and how reliably the system responds.

| ID | Requirement |
| :-------------: | :---------- |
| NFR8 | When the server is running, the Dashboard shall show a student's data within 2 seconds for a student with up to 200 tasks. |
| NFR9 | When the free server has gone to sleep, the app shall show a waiting screen and finish loading within 100 seconds without the student having to reload the page. |
| NFR10 | During live co-editing, a change shall appear on the other editors' screens within 1 second on a typical broadband connection. |
| NFR11 | Ask AI and the Notes AI panel shall show their answers as they are generated, instead of waiting for the full answer. |
| NFR12 | A reminder shall be sent no later than 15 minutes after its scheduled time. |
| NFR13 | The system shall limit files in notes to 10 MB each and 100 MB per student, and a database to 2,000 rows, so that one student cannot fill the shared database. |

### Usability and Accessibility

How easy the system is to learn and use for every student.

| ID | Requirement |
| :-------------: | :---------- |
| NFR14 | A new student shall be able to add their first course and first exam within 2 minutes without reading instructions. |
| NFR15 | Every page shall be usable on a phone screen 375 pixels wide as well as on a computer, without horizontal scrolling. |
| NFR16 | The interface shall be fully translated into the six supported languages, and Arabic shall be shown right to left. |
| NFR17 | Tasks that are overdue or due within 2 days shall be marked with a text label as well as a color, so that the meaning does not depend on color alone. |
| NFR18 | The app shall respect the "reduce motion" setting and shall offer small, default and large text sizes. |
| NFR19 | The main actions shall have keyboard shortcuts, and all shortcuts shall be listed in Settings. |

### AI Reliability and Transparency

How the AI features stay correct, explainable and under the student's control.

| ID | Requirement |
| :-------------: | :---------- |
| NFR20 | All hours, dates and rankings in recommendations shall be computed by rules; the AI model shall only write the wording and shall not change any number. |
| NFR21 | If the AI model is turned off, does not answer within 30 seconds or returns an invalid answer, the system shall use rule-based recommendation text and keep working. |
| NFR22 | Every recommendation shall state the numbers it is based on, so that the student can check it. |
| NFR23 | The server shall check every change requested by an AI model (the course or page exists, the values are valid and the student is allowed to change it) before saving it. |
| NFR24 | No AI change to a page shall be saved without being shown to the student as a preview or as a highlighted change that can be undone. |
| NFR25 | The system shall work with any OpenAI-compatible AI service, chosen by changing environment variables and without changing code. |

### Data Integrity and Recoverability

How the system protects students' work from loss.

| ID | Requirement |
| :-------------: | :---------- |
| NFR26 | Notes shall be saved automatically while the student types, without a Save button. |
| NFR27 | The system shall save a version of a page before a large part of it is removed and at most every 15 minutes while it is being edited. |
| NFR28 | When two people edit the same page at the same time, the system shall merge their changes without losing either person's text. |
| NFR29 | Undoing an AI change shall restore the page exactly as it was before that change. |
| NFR30 | Deleting a course shall move its tasks, sessions and materials to the Trash with it, and restoring the course shall restore them as well. |

### Portability and Maintainability

Where the system runs and how it is built, tested and changed.

| ID | Requirement |
| :-------------: | :---------- |
| NFR31 | The web app shall work in the current versions of Chrome, Edge, Firefox and Safari on Windows, macOS, Android and iOS. |
| NFR32 | The installed app and the Microsoft Store app shall open the same website, so that every deployed update reaches all users without a new download. |
| NFR33 | The whole system (database, API and web app) shall start on a developer's computer with one Docker Compose command. |
| NFR34 | The server shall have automated tests that run with `npm test`, and all of them shall pass before a change is deployed. |
| NFR35 | Every setting that differs between computers (database, AI service, email, push and Zoom keys) shall be read from environment variables listed in the developer guide. |

# Change Management Plan

This section describes how StudyPilot will be brought into everyday use at a customer organization, and how it will stay useful once it is there. The customer we plan for is a university's academic support office, such as a center for tutoring and student success, that wants its students and staff to plan their studies with StudyPilot. Many people in such an office are hesitant about a new tool: tutors and advisors already have their own spreadsheets and habits, students already juggle a learning management system, email, calendars and note apps, and the IT department worries about privacy, accounts and support. The plan therefore treats adoption as a change in how people work, not as a software installation. It has six parts: preparing the organization, training people, integrating StudyPilot with the customer's ecosystem, rolling it out in phases, resolving issues, and measuring whether the change is working.

## 1. Preparing the organization

1. **Find a sponsor and a working group.** Before any rollout, we will ask the director of the office to sponsor the project and to name a small working group: one advisor or tutor, one IT staff member, one accessibility or disability services contact, and two student representatives. The working group meets with us every two weeks during the rollout. It decides the pilot scope, approves the training material and is the first place where concerns are raised. A visible sponsor matters because hesitant staff adopt a tool faster when their own leadership asks for it and uses it.
2. **Agree on the problem and on what success looks like.** In a kickoff workshop we will collect the office's current pain points, for example students who start studying for exams too late, advisors who cannot see a student's workload, and tutoring sessions spent on planning instead of on content. We will turn them into three to five measurable goals (see part 6), so that the rollout is judged by the office's own problems rather than by the number of features StudyPilot has.
3. **Review privacy and security first.** IT and the privacy office receive the data flow before the pilot starts: what is stored in the database, what is sent to the AI model (for recommendations, only course codes, task titles, hours and day counts, see NFR6), where the servers run and how data is exported and deleted (FR7). Student records are protected by FERPA, so we will sign a data processing agreement, switch to an AI provider and a hosting region that the university approves (NFR25 allows this without code changes), and document how a student's data is removed when they leave. Settling these questions early removes the most common reason that IT departments block a new tool.
4. **Communicate the reason for the change.** The sponsor announces the pilot with a short message that explains why the office is trying StudyPilot, what stays the same (students keep their learning management system and their calendar), what is optional, and where to ask questions. We will repeat the message at staff meetings and in student newsletters, because people need to hear the reason for a change several times before they act on it.

## 2. Training people to use it

Different people need different training, so the program has four tracks. All material is short, practical and built around the office's real tasks.

1. **Champions (train the trainers).** We will train 6 to 10 champions, usually experienced peer tutors and one or two advisors, in two 90-minute hands-on sessions. They learn every feature that the office will use, the most common problems and how to report an issue. Champions then support their colleagues and the students they tutor. Peer support works better than a help desk for hesitant users, because people ask a colleague questions they would not send to IT.
2. **Staff workshops.** Advisors and tutors attend one 60-minute workshop in a computer lab. Each person creates a test student account, adds courses and an exam, accepts a recommendation, shares a note page with a colleague and uses Ask AI. The workshop ends with a short checklist of tasks that each person completes on their own during the following week, with a champion available for help. Staff also learn what StudyPilot does not do (it does not grade or replace advising), which lowers the fear that the tool will replace their judgment.
3. **Student onboarding.** Students learn in the moments when they need the tool: a 10-minute demonstration at orientation and in first-year seminars, a one-page quick-start guide with a QR code to the app and to the Microsoft Store listing, and the step-by-step [user guide](../README.md#how-to-use-the-app) in the README. Inside the app, the Dashboard explains each recommendation with its numbers (FR25), so students learn how the planner thinks by using it. Tutors walk new students through their first week's plan during a regular tutoring session.
4. **Self-service help.** We will record three-minute screen videos for the ten most common tasks (sign up, add an exam, accept a recommendation, use Ask AI, share a page, start a study group and so on), keep a frequently asked questions page that grows from real support requests, and hold open office hours twice a week during the first month. All material is available in the six languages the app supports (FR65), which matters for international students.

We will measure training by doing, not by attendance: after each workshop, the share of participants who completed the checklist tasks shows whether the training worked, and tasks that many people fail become the topic of the next video or a change to the app.

## 3. Integrating with the customer's ecosystem and software

A tool that lives outside a person's daily software is abandoned quickly. StudyPilot will fit into the systems the office already uses, in the following steps.

1. **Accounts and sign-in.** In the pilot, students sign up with their university email address and confirm it with a code (FR1, FR2). For the full rollout we will add single sign-on with the university's identity provider (SAML or OpenID Connect through Microsoft Entra ID or Okta), so that students use their existing university password and accounts are closed automatically when a student leaves. Until then, sign-up can be limited to the university's email domain.
2. **Learning management system and calendars.** Students should not have to type their deadlines twice. We will import assignment due dates from the learning management system (Blackboard or Canvas) through the course calendar feed (iCalendar), and later through an LTI 1.3 integration so that StudyPilot opens inside a course. Study sessions and group meetings are already exported to Google, Outlook and Apple calendars (FR58), and we will add a personal calendar feed so that the student's whole study plan appears in the calendar they already check.
3. **Communication and documents.** Group meetings already work with Zoom, Microsoft Teams and Google Meet links (FR58), reminders already arrive by email and push notification (FR61), and notes already import and export Word, Excel, PDF and Markdown files (FR38, FR41) and embed Google Docs, Slides and other content (FR36). We will configure the email sender with the university's domain, so that messages are trusted and do not land in spam.
4. **Hosting and operations.** For the pilot, StudyPilot runs on a paid always-on server, so that nobody waits for a sleeping server (NFR9), with a managed MongoDB database and daily backups. For the full rollout, IT can choose between our hosted service and running it on university infrastructure with the provided Docker setup (NFR33) and environment settings (NFR35). Logs and uptime are monitored, and IT receives a status page.
5. **Accessibility and devices.** Before the rollout, the accessibility contact tests StudyPilot with a screen reader and with keyboard only against WCAG 2.1 AA, and we fix what they find. StudyPilot already runs on phones and computers in every current browser (NFR15, NFR31) and can be installed from the Microsoft Store on university-managed Windows computers (FR67, NFR32), which lets IT deploy it like any other application.
6. **Data ownership.** Students can export all their data at any time (FR7). At the end of the agreement, or if the office decides to stop, we deliver a full export and delete the data, so the customer is never locked in.

## 4. Rolling it out in phases

| Phase | Time | Who | Goal and exit criteria |
| --- | --- | --- | --- |
| 0. Preparation | Weeks 1 to 4 | Working group, IT, privacy office | Privacy review signed, always-on hosting ready, training material approved |
| 1. Pilot | Weeks 5 to 12 (one half semester) | Champions, 5 tutors, about 100 volunteer students | 70% of pilot students active weekly, no open critical issues, positive feedback from tutors |
| 2. Expansion | Next semester | All tutoring and advising staff, first-year seminars | Single sign-on and calendar feed live, 1,000 active students, support load stable |
| 3. Full adoption | Following year | All students who want it | StudyPilot part of orientation and of the office's standard advice |

Each phase ends with a review meeting of the working group. We move to the next phase only when its exit criteria are met, and we are ready to pause and fix problems rather than push a tool that is not ready. Students can keep using their old methods throughout; StudyPilot is offered, not forced, which reduces resistance.

## 5. Making sure that discovered issues are resolved

1. **Easy ways to report a problem.** Users report problems in three ways: a "Report a problem" form that we will add to the app for the pilot, which attaches the page and browser version automatically, the champions, and a support email address. Students can also rate every AI answer (FR48) and report inappropriate shared content (FR60), which reaches a moderator. Every report is copied into a single issue tracker (GitHub Issues), so nothing is lost in someone's inbox.
2. **Triage with clear priorities.** Every business day, a team member sorts new issues by severity and replies to the reporter.

   | Severity | Example | First response | Target fix |
   | --- | --- | --- | --- |
   | Critical | App down, data loss, security or privacy problem | 1 hour | Same day; workaround or rollback within 4 hours |
   | High | A main feature is broken for many users, such as reminders not sent | 1 business day | 3 business days |
   | Medium | A feature is broken with a workaround | 2 business days | Next regular release |
   | Low | Wording, cosmetic or a suggestion | 1 week | Planned with the working group |

3. **Safe fixes.** Every fix is made on its own branch, reviewed, and checked by the automated tests (NFR34) before it is deployed, first to a test server used by the champions and then to production. Because the installed and Microsoft Store apps open the same website (NFR32), a fix reaches every user as soon as it is deployed, with no download. If a release causes a problem, we roll back to the previous version within minutes. Users' work is protected while issues are fixed: notes save automatically and keep a version history (NFR26, NFR27), and deleted items stay in the Trash for 30 days (FR64).
4. **Closing the loop.** The reporter is told when their issue is fixed, short release notes are posted in the "What's new" list of the README, and a monthly summary goes to the working group. Issues that come back often lead to a new video, a change in the training, or a new requirement in this SRS, so the same problem is fixed at its cause.
5. **Watching instead of waiting.** Uptime monitoring checks the app every 5 minutes, server errors are logged and reviewed every week, and the AI features fall back to rule-based text if the AI service fails (NFR21), so most problems are found before users report them.

## 6. Measuring adoption and keeping the change going

The working group reviews a small dashboard every month: weekly active students and staff, the share of students who planned at least one study session in the week before an exam, the share of recommendations accepted, the number and severity of open issues, and the results of a two-question survey ("How useful is StudyPilot?" and "What should change?"). We also compare outcomes the office cares about, such as on-time submission rates and tutoring visits spent on content rather than on planning, between pilot students and other students. Champions are recognized for their help, successful study plans are shared as short stories in the newsletter, and the training material is updated every semester. When the numbers show that a group is not adopting StudyPilot, we talk to that group to find out why and adjust the plan, because lasting change comes from fixing the reasons people hesitate, not from asking them more often.

# Traceability Links

This section links the project's design artifacts to the requirements they realize. Each table lists every artifact of one kind with the IDs of its requirements, so that a change to a requirement shows which diagrams must be checked, and a diagram element without a requirement shows either a design that should be revised or a missing requirement. Ranges such as FR8–10 include every requirement in between. The last table goes the other way: it lists every requirement with the artifacts that cover it, and TBD where no artifact covers it yet.

## Use Case Diagram Traceability

Use cases come from the [use case diagrams](../artifacts/use_case_diagram.md).

| Artifact ID | Artifact Name | Requirement ID |
| :-------------: | :---------- | :---------- |
| UC1 | Create an account and verify the email | FR1, FR2, NFR1, NFR4 |
| UC2 | Sign in and reset a password | FR3, FR4, FR6, NFR2, NFR5 |
| UC3 | Manage courses | FR8–10, FR20, NFR8, NFR14 |
| UC4 | Upload course materials | FR11–13 |
| UC5 | Manage assignments and exams | FR14–16, NFR17 |
| UC6 | Plan study sessions | FR17–19, FR21 |
| UC7 | Get a study recommendation | FR22–25, NFR6, NFR20–22 |
| UC8 | Accept or dismiss a recommendation | FR26, FR27 |
| UC9 | Chat with Ask AI | FR28–31, FR33, FR34, NFR11, NFR23, NFR25 |
| UC10 | Attach a file to a question | FR32 |
| UC11 | Write notes | FR35–42, NFR13, NFR26 |
| UC12 | Use AI in a note | FR43–48, NFR11, NFR24, NFR29 |
| UC13 | Share a page and edit it together | FR49–55, FR59, NFR10, NFR27, NFR28 |
| UC14 | Run a study group | FR56, FR57, FR59 |
| UC15 | Schedule a group meeting | FR58 |
| UC16 | Receive reminders | FR61, FR62, NFR12 |
| UC17 | Restore from the Trash | FR63, FR64, NFR30 |
| UC18 | Report shared content | FR60 |
| UC19 | Review a report | FR60 |

## Class Diagram Traceability

Classes come from the [final class diagrams](../artifacts/class_diagrams_hw5.md) and the [midterm class diagram](../artifacts/class_diagram.md).

| Artifact Name | Requirement ID |
| :---------- | :---------- |
| [User](../artifacts/class_diagrams_hw5/02_User_class.png) | FR1–7, FR65, FR66, NFR1–5 |
| [Course](../artifacts/class_diagrams_hw5/04_Course_class.png) | FR8–10, FR20 |
| [Task](../artifacts/class_diagrams_hw5/06_Task_class.png) | FR14–16, NFR17 |
| [StudySession](../artifacts/class_diagrams_hw5/08_StudySession_class.png) | FR17–19, FR26 |
| [StudyPlanner](../artifacts/class_diagrams_hw5/10_StudyPlanner_class.png) | FR22–27, FR29, NFR6, NFR20–23 |
| [Note](../artifacts/class_diagrams_hw5/12_Note_class.png) | FR35–42, FR49–55, NFR7, NFR26–29 |
| [StudyGroup](../artifacts/class_diagrams_hw5/14_StudyGroup_class.png) | FR49, FR56–58 |
| [ChatMessage](../artifacts/class_diagrams_hw5/16_ChatMessage_class.png) | FR57, FR60 |
| [GroupMessage](../artifacts/class_diagrams_hw5/18_GroupMessage_class.png) | FR57 |
| [NoteMessage](../artifacts/class_diagrams_hw5/20_NoteMessage_class.png) | FR49, FR57 |
| [TaskType, Priority, Role (enumerations)](../artifacts/class_diagrams_hw5/01_Full_class_diagram.png) | FR14, FR49 |
| [Student (midterm design)](../artifacts/class_diagram.md) | FR1, FR3 |
| [Course (midterm design)](../artifacts/class_diagram.md) | FR8–10, FR20 |
| [Task (midterm design)](../artifacts/class_diagram.md) | FR14–16 |
| [Material (midterm design)](../artifacts/class_diagram.md) | FR11–13 |
| [StudySchedule (midterm design)](../artifacts/class_diagram.md) | FR17–19 |
| [StudySession (midterm design)](../artifacts/class_diagram.md) | FR17–19, FR26 |
| [StudyLog (midterm design)](../artifacts/class_diagram.md) | FR21 |
| [Reminder (midterm design)](../artifacts/class_diagram.md) | FR16, FR61, FR62 |
| [RecommendationEngine (midterm design)](../artifacts/class_diagram.md) | FR22–25, NFR20–22 |
| [Recommendation (midterm design)](../artifacts/class_diagram.md) | FR25–27 |

## Activity Diagram Traceability

Each activity diagram is linked to its file in [artifacts/activity](../artifacts/activity_diagrams.md) and to the requirements whose behavior it shows.

| Artifact ID | Artifact Name | Requirement ID |
| :-------------: | :---------- | :---------- |
| [activity_sign_up.png](../artifacts/activity/activity_sign_up.png) | AD1 Create an account and verify the email | FR1–3, NFR1, NFR2, NFR4 |
| [activity_recommendation.png](../artifacts/activity/activity_recommendation.png) | AD2 Get and accept a study recommendation | FR22–27, NFR6, NFR20–22 |
| [activity_ask_ai.png](../artifacts/activity/activity_ask_ai.png) | AD3 Ask AI adds an exam to the planner | FR28–31, NFR3, NFR23 |
| [activity_share_page.png](../artifacts/activity/activity_share_page.png) | AD4 Share a page and edit it together | FR49, FR51, FR53, FR54, FR59, NFR10, NFR27, NFR28 |
| [activity_reminders.png](../artifacts/activity/activity_reminders.png) | AD5 Send reminders | FR61, FR62, NFR12 |

## Other Artifact Traceability

| Artifact ID | Artifact Name | Requirement ID |
| :-------------: | :---------- | :---------- |
| CRC1 | [CRC cards](../artifacts/crc_cards.md) | FR8, FR11–13, FR21–27 |
| SD1 | [Sequence diagram: get and accept a recommendation](../artifacts/sequence_diagram.md) | FR22–26, NFR6, NFR21 |
| SM1 | [State machine diagram: recommendation](../artifacts/state_machine_diagram.md) | FR25–27 |

## Requirement Coverage

Every requirement with the artifacts that realize it. TBD means that no design artifact covers the requirement yet; it is covered by the code and the tests, and is a candidate for a future diagram.

| Requirement ID | Artifacts |
| :-------------: | :---------- |
| FR1 | UC1, class User, class Student (midterm), AD1 |
| FR2 | UC1, class User, AD1 |
| FR3 | UC2, class User, class Student (midterm), AD1 |
| FR4 | UC2, class User |
| FR5 | class User |
| FR6 | UC2, class User |
| FR7 | class User |
| FR8 | UC3, class Course, class Course (midterm), CRC1 |
| FR9 | UC3, class Course, class Course (midterm) |
| FR10 | UC3, class Course, class Course (midterm) |
| FR11 | UC4, class Material (midterm), CRC1 |
| FR12 | UC4, class Material (midterm), CRC1 |
| FR13 | UC4, class Material (midterm), CRC1 |
| FR14 | UC5, class Task, class TaskType, Priority, Role, class Task (midterm) |
| FR15 | UC5, class Task, class Task (midterm) |
| FR16 | UC5, class Task, class Task (midterm), class Reminder (midterm) |
| FR17 | UC6, class StudySession, class StudySchedule (midterm), class StudySession (midterm) |
| FR18 | UC6, class StudySession, class StudySchedule (midterm), class StudySession (midterm) |
| FR19 | UC6, class StudySession, class StudySchedule (midterm), class StudySession (midterm) |
| FR20 | UC3, class Course, class Course (midterm) |
| FR21 | UC6, class StudyLog (midterm), CRC1 |
| FR22 | UC7, class StudyPlanner, class RecommendationEngine (midterm), AD2, CRC1, SD1 |
| FR23 | UC7, class StudyPlanner, class RecommendationEngine (midterm), AD2, CRC1, SD1 |
| FR24 | UC7, class StudyPlanner, class RecommendationEngine (midterm), AD2, CRC1, SD1 |
| FR25 | UC7, class StudyPlanner, class RecommendationEngine (midterm), class Recommendation (midterm), AD2, CRC1, SD1, SM1 |
| FR26 | UC8, class StudySession, class StudyPlanner, class StudySession (midterm), class Recommendation (midterm), AD2, CRC1, SD1, SM1 |
| FR27 | UC8, class StudyPlanner, class Recommendation (midterm), AD2, CRC1, SM1 |
| FR28 | UC9, AD3 |
| FR29 | UC9, class StudyPlanner, AD3 |
| FR30 | UC9, AD3 |
| FR31 | UC9, AD3 |
| FR32 | UC10 |
| FR33 | UC9 |
| FR34 | UC9 |
| FR35 | UC11, class Note |
| FR36 | UC11, class Note |
| FR37 | UC11, class Note |
| FR38 | UC11, class Note |
| FR39 | UC11, class Note |
| FR40 | UC11, class Note |
| FR41 | UC11, class Note |
| FR42 | UC11, class Note |
| FR43 | UC12 |
| FR44 | UC12 |
| FR45 | UC12 |
| FR46 | UC12 |
| FR47 | UC12 |
| FR48 | UC12 |
| FR49 | UC13, class Note, class StudyGroup, class NoteMessage, class TaskType, Priority, Role, AD4 |
| FR50 | UC13, class Note |
| FR51 | UC13, class Note, AD4 |
| FR52 | UC13, class Note |
| FR53 | UC13, class Note, AD4 |
| FR54 | UC13, class Note, AD4 |
| FR55 | UC13, class Note |
| FR56 | UC14, class StudyGroup |
| FR57 | UC14, class StudyGroup, class ChatMessage, class GroupMessage, class NoteMessage |
| FR58 | UC15, class StudyGroup |
| FR59 | UC13, UC14, AD4 |
| FR60 | UC18, UC19, class ChatMessage |
| FR61 | UC16, class Reminder (midterm), AD5 |
| FR62 | UC16, class Reminder (midterm), AD5 |
| FR63 | UC17 |
| FR64 | UC17 |
| FR65 | class User |
| FR66 | class User |
| FR67 | TBD |
| NFR1 | UC1, class User, AD1 |
| NFR2 | UC2, class User, AD1 |
| NFR3 | class User, AD3 |
| NFR4 | UC1, class User, AD1 |
| NFR5 | UC2, class User |
| NFR6 | UC7, class StudyPlanner, AD2, SD1 |
| NFR7 | class Note |
| NFR8 | UC3 |
| NFR9 | TBD |
| NFR10 | UC13, AD4 |
| NFR11 | UC9, UC12 |
| NFR12 | UC16, AD5 |
| NFR13 | UC11 |
| NFR14 | UC3 |
| NFR15 | TBD |
| NFR16 | TBD |
| NFR17 | UC5, class Task |
| NFR18 | TBD |
| NFR19 | TBD |
| NFR20 | UC7, class StudyPlanner, class RecommendationEngine (midterm), AD2 |
| NFR21 | UC7, class StudyPlanner, class RecommendationEngine (midterm), AD2, SD1 |
| NFR22 | UC7, class StudyPlanner, class RecommendationEngine (midterm), AD2 |
| NFR23 | UC9, class StudyPlanner, AD3 |
| NFR24 | UC12 |
| NFR25 | UC9 |
| NFR26 | UC11, class Note |
| NFR27 | UC13, class Note, AD4 |
| NFR28 | UC13, class Note, AD4 |
| NFR29 | UC12, class Note |
| NFR30 | UC17 |
| NFR31 | TBD |
| NFR32 | TBD |
| NFR33 | TBD |
| NFR34 | TBD |
| NFR35 | TBD |

# Software Artifacts

This section links to every artifact developed for StudyPilot during the semester, so that the requirements above can be read together with the documents and diagrams that describe and realize them.

## Requirements and planning documents

* [Project proposal (Markdown)](proposal-template.md) and [PDF version](project_proposal.pdf)
* [Midterm Software Requirements Specification](software_requirements_specification.md)
* [Final Software Requirements Specification](software_requirements_specification_final.md) (this document)
* [Midterm presentation](AI_Study_Assistant_Midterm.pptx)
* [Final presentation (PDF)](StudyPilot_CIS641_Final_Presentation.pdf)
* [Product presentation](StudyPilot_Presentation.pptx)

## Design artifacts

* [Use case diagrams](../artifacts/use_case_diagram.md): [accounts and study planning](../artifacts/use_case/use_case_planning.png) and [notes and working together](../artifacts/use_case/use_case_collaboration.png)
* [Activity diagrams](../artifacts/activity_diagrams.md): [AD1 sign-up](../artifacts/activity/activity_sign_up.png), [AD2 recommendation](../artifacts/activity/activity_recommendation.png), [AD3 Ask AI](../artifacts/activity/activity_ask_ai.png), [AD4 sharing a page](../artifacts/activity/activity_share_page.png) and [AD5 reminders](../artifacts/activity/activity_reminders.png)
* [Class and object diagrams, final design](../artifacts/class_diagrams_hw5.md), also as a [Word document](../artifacts/class_diagrams_hw5/StudyPilot_HW5_Class_Diagrams.docx) and an [editable draw.io file](../artifacts/class_diagrams_hw5/StudyPilot_HW5_Class_Diagrams.drawio)
* [UML class diagram, midterm design](../artifacts/class_diagram.md)
* [CRC cards](../artifacts/crc_cards.md)
* [Sequence diagram](../artifacts/sequence_diagram.md)
* [State machine diagram](../artifacts/state_machine_diagram.md)

## Product, code and guides

* [Live app](https://gvsu-cis641-aistudyassistant.onrender.com) and [Microsoft Store listing](https://apps.microsoft.com/detail/9PJZX6KSS8TH)
* [README with the user guide and the installation and run instructions](../README.md)
* [Developer guide](../src/README.md): settings, API routes, deployment and project structure
* [Source code](../src) and [automated tests](../src/server/test)
* [Screenshots](screenshots/)
* [Project website](https://alibelhrak.github.io/GVSU-CIS641-AIStudyAssistant/)
