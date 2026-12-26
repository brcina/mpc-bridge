# Process log

What each step of the [workflow](../CONTRIBUTING.md#workflow) brings, one entry per spec, so that the workflow gets better
with facts: which step needs the user, which one can an AI do alone, which one finds nothing. The rules for writing and
reading it are in [CONTRIBUTING.md](../CONTRIBUTING.md#process-log).

**Could have been found in** is the column that counts: the earliest step in which the finding could have come up.

## Changes to the workflow that came from this log

None yet. First look after three specs.

## 041 Script install (2026-12-26, PR #26)

A small spec, built in one part. [Requirements](../specs/041-script-install/requirements.md)

| Step                            | Who      | Result                                      | Cost                    |
| ------------------------------- | -------- | ------------------------------------------- | ----------------------- |
| Idea                            | user, AI | 3 findings of the user, concept turned over | 3 rounds                |
| Requirements review, spec check | –        | left out (small spec)                       | –                       |
| Build                           | AI       | done, tests green                           | not measured            |
| AI review                       | Opus     | 4 findings, 4 real                          | 95,000 tokens, 1 minute |
| Manual test                     | AI, user | no error                                    | 2 runs                  |
| Code review                     | user     | no comments                                 | not measured            |

| #   | Finding                                                               | Found by      | Step             | Kind          | Could have been found in                            |
| --- | --------------------------------------------------------------------- | ------------- | ---------------- | ------------- | --------------------------------------------------- |
| 1   | Installing must not build: a user of a release has nothing to build   | user          | idea             | wrong concept | the follow-up the idea came from                    |
| 2   | Two topics in one spec                                                | user          | idea             | scope         | idea: the AI saw it and left it                     |
| 3   | Job story hard to understand                                          | user          | idea             | wording       | writing the intent                                  |
| 4   | Hint for a missing script names no command and a section that is gone | AI review     | review           | wrong message | build: hold all messages against the decision       |
| 5   | Hint names an option the command does not have                        | AI review     | review           | wrong message | build, like 4                                       |
| 6   | The new test cannot find 4 and 5                                      | AI review     | review           | test gap      | build                                               |
| 7   | A warning is no longer tested                                         | AI review     | review           | test gap      | build: go through deleted tests one by one          |
| 8   | The fix for 4 broke a decision of 004                                 | existing test | after the review | broken rule   | review: hold a proposed fix against older decisions |
| 9   | Commands missing in `architecture.md`                                 | AI            | before the merge | docs          | earlier specs                                       |
| 10  | Questions of 040 forgotten in the device test                         | AI            | after the merge  | forgotten     | writing the manual test                             |

One spec proves nothing. First impression: the user was needed for the idea, which no code review would have corrected;
all findings in the code came from the AI review and the tests.
