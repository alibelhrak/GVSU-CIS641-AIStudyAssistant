# Activity Diagrams

Each activity diagram shows one important flow of StudyPilot, with a swimlane for each person or system that takes part. The [final SRS](../docs/software_requirements_specification_final.md#activity-diagram-traceability) links every diagram to its requirements.

| ID | Diagram | Flow |
| --- | --- | --- |
| AD1 | [Create an account and verify the email](#ad1-create-an-account-and-verify-the-email) | Sign-up, the 6-digit code and the first sign-in |
| AD2 | [Get and accept a study recommendation](#ad2-get-and-accept-a-study-recommendation) | How the study gap is computed, ranked, explained and accepted |
| AD3 | [Ask AI adds an exam to the planner](#ad3-ask-ai-adds-an-exam-to-the-planner) | A tool call from the AI coach, checked by the server, with Undo |
| AD4 | [Share a page and edit it together](#ad4-share-a-page-and-edit-it-together) | Sharing, live co-editing and suggested edits |
| AD5 | [Send reminders](#ad5-send-reminders) | The scheduled reminder run |

## AD1 Create an account and verify the email

![Activity diagram: create an account and verify the email](activity/activity_sign_up.png)

## AD2 Get and accept a study recommendation

![Activity diagram: get and accept a study recommendation](activity/activity_recommendation.png)

## AD3 Ask AI adds an exam to the planner

![Activity diagram: Ask AI adds an exam to the planner](activity/activity_ask_ai.png)

## AD4 Share a page and edit it together

![Activity diagram: share a page and edit it together](activity/activity_share_page.png)

## AD5 Send reminders

![Activity diagram: send reminders](activity/activity_reminders.png)

The PlantUML sources are in [activity/](activity/).
