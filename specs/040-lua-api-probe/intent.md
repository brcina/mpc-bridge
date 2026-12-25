# 040 Research: open questions about the Lua API: intent

**Kind:** research

What should be found out, and how the answer is recognised: [requirements.md](requirements.md).

## Job story

When several ideas wait to learn what the MPC tells a script, I want to settle those questions in one session at the
device, so I can decide on the ideas without a test of its own for each.

## Why

We know the names of the functions a script can call, but for many not what comes back. The questions are spread over
several follow-ups, and each would need its own test. The start was a daily finding (2026-12-21): in which key does a
sample on a pad sound, and can the MPC tell us?

## Afterwards

For each question there is an answer, "it does not work" included, and the idea that waited for it goes on or is closed.

## Not included

- Trying every function: only questions a feature waits for. Some functions crash the MPC.
- Building any of the features.

## Challenge

- **Cheaper way?** Yes, for a part: the official SDK and our own specs answered two of six questions. The rest needs no
  session of its own: it goes along with the next device test that installs a script anyway.
- **If we do nothing?** Nothing breaks. The follow-ups stay guesses, and each gets a device test of its own later.
- **Conflicts with another spec?** None. 038 (tests on the device) could take over the reading part later.

## Worth

A small script, and a few minutes more in a device test that takes place anyway. The one question that changes something
waits until a feature needs it.
