import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWavHeader } from "../src/wav.ts";
import { wavHeader } from "./helpers.ts";

test("017/D4: PCM 16 and 24 bit at 48 and 44.1 kHz", () => {
  assert.deepEqual(parseWavHeader(wavHeader({ rate: 48000, frames: 687761 })), { rate: 48000, frames: 687761 });
  assert.deepEqual(parseWavHeader(wavHeader({ rate: 44100, frames: 7327, bits: 24 })), { rate: 44100, frames: 7327 });
  assert.deepEqual(parseWavHeader(wavHeader({ rate: 44100, frames: 100, channels: 1 })), { rate: 44100, frames: 100 });
});

test("017/D4: 32-bit float and the extensible format", () => {
  assert.deepEqual(parseWavHeader(wavHeader({ rate: 48000, frames: 500, format: 3, bits: 32 })), {
    rate: 48000,
    frames: 500,
  });
  assert.deepEqual(parseWavHeader(wavHeader({ rate: 48000, frames: 500, format: 0xfffe, bits: 32 })), {
    rate: 48000,
    frames: 500,
  });
});

test("017/D4: MPC chunk order (fmt, atem, smpl, meta, data)", () => {
  const h = wavHeader({ rate: 44100, frames: 24974, extra: ["atem", "smpl", "meta"] });
  assert.deepEqual(parseWavHeader(h), { rate: 44100, frames: 24974 });
});

test("017/D4: data chunk past the bytes read: rate only", () => {
  const h = wavHeader({ rate: 48000, frames: 10, extra: ["meta"], withData: false });
  assert.deepEqual(parseWavHeader(h), { rate: 48000 });
});

test("017/D4: not a WAV, an unknown format or no fmt chunk is undefined", () => {
  assert.equal(parseWavHeader(Buffer.from("not a wav file at all")), undefined);
  assert.equal(parseWavHeader(Buffer.alloc(0)), undefined);
  assert.equal(parseWavHeader(wavHeader({ rate: 48000, frames: 5, format: 85 })), undefined);
  const noFmt = Buffer.concat([Buffer.from("RIFF\0\0\0\0WAVE", "latin1"), Buffer.from("data\x04\0\0\0abcd", "latin1")]);
  assert.equal(parseWavHeader(noFmt), undefined);
});

test("021/D3: chop slice bounds from the atem chunk, in frames", () => {
  const h = wavHeader({
    rate: 44100,
    frames: 377598,
    slices: [
      [2, 14569],
      [14569, 26246],
      [26246, 38578],
    ],
  });
  assert.deepEqual(parseWavHeader(h), {
    rate: 44100,
    frames: 377598,
    slices: [
      [2, 14569],
      [14569, 26246],
      [26246, 38578],
    ],
  });
});

test("021/D4: a data chunk after byte 4096 is found in the bytes read; a cut-off atem gives no slices", () => {
  const h = wavHeader({ rate: 44100, frames: 1000, slices: [[0, 500]], atemPad: 11000 });
  assert.ok(h.length > 4096);
  assert.deepEqual(parseWavHeader(h), { rate: 44100, frames: 1000, slices: [[0, 500]] });
  assert.deepEqual(parseWavHeader(h.subarray(0, 4096)), { rate: 44100 });
});

test("021/D3: slices are kept when the data chunk lies past the bytes read; a slice without frames ends the list", () => {
  const h = wavHeader({ rate: 44100, frames: 1000, slices: [[0, 500]], atemPad: 16336 });
  assert.deepEqual(parseWavHeader(h.subarray(0, 16384)), { rate: 44100, slices: [[0, 500]] });
  const bad = wavHeader({
    rate: 44100,
    frames: 1000,
    slices: [
      [0, 500],
      [500, 500],
      [600, 900],
    ],
  });
  assert.deepEqual(parseWavHeader(bad)!.slices, [[0, 500]]);
  assert.equal(parseWavHeader(wavHeader({ rate: 44100, frames: 1000, slices: [[500, 0]] }))!.slices, undefined);
});
