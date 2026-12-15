# Practice exams

A practice exam is a course-level problem set. It is not a skill bank and it does not change mastery. The timed exam runner shows it: timer, flagging, navigation, submit, and the review page.

Files live in `skilltree/practice-exams/<id>.json`. `tools/skilltree-content/build.py` checks them and writes `public/skilltree/practice-exams/<id>.<hash>.json`. `manifest.json` lists them under `practiceExams`. The setup dialog for that `course_id` shows each title. Starting one loads that file and runs it in the exam runner.

```json
{
  "id": "alpha-practice",
  "version": 1,
  "course_id": "course-alpha",
  "title": "Alpha practice exam",
  "license": "CC BY-SA 4.0",
  "questions": [
    {
      "id": "warm",
      "skills": ["alpha-one"],
      "type": "numeric",
      "prompt": "How many marks are on the warm-up line?",
      "answer": 2,
      "tolerance": 0.01,
      "explanation": "The warm-up line has two marks."
    },
    {
      "id": "super-bridge",
      "type": "super",
      "prompt": "A bridge uses both supports.",
      "parts": [
        {
          "id": "super-b",
          "skills": ["alpha-one", "alpha-two"],
          "type": "numeric",
          "prompt": "How many supports does the whole bridge use?",
          "answer": 3,
          "tolerance": 0.01,
          "explanation": "The whole bridge uses three supports."
        }
      ]
    }
  ]
}
```

`version` is 1. `license` is `CC BY-SA 4.0`. Question `type` is `mc`, `numeric`, `symbolic`, `order`, `error`, `multi`, or `super`. A `super` question has one shared `prompt` (and an optional `figure`) and a `parts` list. Each part is graded on its own, has its own explanation, and lists the skill ids it uses. A part cannot be `super`. Ids are unique. Skill ids in a shipped exam must exist in `skilltree/skills.json`.

The review page reads the saved finished exam. It does not write a record before the catalog is ready, and it does not replace a newer save or a legacy shape with a clamped copy. A failed load leaves the saved exam as it was and offers Retry.
