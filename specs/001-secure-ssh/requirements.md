# 001 Secure SSH access

**Area:** device · **Version:** – · **Depends on:** –

## Goal

Developer mode opens root SSH **without a password**. Fine on a home network, not on foreign networks (hotel,
holiday rental, café).

## Open questions

- …

## Requirements

_Open: outcome of the grill phase._

## Solution ideas

_Input for the design, not binding._

- [ ] Look for a password option in the developer section of the Preferences (community hint from the Live II)
- [ ] If there is none: switch developer mode off before travelling (Preferences → Info, same tap sequence as enabling)

## Notes

- `passwd` over SSH probably does not persist on the Live III (read-only root filesystem, `../refs/mpc-vst-plugins/docs/NOTES.md`).
