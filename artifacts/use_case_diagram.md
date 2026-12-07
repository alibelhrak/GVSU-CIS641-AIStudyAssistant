# Use Case Diagrams

The use cases of StudyPilot are split into two diagrams so that each one stays readable. Every use case has an ID (UC1 to UC19) that the [final SRS](../docs/software_requirements_specification_final.md#use-case-diagram-traceability) links to its requirements.

## Accounts and study planning

![Use case diagram: accounts and study planning](use_case/use_case_planning.png)

## Notes and working together

![Use case diagram: notes and working together](use_case/use_case_collaboration.png)

## Actors

| Actor | Who or what it is |
| --- | --- |
| Student | A signed-in user of StudyPilot. |
| Classmate | Another student who is invited to a shared page or a study group. A classmate can do everything a student can. |
| Moderator | The person who receives reports of shared content and can take it down. |
| AI model | The external language model (Groq or any OpenAI-compatible API) that writes recommendation text, answers in Ask AI and edits notes. |
| Email and push service | Brevo (email) and Web Push, which deliver codes, invitations, meeting invitations, reports and reminders. |
| Scheduler | The GitHub Actions schedule that asks the server to send due reminders every 15 minutes. |

## Use cases

| ID | Use case | Short description |
| --- | --- | --- |
| UC1 | Create an account and verify the email | Sign up and confirm the email with a 6-digit code. |
| UC2 | Sign in and reset a password | Sign in, or get an emailed link to choose a new password. |
| UC3 | Manage courses | Add, edit and delete courses with a color and an optional weekly study goal. |
| UC4 | Upload course materials | Upload files or save links for a course. |
| UC5 | Manage assignments and exams | Add, edit, complete and delete tasks with a type, due date, priority and hours needed. |
| UC6 | Plan study sessions | Add study sessions to the weekly schedule and mark them done. |
| UC7 | Get a study recommendation | See which courses to focus on, why, and a plan of sessions. |
| UC8 | Accept or dismiss a recommendation | Accepting adds the planned sessions to the schedule; dismissing hides the advice. |
| UC9 | Chat with Ask AI | Ask the AI study coach questions or ask it to add things to the planner. |
| UC10 | Attach a file to a question | Attach a PDF, Office file, picture or other file to an Ask AI question. |
| UC11 | Write notes | Write Notion-style pages with sub-pages, tables, code and databases. |
| UC12 | Use AI in a note | Have the AI write, edit, summarize or format part of a page. |
| UC13 | Share a page and edit it together | Share a page with a classmate and edit it live, comment or suggest edits. |
| UC14 | Run a study group | Invite classmates, chat, share deadlines and pages. |
| UC15 | Schedule a group meeting | Start or schedule a Zoom (or pasted link) meeting for the group. |
| UC16 | Receive reminders | Get morning summaries, deadline and session alerts and a weekly email. |
| UC17 | Restore from the Trash | Bring back a deleted item within 30 days. |
| UC18 | Report shared content | Report a shared page, public page or chat message that breaks the guidelines. |
| UC19 | Review a report | The moderator reviews the report and can take the content down. |

The PlantUML sources are in [use_case/](use_case/).
