# Process log

What each step of the [workflow](../CONTRIBUTING.md#workflow) brings, one entry per spec, so that the workflow gets better
with facts: which step needs the user, which one can an AI do alone, which one finds nothing. The rules for writing and
reading it are in [CONTRIBUTING.md](../CONTRIBUTING.md#process-log).

**Could have been found in** is the column that counts: the earliest step in which the finding could have come up.

## Changes to the workflow so far

| Date       | Change                                                                    | Reason                                                          |
| ---------- | ------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 2026-11-29 | Spec check and AI review, first as a trial over three pull requests, kept | found real bugs that the tests had missed                       |
| 2026-12-05 | Requirements review after the grill phase                                 | 17 real findings in a spec that had just been grilled (015)     |
| 2026-12-11 | Requirements review with Sonnet instead of Opus                           | thorough enough, fewer tokens                                   |
| 2026-12-11 | No second full AI review after the review fixes                           | fixes that only tidy up need none                               |
| 2026-12-12 | Specs on `main`, a pull request only for the build                        | two rounds per spec were too much for one person                |
| 2026-12-20 | A fix is reviewed again only where a mistake is costly                    | for the rest the tests are enough                               |
| 2026-12-20 | Ideas are challenged first, Definition of Ready                           | settle whether something is worth it before it is specified     |
| 2026-12-26 | Process log; rules for the repo stand in the repo; squash and merge       | decide with facts; many small commits made history hard to read |

The first look at the log is due after three specs, counted from 041.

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

## Reviews before 041

Collected from the commit messages on 2026-12-26, before the history was squashed. Real / findings; a second pair is a second
review; `?` means that the real ones were not counted, `–` that there was no such step or no number was written down (008 and
035 had reviews of the build without one).

| Spec                 | Requirements review | Spec check | Review of the build |
| -------------------- | ------------------- | ---------- | ------------------- |
| 012                  | –                   | 22 / 23    | 15 / 15             |
| 003                  | –                   | 28 / 40    | 15 / 15             |
| 004                  | –                   | 21 / 25    | 10 / 10             |
| 015                  | 17 / 20             | 11 / 19    | 8 / 8, 4 / 4        |
| 016                  | 17 / 17, 13 / 13    | 13 / 19    | 8 / 8, 6 / 6        |
| 017                  | 18 / 18, 16 / 16    | 27 / 29    | 9 / 9, 4 / 4        |
| 019                  | 14 / 14             | –          | 7 / 7               |
| 023                  | 11 / 11             | 10 / 10    | 5 / 5, 2 / 2        |
| 024                  | 9 / 9               | 10 / 10    | –                   |
| 025                  | –                   | –          | 14 / 16, 7 / 9      |
| 005                  | –                   | –          | 9 / 12, 1 / 1       |
| 028                  | 17 / 20             | –          | 19 / 25             |
| 026                  | –                   | –          | 2 / 2               |
| 007                  | 14 / 15             | 9 / 20     | 9 / 10              |
| 008                  | 20 / 35             | 11 / 21    | –                   |
| 037                  | 16 / 27             | 10 / 16    | ? / 14              |
| 009                  | ? / 18              | –          | ? / 10, 4 / 4       |
| 035                  | 23 / 25             | 20 / 20    | –                   |
| **Sum, without `?`** | 205 / 240           | 192 / 252  | 158 / 172           |

What stands out:

- **The review of the build has the least noise**, the spec check the most: about every fourth of its points was none.
- **A second review of the fixes found real bugs**: in 025 the fix for a byte order mark did not work in the build, and the
  test only looked at a part of it. Since 2026-12-20 it runs only where a mistake is costly.
- **The test on the device finds what no review sees**: the tune of the drum program (021), what the overview says about a
  track (008), what `ping` says when the script is silent (035).
- **"Real" was judged by the assistant itself**, so the numbers are rather too good.
