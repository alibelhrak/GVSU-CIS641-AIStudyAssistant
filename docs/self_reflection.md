# CIS 641 Self-Reflection

**Ali Belhrak** · Team StudyPilot (AIStudyAssistant) · December 7, 2026

## My role

I did this project alone, so I took every role: project manager, systems analyst, designer and developer. I wrote the proposal and the requirements, made all the UML diagrams, built the whole app (front end, back end, AI and deployment) and wrote the final SRS. Working alone meant every decision was mine, but it also meant there was nobody to split the work with or to catch my mistakes.

## What went well

I'm proud that the project became a real product and not just a class prototype. StudyPilot is live on the web, it's published in the Microsoft Store, and it was picked as one of five finalists for the GR DeepTech pitch competition.

The design idea from my proposal held up until the end: the rules calculate every hour and date, and the AI only writes the explanation. I later used the same idea for every AI feature, so the server checks each change the AI makes, and the student can always undo it. I think that was the best design decision I made in this project.

## What was hard

The biggest challenge was time. At the midterm I only had diagrams and an early prototype, so I was behind my own timeline for the core features and the AI. I caught up after the midterm, but it meant a lot of work in a short period.

Hosting was another challenge. The free Render server goes to sleep, and users saw a loading page that never finished, so I had to build a wake-up screen and keep people signed in while the server starts. I also had to switch from a local Llama model to Groq, because a local model can't run on a free web server.

## What I learned

I learned that requirements have to stay honest. My app grew much bigger than my midterm SRS, so I had to rewrite the requirements to match what I actually built.

I learned how useful the diagrams are once the system gets big: the class, use case and activity diagrams helped me see how the parts connect. I also learned a lot about the practical side of software: deployment, databases in the cloud, email and push notifications, and testing the AI features safely.

## What I would do differently

I would start coding earlier, right after the design, instead of leaving most of the building for after the midterm. I would keep my meeting minutes every week from the start, because I only started writing them near the end.

I would also make the use case and activity diagrams earlier in the semester, when they could guide the design, instead of adding them at the end. And I would write more automated tests as I go.

## Self-assessment

I think I put in a strong effort and delivered more than I planned in my proposal. My weak points were the late start on the build and not keeping up with the weekly minutes. Next time I'll plan smaller steps and stick to the timeline from the beginning.
