# 039 Research: talk to the script over USB MIDI: intent

## Why

Today every command from the assistant to the MPC takes one to two seconds, because it goes over Wi-Fi with a login
each time. The MPC is also plugged into the laptop with a USB cable and shows up there as a MIDI device. The question:
can the assistant talk to our script through that cable, as a controller does, and is that faster?

## Afterwards

We know whether it works, how fast it is and what it costs. That decides how the "faster commands" work (035) is built,
and whether a small computer next to the MPC (a Raspberry Pi) makes sense.

## Not included

Building the real channel. This is only the trial with a small test script that answers every message.

## Worth

An evening. Result so far: it works and answers in about 30 ms. Pulling the cable
and playing do no harm. Recording is not tried yet; that belongs to the device test of 035.
