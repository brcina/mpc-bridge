# The workflow in pictures

From an idea to merged code, for people who want the overview first. The rules behind it are in
[CONTRIBUTING.md](../CONTRIBUTING.md#workflow); if the two differ, the rules count.

Colours in all diagrams: **orange** is the user, **blue** is the AI assistant, **green** is a result,
**grey** is set aside.

## 1. Bird's-eye view

First the text, then the code. The spec is written on `main`, only the build gets a branch and a pull request.

```mermaid
flowchart TB
  subgraph spec["SPEC PHASE · on main, no pull request"]
    direction LR
    idea["Idea:<br/>challenge it,<br/>write intent.md"] --> okidea{{"User confirms,<br/>parks or drops"}}
    okidea --> req["Requirements<br/>what and why"]
    req --> design["Design and<br/>manual test"]
    design --> ready(["Ready:<br/>Definition of Ready met"])
  end
  subgraph build["BUILD PHASE · on a branch, one pull request"]
    direction LR
    go{{"User says<br/>build it"}} --> code["Code, tests,<br/>AI review"]
    code --> test{{"User tests<br/>by hand"}}
    test --> review{{"User reviews<br/>the code"}}
    review --> merge{{"User<br/>merges"}}
    merge --> done(["Done"])
  end
  spec --> build

  classDef user fill:#f59e0b,stroke:#92400e,color:#000
  classDef ai fill:#3b82f6,stroke:#1e3a8a,color:#fff
  classDef result fill:#22c55e,stroke:#14532d,color:#000
  class okidea,go,test,review,merge user
  class idea,req,design,code ai
  class ready,done result
```

Between "Ready" and "build it" any amount of time can pass. Several specs can be ready and wait.

## 2. Spec phase: reading and editing a text

The same round for `requirements.md` and then for `design.md` with `manual-test.md`, as often as the user wants to read them. No file needs an approval: the spec is ready when the [Definition of Ready](../CONTRIBUTING.md#definition-of-ready) is met, and "build it" is the approval. `intent.md` is confirmed in the same way before, after the [idea is challenged](#2a-the-idea-phase).

```mermaid
flowchart TB
  write["Write the file,<br/>commit on main,<br/>open it in the editor"] --> read["Read and edit.<br/>Questions as a line with > ?"]
  read --> ok{"More to change?"}
  ok -- "yes" --> work["Read the changes,<br/>answer every > ? line,<br/>commit"]
  work --> read
  ok -- "no" --> next(["Next phase<br/>in ROADMAP.md"])

  classDef user fill:#f59e0b,stroke:#92400e,color:#000
  classDef ai fill:#3b82f6,stroke:#1e3a8a,color:#fff
  classDef result fill:#22c55e,stroke:#14532d,color:#000
  class read,ok user
  class write,work ai
  class next result
```

Before the user reads the requirements, both go through the open questions together (grill phase), and a second AI
looks for contradictions and gaps.

## 2a. The idea phase

Every idea is challenged first, with five questions ([CONTRIBUTING.md](../CONTRIBUTING.md#challenging-an-idea)). A bug whose
aim is obvious skips that and goes straight on with three short parts. What is small and not urgent is parked.

```mermaid
flowchart TB
  find["Finding or idea"] --> kind{"What is it?"}
  kind -- "small, not urgent" --> park["Line in FOLLOW-UPS.md,<br/>title in the roadmap"]
  kind -- "bug, aim obvious" --> bug["intent.md short:<br/>now, expected, must stay"]
  kind -- "feature, improvement,<br/>research" --> ch["Challenge:<br/>why, gain, cheaper way,<br/>doing nothing, worth"]
  ch --> intent["Write intent.md"]
  intent --> ok{"User:<br/>go, park or drop?"}
  ok -- "go" --> req(["Requirements<br/>grill phase"])
  ok -- "park" --> parked(["parked<br/>reason in intent.md"])
  ok -- "drop" --> dropped(["dropped<br/>reason stays"])
  bug --> req

  classDef user fill:#f59e0b,stroke:#92400e,color:#000
  classDef ai fill:#3b82f6,stroke:#1e3a8a,color:#fff
  classDef result fill:#22c55e,stroke:#14532d,color:#000
  classDef side fill:#9ca3af,stroke:#374151,color:#000
  class kind,ok user
  class find,ch,intent,bug ai
  class req result
  class park,parked,dropped side
```

## 3. Research: the optional side trip

Only if a question cannot be settled by thinking. It can start from the requirements or from the design, and it always
comes back with an answer.

```mermaid
flowchart TB
  q["Open question in the spec"] --> doc["1. Manuals and web"]
  doc --> a1{"Answered?"}
  a1 -- "no" --> lap["2. Trial on the laptop"]
  lap --> a2{"Answered?"}
  a2 -- "no" --> dev["3. Trial on the MPC,<br/>agreed with the user"]
  a1 -- "yes" --> ans(["Answer with date<br/>goes into the spec on main"])
  a2 -- "yes" --> ans
  dev --> ans
  lap -.-> trial["Trial code<br/>on research/NNN:<br/>keep useful scripts,<br/>delete the branch"]
  dev -.-> trial

  classDef user fill:#f59e0b,stroke:#92400e,color:#000
  classDef ai fill:#3b82f6,stroke:#1e3a8a,color:#fff
  classDef result fill:#22c55e,stroke:#14532d,color:#000
  classDef side fill:#9ca3af,stroke:#374151,color:#000
  class dev user
  class q,doc,lap,a1,a2 ai
  class ans result
  class trial side
```

"It does not work" is an answer too. Research ends with the answer, without a pull request; the list of what belongs to
that is in [CONTRIBUTING.md](../CONTRIBUTING.md#research). If several specs wait for it, the research gets a spec of its own, which ends here.

## 4. Build phase: from "build it" to the merge

The pull request is not a place for review: that has happened in difit. It is the gate (check `test`) and the written
summary with a number to point to.

The assistant works alone until the manual test. It asks only if something would be written on the MPC, or if the spec
has to change in something the user would notice: spec changes are committed on `main`, never on the branch.

```mermaid
flowchart TB
  go["Build it"] --> check["Spec check by a small AI model:<br/>what is unclear?"]
  check --> code["Code and tests"]
  check -. "spec wrong or incomplete" .-> back["Spec changed on main,<br/>user approves what they would notice"]
  hand -. "spec wrong or incomplete" .-> back
  back -.-> code
  code --> air["Review by a second AI,<br/>fix the findings"]
  air --> hand["Test by hand<br/>along manual-test.md"]
  hand -- "something is wrong" --> fix["Fix on the branch"]
  fix --> hand
  hand -- "all fine" --> difit["Code review in difit"]
  difit -- "comments" --> fix2["Work in the comments"]
  fix2 --> difit
  difit -- "all fine" --> log["Entry in the process log:<br/>what did each step bring?"]
  log --> push["Push"]
  push --> pr["Open the pull request,<br/>after asking: summary<br/>from the template"]
  pr --> ci["Gate: check test on GitHub<br/>(the review is already done)"]
  ci --> merge["Merge"]
  merge --> done(["Done, on main"])

  classDef user fill:#f59e0b,stroke:#92400e,color:#000
  classDef ai fill:#3b82f6,stroke:#1e3a8a,color:#fff
  classDef result fill:#22c55e,stroke:#14532d,color:#000
  class go,hand,difit,push,merge user
  class check,code,air,fix,fix2,log,pr,ci,back ai
  class done result
```

After every three specs the [process log](process-log.md) is read together: at most one change to the workflow, with its reason.

## 5. What this looks like in Git

Text goes straight onto `main`. The branch with trial code is deleted when the question is answered. Only the build comes back.

```mermaid
gitGraph
  commit id: "Idea"
  commit id: "Requirements"
  branch "research/NNN"
  commit id: "Trial code"
  checkout main
  commit id: "Answer in the spec"
  commit id: "Design: Ready"
  branch "spec/NNN"
  commit id: "Code + tests"
  commit id: "Review fixes"
  checkout main
  merge "spec/NNN" id: "Pull request"
```

## Where do I look?

| Question                                   | File                                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Which phase is a spec in? What comes next? | [ROADMAP.md](../ROADMAP.md)                                                                     |
| What is this about, in plain words?        | `specs/NNN-title/intent.md`                                                                     |
| What do we build, and why?                 | `specs/NNN-title/requirements.md`                                                               |
| How is it built?                           | `specs/NNN-title/design.md`                                                                     |
| What do I have to try out?                 | `specs/NNN-title/manual-test.md`                                                                |
| What are the exact rules?                  | [CONTRIBUTING.md](../CONTRIBUTING.md#workflow)                                                  |
| Why do we work like this?                  | [ADR 0007](adr/0007-spec-driven-workflow.md), [ADR 0008](adr/0008-spec-on-main-pr-for-build.md) |
