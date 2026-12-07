# StudyPilot: AI Study Assistant

**CIS 641 System Analysis and Design term project, Grand Valley State University**

[Open the live app](https://gvsu-cis641-aistudyassistant.onrender.com) · [Get it from the Microsoft Store](https://apps.microsoft.com/detail/9PJZX6KSS8TH) · [View the repository on GitHub](https://github.com/alibelhrak/GVSU-CIS641-AIStudyAssistant)

![The StudyPilot Dashboard](docs/screenshots/dashboard.png)

## Project Overview

StudyPilot is a web application that helps students organize their school work in one place. Most students use different tools for due dates, study plans and class notes, so it is hard to see what is due and how much they have studied for each class. StudyPilot puts all of that in one app.

Students add their courses, assignments and exams with deadlines, priorities and the hours each one needs, plan study sessions on a weekly calendar, keep course materials, and track how many hours they study. Rules compute where the student is behind, and the AI recommends what to study next with a plan of study sessions that the student can accept or dismiss. An AI study coach (Ask AI) answers questions about the student's own courses and deadlines and can add things to the planner, with an Undo for every change. StudyPilot also includes Notion-style notes with AI help, live co-editing, comments and study groups with chat and Zoom meetings, reminders by email and push notification, a Trash, and six languages.

The live app runs on a free server that sleeps when unused, so the first visit can take about a minute to load.

### Main Features

- Courses, assignments, exams, deadlines and priorities
- A weekly study schedule and study-hour tracking against weekly goals
- AI study recommendations with a plan that can be accepted or dismissed
- Ask AI, an AI study coach that can read attached files and update the planner
- Notion-style notes with tables, code that runs in the browser, databases and AI help
- Sharing, live co-editing, comments, suggested edits and page history
- Study groups with invitations, chat, shared deadlines and Zoom meetings
- Reminders by email and push notification
- A Trash that keeps deleted items for 30 days
- English, French, Spanish, Arabic, Chinese and Hindi

### Technology

MongoDB, Express, React and Node.js (MERN), BlockNote and Yjs for the notes, an OpenAI-compatible language model (Groq), Docker for running it locally, and Render for hosting.

## Final Deliverables

- [Software Requirements Specification (Final)](docs/software_requirements_specification_final.md): requirements, change management plan, traceability links and links to every artifact
- [Installation and run instructions](README.md#run-instructions)
- [Final presentation (PDF)](docs/StudyPilot_CIS641_Final_Presentation.pdf)

## Documents

- [Project Proposal](docs/proposal-template.md) ([PDF version](docs/project_proposal.pdf))
- [Software Requirements Specification (Midterm)](docs/software_requirements_specification.md)
- [Midterm Presentation](docs/AI_Study_Assistant_Midterm.pptx)
- [User Guide](README.md#how-to-use-the-app)
- [Developer Guide](src/README.md)

## Artifacts

- [Use Case Diagrams](artifacts/use_case_diagram.md)
- [Activity Diagrams](artifacts/activity_diagrams.md)
- [Class and Object Diagrams (final design)](artifacts/class_diagrams_hw5.md)
- [UML Class Diagram (midterm design)](artifacts/class_diagram.md)
- [CRC Cards](artifacts/crc_cards.md)
- [Sequence Diagram](artifacts/sequence_diagram.md)
- [State Machine Diagram](artifacts/state_machine_diagram.md)

## Team

- Ali Belhrak ([personal page](https://alibelhrak.github.io/)): project manager, analyst, designer and developer
