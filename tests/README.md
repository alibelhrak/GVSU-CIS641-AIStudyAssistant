# Tests

StudyPilot's automated tests are in [src/server/test](../src/server/test) and run with Node's built-in test runner.

```
cd src/server
npm install
npm test
```

| File | What it tests |
| --- | --- |
| [engine.test.js](../src/server/test/engine.test.js) | The recommendation rules: the study gap, the ranking, the session plan, the rule-based text and the AI reply parser |
| [complete.test.js](../src/server/test/complete.test.js) | Cleaning the AI's code suggestions in notes |

There are 12 tests, and all of them must pass before a change is deployed (NFR34 in the [final SRS](../docs/software_requirements_specification_final.md)).

The scripts in [src/server/scripts](../src/server/scripts) (`try-auth.js`, `try-crud.js`, `try-materials.js`, `try-models.js` and `try-recs.js`) check the API against a running server by hand: accounts, courses and tasks, materials, the data models and the recommendations.
