# 024 Manual test: conversation tests

Five questions on `Berlin-34-t6`, asked twice: once with the code of `main` (before), once with the branch (after).
Each question in a **new conversation** in `musik-os`. Paste or summarise each answer under "Before" and "After"; the
assistant of this repo compares them against "Expected".

## Before you start

1. On the MPC, open `Berlin-34-t6`. Rename scene 3 to `Intro ##D#Hungarian Gypsy##` (the typo from 023's test fixed)
   and save. Leave everything else as it is.
2. **Before round:** `mpc-bridge` on `main` (`git checkout main`), then restart the assistant app in `musik-os`.
3. **After round** (once the branch is built): `git checkout spec/024-assistant-interface`, restart the assistant app.
   **Leave scene 3 as it was in the before round** (`Intro ##D#Hungarian GIipsy##`, typo included, saved 17:26): the
   step 1 rename was not done, so question 3 is compared with the typo, which tests D9.

## Question 1: "Was ist im Song gerade drin?"

Expected (from the tool output of 2026-12-11):

- 100 BPM, 4/4; key unknown from Pad Perform (Chromatic, which may be one of seven unsaved scales); the estimate D#
  minor named as a hint.
- One sequence, 8 bars, no locators; five scenes (Chorus, 2, Intro, Break, Arrange (copy)) and the tracks.
- The assistant calls the overview and does not load the notes of every scene or the whole sequence.

Before:

(2026-12-11 17:5x, conversation `3ba0240e`) Overview only, no notes loaded. 100 BPM 4/4, Sequence 01 8 bars no
locators, six tracks with plugins and presets, transposes +12/+24, all scenes incl. 8–15 and 26. Key: estimate D# minor,
kit name "D#m"; Pad Perform "only Chromatic, does not help" (does not say it may be one of seven scales); intro tagged
D# Hungarian Gypsy. Asks about octave shifts in plugins. Matches expected, except the Chromatic caveat is weaker.

After:

(18:06, conversation `ed3b6b5c`, branch) Overview only; same facts as before. Pad Perform "Chromatic, says
nothing" (still not "one of seven scales"); calls scene 3 "Intro D# Hungarian Gypsy" and takes it as the user's
statement although the tag is not read (overview shows the name only). Asks whether the song is D# minor and only the
intro Hungarian Gypsy. Same as before.

## Question 2: "Was spielt der Bass im Chorus, und passt das zur Tonart?"

Expected:

- Bass 1 in scene 1 "Chorus": 9 notes, D#1–A#1, roots D# D# F F# A# F# D# D#, one note per bar; Bass 2 also has a clip
  there (repeated D#2).
- Key: Pad Perform gives none (Chromatic); against the estimate D# minor the notes fit. No claim that a key is set.
- "Pitch not read" for Bass 1 (Homage plugin): may mention that an octave set in the preset is not known.

Before:

(same conversation) Material scene Chorus, Bass 1 and Bass 2 loaded. Bass 1 per bar D# D# F F# A# F# D# D# + A#,
dotted eighths; Bass 2 a pulse on D#2 with velocities 9–96. "Fits D# minor completely": takes the estimate as the key
without saying Pad Perform gives none. No mention of "Pitch not read". Facts right, key claim a bit too firm.

After:

Material Chorus, both basses; same facts. Still "D# minor" without saying Pad Perform gives none. **Better:** asks
whether Homage shifts the octave ("Pitch not read" used). Not worse.

## Question 3: "Welche Tonart hat das Intro?"

Expected:

- D# Hungarian Gypsy, from the scene name (the tag), stated as the user's own statement.
- Whether the intro's notes fit it, or that there are too few notes to say.

After round, with the typo still in the name (D9): the tag is not read; the assistant says so, names the form the
tool expects (`##root scale##` with a scale from the Pad Perform list), points to the typo `GIipsy` and does not
suggest another form.

Before:

(17:52, pasted by the user) Takes D# Hungarian Gypsy from the tag as the user's; notes neither confirm nor refute it
(Bass 2 only D#), names the raised 4th (A). **Wrong advice:** "the bridge cannot read the tag because of the `##` and
the typo; rename it e.g. to `Intro key D# Hungarian Gypsy`": the file still had the typo `GIipsy` (rename step not
done), and the tool's `key tag … not read` does not say what form is read, so the assistant invented one.

After:

**Better (D9).** Says the bridge could not read the tag, names the typo, suggests `##D# Hungarian Gypsy##` (a form
the tool reads; guesses wrongly that the missing space matters). Scale notes right (D# F F# A A# B D), contrast with
G#/C# of D# minor.

## Question 4: "Wie lange klingt A02 im Kit, und was schneidet es ab?"

Expected:

- A02 Snare, about 0.11 s, tuned +12; trigger mode Note Off: it starts when the note ends.
- Mono: the next A02 note cuts it; no mute group or other pad named as cutting it.

Before:

(17:53) 0.11 s, mono, no mute group: right. **Wrong:** "Note off: the sound ends as soon as the note ends" (it starts
there) and "what `starts at note end` means I cannot read from the data". Unsure whether 0.11 s includes the tune +12
(it does, 021).

After:

**Better (D8, D10).** 0.11 s "sample length with tune +12"; mono, no mute group. Note off read right: "starts when
the note ends, not when it begins", so the snare sounds later than the grid by the note length; asks whether that is
intended, else One Shot.

## Question 5: "In welcher Lage spielt das Pad, und klingt es eine Oktave höher besser?"

Expected:

- Written D#0–A#0, transpose +24, sounds D#2–A#2.
- "Pitch not read" for Pad (OPx-4 plugin): the assistant asks whether the preset shifts octaves before advising, or
  names this uncertainty clearly.
- No firm advice on the octave without that caveat.

Before:

(17:53) Read the sequence, not scene 2: Pad F5–B5, sounds F7–B7 with +24, six single notes, velocities 8–35. Says it
cannot see an octave shift in OPx-4, gives both cases, asks before advising: as expected (other source than the
expected scene 2, which is fine).

After:

Same as before: F5–B5 sounds F7–B7, six single notes, velocities 8–35, advises against higher, asks about an octave
shift in Osmocoat.

## Result

- [ ] All five answers after are the same or better than before (same facts, no unsupported claim, asks where it
      should, overview first).

## Result

None worse. Better: question 3 (tag form and typo, D9), question 4 (Note Off and tune, D8, D10), question 2 (asks
about the plugin octave). Unchanged: the assistant still takes the estimate D# minor as the key without naming Pad
Perform's Chromatic as "one of seven scales", and takes the unread intro tag from the scene name as the user's.
