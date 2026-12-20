-- Runs src/mpc/mpcmate.lua against a made-up MPC: lua5.4 test/lua/mpcmate_test.lua (in the repo root)
local real_print, real_loadfile = print, loadfile
local lines, saved, state, save_result, dev, make_device, stopped, settings, setting_fails, written, late
local sent, sysex, timer_started, timer_stops

-- A made-up clip matrix with a history that behaves like the one seen on the device (008): a step is added by every call
-- that changes something, Undo does not lower NumCommands, a new step cuts off what was undone.
function make_device()
  local d = { clips = {}, steps = {}, pos = 0, selected = { 4, 0 }, calls = {}, fail = {}, names = { [0] = "Kit", "Drm", "Bass", "Lead", "Lead 2" } }
  local function key(c, r) return c .. "," .. r end
  local function step(undo, redo)
    for i = #d.steps, d.pos + 1, -1 do d.steps[i] = nil end
    d.steps[#d.steps + 1] = { undo = undo, redo = redo }
    d.pos = #d.steps
  end
  local function call(name) d.calls[#d.calls + 1] = name; if d.fail[name] then error("fails: " .. name) end end
  local m = {}
  function m.GetRows() return 9 end
  function m.GetTrackName(i) return d.names[i] end
  function m.HasClip(c, r) return d.clips[key(c, r)] ~= nil end
  function m.GetSelectedClipColumn() return d.selected[1] end
  function m.GetSelectedClipRow() return d.selected[2] end
  function m.SelectClip(c, r) call("SelectClip"); d.selected = { c, r } end
  function m.CreateClip(c, r)
    call("CreateClip")
    local k = key(c, r); d.clips[k] = { events = {}, name = "Lead 1", stop = 15360 }
    step(function() d.clips[k] = nil end, nil)
  end
  function m.CopyClip(fc, fr, tc, tr)
    call("CopyClip")
    local k, from = key(tc, tr), d.clips[key(fc, fr)]
    local copy = { events = { table.unpack(from.events) }, name = from.name, stop = from.stop }
    d.clips[k] = copy
    step(function() d.clips[k] = nil end, nil)
  end
  function m.DeleteClip(c, r) call("DeleteClip"); d.clips[key(c, r)] = nil end
  function m.SetClipEnd(c, r, p) call("SetClipEnd"); d.clips[key(c, r)].stop = p; step(function() end, nil) end
  function m.SetClipLoopEnd(c, r, p) call("SetClipLoopEnd"); step(function() end, nil) end
  function m.SetClipName(c, r, n) call("SetClipName"); d.clips[key(c, r)].name = n; step(function() end, nil) end
  m.selectedClip = { events = {
    CreateNoteEvent = function(note, at, velocity, length, probability)
      call("CreateNoteEvent")
      local clip = d.clips[key(d.selected[1], d.selected[2])]
      if not clip then return 0 end -- a number comes back when there is no clip
      local event = string.format("note %d %d %.3f %d %d", note, at, velocity, length, probability)
      clip.events[#clip.events + 1] = event
      step(function() clip.events[#clip.events] = nil end, nil)
      return event
    end,
    GetSize = function() local clip = d.clips[key(d.selected[1], d.selected[2])]; return clip and #clip.events or 0 end,
  } }
  -- the normal tracks as the script finds them: Kit and Drm are drums, the rest plugins
  local types = { [0] = "Drum", "Keygroup", "Plugin", "Plugin", "Plugin" }
  d.tracks = { Count = { value = 5 } }
  for i = 0, 4 do d.tracks[i] = { Name = { value = d.names[i] }, Type = { value = types[i] } } end
  d.matrix = m
  d.history = {
    NumCommands = function() return #d.steps end,
    CanRedo = function() return d.pos < #d.steps end,
    CanUndo = function() return d.pos > 0 end,
    UndoToIndex = function(n) call("UndoToIndex"); while d.pos > n do d.steps[d.pos].undo(); d.pos = d.pos - 1 end end,
  }
  function d.undo() d.steps[d.pos].undo(); d.pos = d.pos - 1 end -- what the user's Undo does
  return d
end

local function property(key)
  return setmetatable({}, { __index = function(_, k) if k == "value" then return state[key] end end })
end

local function start(before)
  lines, saved, save_result, sent = {}, {}, true, {}
  settings, setting_fails, written, late = {}, nil, false, 0
  timer_started, timer_stops = {}, 0
  dev = make_device()
  state = { popup = "No Popup", playing = false, record = 0 }
  print = function(text) lines[#lines + 1] = text end
  local real = {
    engineMode = { CurrentPopup = property("popup") },
    sequencer = { Playing = property("playing"), RecordState = property("record") },
    project = { Save = function(path) saved[#saved + 1] = path; return save_result end },
    clipMatrix = dev.matrix, commandManager = dev.history, tracks = { normalTracks = dev.tracks },
    engine = { SetUserSetting = function(key, value)
      -- the answer must be sent before the first write (037/D3)
      settings[#settings + 1] = { key, value, sent_before = #sent }
      if #settings == 2 then written = true end
      if setting_fails == #settings then error("fails: SetUserSetting") end
    end },
  }
  -- every access to mpc after the second write is counted: the script must not touch mpc after it (037/D3)
  mpc = setmetatable({}, { __index = function(_, k) if written then late = late + 1 end return real[k] end, __newindex = function(_, k, v) real[k] = v end })
  sysex = nil
  mpcmate = {
    timer = {
      Start = function(ms) stopped = false; timer_started[#timer_started + 1] = ms end,
      Stop = function() stopped = true; timer_stops = timer_stops + 1 end,
    },
    midiOut = { SendMIDISysex = function(bytes, port) assert(port == 0); sent[#sent + 1] = bytes end },
    mappings = { script = { SetHandleSysex = function(on) sysex = on end } },
  }
  if before then before() end
  real_loadfile("src/mpc/mpcmate.lua")()
  mpcmate.OnLoad()
end

-- What the script sent, put together as the tool does it: the texts of the messages, and their parts as they went out.
local function messages()
  local texts, open = {}, nil
  for _, bytes in ipairs(sent) do
    assert(bytes:sub(1, 2) == "\x7D\x61", "manufacturer and kind")
    assert(#bytes + 2 <= 4096, "a message of more than 4096 bytes is cut by the device")
    local k, n = bytes:byte(3), bytes:byte(4)
    assert(k >= 1 and k <= n and n <= 127, "part numbers")
    if k == 1 then open = { n = n, text = "", next = 1 } end
    assert(open and open.n == n and open.next == k, "parts in order")
    open.next = k + 1
    open.text = open.text .. bytes:sub(5)
    if k == n then texts[#texts + 1] = open.text; open = nil end
  end
  assert(open == nil, "every message ends")
  return texts
end
local function said(id)
  for _, text in ipairs(messages()) do
    if text:find("answer " .. id .. " ", 1, true) then return text end
  end
end

-- A request as the tool sends it: the text of a Lua table, every byte but letters and digits as %XX.
local function encode(text) return (text:gsub("[^%w]", function(c) return string.format("%%%02X", c:byte()) end)) end
local function request(text) mpcmate.HandleMIDISysex("\x7D\x71" .. encode(text)) end

local function send(id, cmd, protocol)
  request(string.format('return { id = "%s", cmd = "%s", protocol = %d }', id, cmd, protocol or 4))
end

local function count(text)
  local n = 0
  for _, line in ipairs(lines) do if line == "[mpc-mate] " .. text or line:find("^%[mpc%-mate%] " .. text .. " reason=") then n = n + 1 end end
  return n
end
local function check(name, ok) assert(ok, name .. "\n" .. table.concat(lines, "\n")); real_print("ok  " .. name) end

start()
check("says that it is ready, in the journal and over MIDI", count("script 4 ready dev") == 1 and messages()[1] == "ready 4 dev" and sysex == true)
check("without a command nothing is answered", #lines == 1 and #sent == 1)
send("a", "ping")
check("ping is taken and answered once", count("taken a") == 1 and count("answer a pong 4") == 1 and said("a") == "answer a pong 4")

send("b", "save")
check("save goes to the one place", said("b") == "answer b saved" and #saved == 1 and saved[1] == "/nvme/mpc-mate/copy.xpj")

for reason, set in pairs({
  playing = { playing = true }, recording = { record = 2, playing = true }, dialog = { popup = "Mode Select" },
}) do
  start(); for k, v in pairs(set) do state[k] = v end
  send("c", "save")
  check("no save: " .. reason, #saved == 0 and said("c") == "answer c refused " .. reason)
end

start(); mpc.sequencer = nil; send("d", "save")
check("no save when the state cannot be read", #saved == 0 and said("d") == "answer d refused dialog")

start(); save_result = false; send("e", "save")
check("a Save that fails is said, with what the MPC said", said("e") == "answer e refused failed reason=Save%20returned%20false")

start(); send("f", "save", 3); send("g", "later"); send("h", "save", 1)
check("another protocol and unknown commands are refused",
  #saved == 0 and said("f") == "answer f refused outdated" and said("g") == "answer g refused outdated"
  and said("h") == "answer h refused outdated") -- protocol 1 saved to /tmp, the first build

start()
for _, text in ipairs({ "return {", "os.exit(1)", "return { id = 5 }", 'return { id = "a b", cmd = "save" }', 'return { id = "x", cmd = "save", protocol = 4, n = os.exit(1) }' }) do
  request(text)
end
mpcmate.HandleMIDISysex("\x7D\x71%ZZ"); mpcmate.HandleMIDISysex("\x7D\x72return { id = 'a', cmd = 'ping', protocol = 4 }"); mpcmate.HandleMIDISysex(nil)
check("a message that is no command does nothing, and nothing can be called from it", #saved == 0 and #lines == 1 and #sent == 1)

-- a raw text, as the tool sends it: only the bytes that could break Lua are encoded
mpcmate.HandleMIDISysex('\x7D\x71return { id = "raw1", cmd = "ping", protocol = 4 } -- 100%25')
check("a text with spaces and a %XX is read as it stands", said("raw1") == "answer raw1 pong 4")

-- 008: writing clips ------------------------------------------------------------------------------------------------

local function lit(v)
  if type(v) == "table" then
    local parts = {}
    for k, x in pairs(v) do parts[#parts + 1] = (type(k) == "number" and "" or "[" .. string.format("%q", k) .. "]=") .. lit(x) end
    return "{" .. table.concat(parts, ",") .. "}"
  elseif type(v) == "string" then return string.format("%q", v) end
  return tostring(v)
end

local notes = { { 60, 0, 0.25, 240 }, { 64, 960, 0.5, 480 }, { 67, 1920, 1.0, 960 } }
local function command(id, fields)
  fields.id, fields.protocol = id, fields.protocol or 4
  request("return " .. lit(fields))
end
local function write(id, extra)
  local r = { cmd = "write", row = 2, track = "Lead", pulses = 7680, name = "Idea", notes = notes }
  for k, v in pairs(extra or {}) do r[k] = v ~= false and v or nil end -- false: leave the field out
  command(id, r)
end
local function answered(id, text)
  local answer = said(id)
  return answer ~= nil and answer:find("answer " .. id .. " " .. text, 1, true) == 1
end

start(); write("w1")
check("a clip with notes is written", answered("w1", "written slot=3,2 notes=3 events=3 selection=restored name=set steps=0-"))
check("clip, length and notes are in the slot", dev.clips["3,2"] and #dev.clips["3,2"].events == 3 and dev.clips["3,2"].stop == 7680 and dev.clips["3,2"].name == "Idea")
check("the selection is as before", dev.selected[1] == 4 and dev.selected[2] == 0)
check("the length is set before the first note", (function()
  local at_end, at_note
  for i, c in ipairs(dev.calls) do if c == "SetClipLoopEnd" then at_end = i end; if c == "CreateNoteEvent" and not at_note then at_note = i end end
  return at_end and at_note and at_end < at_note
end)())

start(); dev.selected = { 3, 1 }; dev.clips["3,1"] = { events = {} }; write("w2")
check("a selected clip slot is put back as well", dev.selected[1] == 3 and dev.selected[2] == 1)

for reason, set in pairs({ playing = { playing = true }, recording = { record = 2, playing = true }, dialog = { popup = "Mode Select" } }) do
  start(); for k, v in pairs(set) do state[k] = v end
  write("x")
  check("no write: " .. reason, answered("x", "refused " .. reason) and next(dev.clips) == nil and #dev.calls == 0)
end

start(); dev.clips["3,2"] = { events = {} }; write("o1")
check("an occupied slot is refused with the free scenes, and nothing changes", answered("o1", "refused occupied free=1,3,4,5,6,7,8") and not answered("o1", "refused occupied free=1,3,4,5,6,7,8 ours=yes") and #dev.steps == 0)
start(); write("o2"); write("o3")
check("the slot of the last write is called ours", answered("o3", "refused occupied free=1,3,4,5,6,7,8 ours=yes"))
start(); for row = 1, 8 do dev.clips["3," .. row] = { events = {} } end; write("o4")
check("a column without a free scene says so", answered("o4", "refused occupied free=") and said("o4"):find("free=\n?$") ~= nil)

start(); write("t1", { track = "Nope" })
check("an unknown track is refused with the names of the tracks", answered("t1", "refused track-unknown track=Nope known=Kit,Drm,Bass,Lead,Lead%202") and #dev.calls == 0)
start(); write("t2", { track = "Bass" })
check("the track is found by its name, whatever column it has", answered("t2", "written slot=2,2") and dev.clips["2,2"] ~= nil and dev.clips["3,2"] == nil)
for _, track in ipairs({ "Kit", "Drm" }) do
  start(); write("t3", { track = track })
  check("a track that is not a plugin track is refused: " .. track, answered("t3", "refused track-type track=" .. track .. " type=") and #dev.calls == 0)
end
check("the type is named", answered("t3", "refused track-type track=Drm type=Keygroup"))
start(); write("r1", { row = 9 })
check("a scene beyond the matrix is refused with the number of scenes", answered("r1", "refused row-unknown rows=8 scene=9"))
start(); write("r2", { row = 0 })
check("row 0, the arrangement, is refused", answered("r2", "refused row-unknown rows=8 scene=0"))
start(); write("r3", { row = 8 })
check("the last scene is written", answered("r3", "written slot=3,8"))
start(); write("s1", { pulses = 100 })
check("a length that is not valid is refused", answered("s1", "refused invalid") and #dev.calls == 0)
for i, bad in ipairs({ { { 128, 0, 0.5, 10 } }, { { 60, 0, 0, 10 } }, { { 60, 0, 1.5, 10 } }, { { 60, -1, 0.5, 10 } }, { { 60, 0, 0.5, 0 } }, {}, { 5 } }) do
  start(); write("n" .. i, { notes = bad })
  check("invalid notes are refused " .. i, answered("n" .. i, "refused invalid") and #dev.calls == 0)
end
start(); write("p1", { protocol = 2 })
check("another protocol is refused", answered("p1", "refused outdated") and #dev.calls == 0)
for i, bad in ipairs({ { pulses = 959 }, { pulses = 61441 }, { pulses = 960.5 }, { row = "2" }, { track = 5 }, { name = 5 } }) do
  start(); write("v" .. i, bad)
  check("a request that is not well formed is refused " .. i, answered("v" .. i, "refused invalid") and #dev.calls == 0)
end
start(); write("v9", { pulses = 960 }); write("v10", { pulses = 61440, row = 3 })
check("1 and 64 beats are written", answered("v9", "written") and answered("v10", "written") and dev.clips["3,3"].stop == 61440)

start(); dev.clips["3,1"] = { events = { "a", "b" }, name = "Lead 1", stop = 7680 }
write("c1", { track = "Lead 2", row = 1, pulses = false, from = { row = 1, track = "Lead" }, name = "Copy" })
check("a copy keeps the notes and gets the new ones and its own name; its length is unknown", answered("c1", "written slot=4,1 notes=3 events=5 selection=restored name=set")
  and said("c1"):find(" length=unknown", 1, true) ~= nil
  and #dev.clips["4,1"].events == 5 and dev.clips["4,1"].name == "Copy" and #dev.clips["3,1"].events == 2 and dev.clips["3,1"].name == "Lead 1")
start(); write("c4"); check("a new clip does not say that its length is unknown", said("c4"):find("length", 1, true) == nil)
start(); dev.clips["2,1"] = { events = { "a" }, name = "Bass 1", stop = 7680 }
write("c3", { track = "Lead 2", row = 1, pulses = false, from = { row = 1, track = "Kit" } })
check("a source on a drum track is refused", answered("c3", "refused track-type track=Kit type=Drum") and #dev.steps == 0)
start(); write("c5", { track = "Lead 2", row = 1, pulses = false, from = { row = 1, track = "Nope" } })
check("a source track that is unknown is refused", answered("c5", "refused track-unknown track=Nope known=") and #dev.steps == 0)
start(); write("c6", { track = "Lead 2", row = 1, pulses = false, from = { row = 9, track = "Lead" } })
check("a source scene beyond the matrix is refused", answered("c6", "refused row-unknown rows=8 scene=9") and #dev.steps == 0)
start(); write("c2", { pulses = false, from = { row = 1, track = "Lead" } })
check("a missing source is refused", answered("c2", "refused source-missing") and #dev.steps == 0)
start(); dev.clips["3,1"] = { events = {}, name = "x", stop = 960 }; dev.clips["3,2"] = { events = {} }
write("c7", { pulses = false, from = { row = 1, track = "Lead" } })
check("the target is checked before the source", answered("c7", "refused occupied"))

start(); dev.fail.CreateNoteEvent = true; write("f1")
check("a failure in the middle goes back to the state before", answered("f1", "refused failed rolled-back") and next(dev.clips) == nil and dev.selected[1] == 4)
check("a failure in the middle carries the error of the MPC", said("f1"):find("fails%3A%20CreateNoteEvent", 1, true) ~= nil)
start(); dev.fail.SetClipName = true; write("f2")
check("a name that cannot be set is said and the clip stays", answered("f2", "written slot=3,2 notes=3 events=3 selection=restored name=failed") and dev.clips["3,2"] ~= nil)
check("a name that cannot be set carries the error of the MPC", said("f2"):find("fails%3A%20SetClipName", 1, true) ~= nil)
start(); write("f3", { name = false })
check("without a name the answer says so", answered("f3", "written slot=3,2 notes=3 events=3 selection=restored name=none"))

-- taking back
start(); write("b1"); command("b2", { cmd = "takeback" })
check("the last write is taken back in one step", answered("b2", "taken-back slot=3,2") and dev.clips["3,2"] == nil and dev.selected[1] == 4 and dev.selected[2] == 0)
-- the user pressed Undo before the write: the list still holds the undone steps, a new step cuts them off
start(); dev.matrix.CreateClip(3, 5); dev.matrix.SetClipEnd(3, 5, 3840); dev.undo(); dev.undo()
write("u1"); command("u2", { cmd = "takeback" })
check("Undo before the write: the take back leaves nothing of the write", answered("u2", "taken-back slot=3,2") and dev.clips["3,2"] == nil)
start(); dev.matrix.CreateClip(3, 5); dev.undo(); write("u3", { name = "N" })
check("after Undo and a write the slot of the user's undone clip stays empty", answered("u3", "written slot=3,2") and dev.clips["3,5"] == nil)
start(); command("b3", { cmd = "takeback" })
check("without a write there is nothing to take back", answered("b3", "refused nothing-to-take-back"))
start(); write("b4"); dev.undo(); command("b5", { cmd = "takeback" })
check("after the user's Undo it is refused", answered("b5", "refused history-changed"))
start(); write("b6"); dev.clips["3,3"] = { events = {} }; dev.matrix.SetClipEnd(3, 3, 3840); command("b7", { cmd = "takeback" })
check("after another step it is refused and the clip stays", answered("b7", "refused history-changed") and dev.clips["3,2"] ~= nil)
start(); write("b8"); table.insert(dev.clips["3,2"].events, "by hand"); command("b9", { cmd = "takeback" })
check("a clip with other notes than written is refused", answered("b9", "refused history-changed") and dev.clips["3,2"] ~= nil)
start(); write("b10"); command("b11", { cmd = "takeback" }); command("b12", { cmd = "takeback" })
check("a take back works once", answered("b12", "refused nothing-to-take-back"))
start(); write("b13"); state.playing = true; command("b14", { cmd = "takeback" })
check("no take back while playing", answered("b14", "refused playing") and dev.clips["3,2"] ~= nil)
start(); write("b15"); start(); command("b16", { cmd = "takeback" })
check("a restart of the script loses the record", answered("b16", "refused nothing-to-take-back"))

start(); request('return { id = "e1", cmd = "write", protocol = 4, row = 2, track = "Lead", pulses = 7680, notes = { { 60, 0, 0.5, 10 } }, name = os.exit(1) }')
check("a request cannot call anything", #dev.calls == 0 and next(dev.clips) == nil and #sent == 1)

-- names with the bytes that break a message, and answers in parts (039)
local nasty_name = "Le'a\\d\nx\r%"
start(); dev.names[4] = nasty_name; dev.tracks[4].Name.value = nasty_name; write("n1", { track = nasty_name })
check("a name with a quote, a backslash and line breaks arrives whole", answered("n1", "written slot=4,2") and dev.clips["4,2"] ~= nil)
start(); write("n2", { track = nasty_name })
check("and goes back whole in a refusal", answered("n2", "refused track-unknown track=Le%27a%5Cd%0Ax%0D%25 known=Kit,Drm,Bass,Lead,Lead%202"))

start()
dev.tracks.Count.value = 400
for i = 0, 399 do dev.tracks[i] = { Name = { value = string.format("Track number %03d with a long name", i) }, Type = { value = "Plugin" } } end
write("p2", { track = "Nope" })
local parts_of_p2 = 0
for _, bytes in ipairs(sent) do if bytes:byte(4) and bytes:byte(4) > 1 then parts_of_p2 = bytes:byte(4) end end
check("an answer of more than 4000 bytes goes out in parts and is put together", parts_of_p2 >= 3 and #said("p2") > 8000 and answered("p2", "refused track-unknown track=Nope known=Track%20number%20000%20with%20a%20long%20name,"))
check("every part holds at most 4000 bytes", (function() for _, b in ipairs(sent) do if #b - 4 > 4000 then return false end end return true end)())

start()
local count_tracks = 3000
dev.tracks.Count.value = count_tracks
local long = string.rep("x", 200)
for i = 0, count_tracks - 1 do dev.tracks[i] = { Name = { value = long .. i }, Type = { value = "Plugin" } } end
write("p3", { track = "Nope" })
check("an answer over 127 parts is refused as too large", said("p3") == "answer p3 refused too-large" and #messages() == 2)

-- reload (037/D3, D3a)
start(); send("r1", "reload")
check("reload answers first and only starts a timer", said("r1") == "answer r1 reloading" and #settings == 0 and #timer_started == 1 and timer_started[1] == 10)
mpcmate.HandleTimer()
check("the timer stops itself and writes the one key off and on, after the answer",
  stopped == true and #settings == 2
  and settings[1][1] == "Enhancements.UnverifiedControllerScripts" and settings[1][2] == "0"
  and settings[2][1] == "Enhancements.UnverifiedControllerScripts" and settings[2][2] == "1"
  and settings[1].sent_before == 2)
mpcmate.HandleTimer()
check("a timer that comes again does not reload twice", #settings == 2)
for _, why in ipairs({ { "playing", true, "playing" }, { "record", 1, "recording" }, { "popup", "Save", "dialog" }, { "playing", nil, "dialog" } }) do
  start(); state[why[1]] = why[2]; send("g", "reload"); mpcmate.HandleTimer()
  check("reload is refused: " .. why[3], said("g") == "answer g refused " .. why[3] and #settings == 0 and #timer_started == 0)
end
start(); send("r2", "reload", 2); mpcmate.HandleTimer()
check("reload of another protocol is refused", said("r2") == "answer r2 refused outdated" and #settings == 0)
start(); setting_fails = 1; send("r3", "reload"); mpcmate.HandleTimer()
check("a failing first write is logged and said, and the script stays", said("r3") == "answer r3 reloading" and count("reload failed first") == 1 and #settings == 1
  and messages()[#messages()]:find("^reload failed first reason=") ~= nil)
send("r3b", "ping")
check("after a failed first write the script still answers", said("r3b") == "answer r3b pong 4")
start(); setting_fails = 2; send("r4", "reload"); mpcmate.HandleTimer()
check("a failing second write is logged and said", count("reload failed second") == 1 and #settings == 2 and messages()[#messages()]:find("^reload failed second reason=") ~= nil)
start(); send("r6", "reload"); mpcmate.HandleTimer()
check("nothing of mpc is touched after the second write", #settings == 2 and late == 0)
start(); send("r5", "ping")
check("only reload writes a setting and starts a timer", #settings == 0 and #timer_started == 0)

-- 009: what is in front of the user --------------------------------------------------------------------------------

-- Adds what `state` reads to the made-up MPC; `track` is the selected one.
local function selected_track(track, playing_clips)
  local d = dev
  local function value(v) return { value = v } end
  mpc.tracks = {
    currentTrack = { Index = value(track.index), Name = value(track.name), Type = value(track.type), PluginPresetName = value(track.preset) },
    SizeNormalTracks = function() return 5 end,
  }
  mpc.engineMode.CurrentMode = value("Clip Matrix")
  mpc.project.BPM = value(130.5)
  d.matrix.GetClipName = function(c, r) return d.clips[c .. "," .. r].name end
  -- every other function of these tables counts as a call that changes something
  for _, t in ipairs({ mpc.tracks, mpc.sequencer, mpc.engineMode, mpc.project, d.matrix }) do
    setmetatable(t, { __index = function(_, k) return function() d.calls[#d.calls + 1] = k end end })
  end
  d.asked = 0
  d.matrix.ClipIsPlaying = function(c, r)
    assert(c >= 0 and c < 5 and r >= 1 and r < 9, "only slots that exist")
    d.asked = d.asked + 1
    return (playing_clips or {})[c .. "," .. r] == true
  end
end
local function state_line(id)
  local found
  for _, text in ipairs(messages()) do
    local lines_of = {}
    for line in text:gmatch("[^\n]+") do lines_of[#lines_of + 1] = line end
    for i, line in ipairs(lines_of) do
      local rest = line:match("^state " .. id .. " (.*)$")
      if rest then assert(not found, "one state line"); found = { text = rest, after = lines_of[i + 1] } end
    end
  end
  return found
end
local function field(id, key) return (" " .. state_line(id).text .. " "):match(" " .. key .. "=(%S*) ") end
local LEAD = { index = 4, name = "Lead 2", type = "Plugin", preset = "Confused Chord" }

start(); selected_track(LEAD, { ["2,3"] = true, ["4,8"] = true }); dev.clips["4,3"] = { events = {}, name = "Lead 2" }; dev.selected = { 4, 3 }
send("s1", "state")
check("state says what is in front of the user", state_line("s1").text ==
  "clip=4,3 hasclip=yes clipname=Lead%202 track=4 trackname=Lead%202 tracktype=Plugin preset=Confused%20Chord mode=Clip%20Matrix popup=No%20Popup playing=no record=0 tempo=130.5 started=2,3,Bass;4,8,Lead%202")
check("state is answered once, in the message of its line and after it", count("answer s1 state") == 1 and state_line("s1").after == "answer s1 state")
check("every slot of the matrix is asked once", dev.asked == 40)
check("state changes nothing", #dev.calls == 0 and #saved == 0 and #settings == 0 and #dev.steps == 0)

start(); selected_track(LEAD); dev.selected = { 4, 5 }; send("s2", "state")
check("an empty slot", field("s2", "clip") == "4,5" and field("s2", "hasclip") == "no" and field("s2", "clipname") == "" and field("s2", "started") == "")
start(); selected_track(LEAD); dev.selected = { 4, 0 }; send("s3", "state")
check("row 0 is told, without a clip", field("s3", "clip") == "4,0" and field("s3", "hasclip") == "no")

start(); selected_track(LEAD); state.playing = true; state.record = 2; state.popup = "Save"; send("s4", "state")
check("state is answered while the MPC plays, records and shows a dialog",
  count("answer s4 state") == 1 and field("s4", "playing") == "yes" and field("s4", "record") == "2" and field("s4", "popup") == "Save")

local nasty = 'a b;"c"=%\n[mpc-mate] answer s5 saved ü'
start(); selected_track({ index = 4, name = nasty, type = "Plugin" }); dev.clips["4,3"] = { name = "?" }; dev.selected = { 4, 3 }; send("s5", "state")
check("a name cannot end its value or look like an answer",
  field("s5", "trackname") == "a%20b%3B%22c%22%3D%25%0A%5Bmpc-mate%5D%20answer%20s5%20saved%20%C3%BC" and field("s5", "clipname") == "%3F")
check("what cannot be read is ?", field("s5", "preset") == "?")

for _, kind in ipairs({ "Output", "Send", "Submix" }) do
  start(); selected_track({ index = 30, name = "X", type = kind }); dev.selected = { 4, 3 }; send("s6", "state")
  check("no column for a master track: " .. kind, field("s6", "clip") == "?" and field("s6", "hasclip") == "?" and field("s6", "clipname") == "?" and field("s6", "tracktype") == kind)
end

start(); selected_track(LEAD); dev.matrix.ClipIsPlaying = function() error("fails") end; mpc.sequencer = nil; send("s7", "state")
check("a read that fails does not stop the answer",
  field("s7", "started") == "?" and field("s7", "playing") == "?" and field("s7", "record") == "?" and field("s7", "track") == "4" and count("answer s7 state") == 1)
start(); dev.matrix.GetSelectedClipColumn = nil; send("s8", "state")
check("without a project the script answers", field("s8", "clip") == "?" and field("s8", "trackname") == "?" and count("answer s8 state") == 1)

start(); selected_track(LEAD); mpc.tracks.SizeNormalTracks = function() return 400 end; send("s13", "state")
check("a huge matrix is not asked slot by slot", field("s13", "started") == "?" and dev.asked == 0)

start(); selected_track(LEAD)
local real_concat = table.concat
table.concat = function(...) table.concat = real_concat; error("fails") end
send("s14", "state")
table.concat = real_concat
check("a reading that fails as a whole is said", count("state s14 failed") == 1 and count("answer s14 state") == 1)

start(); selected_track(LEAD); command("s9", { cmd = "save", state = true })
check("a save brings no state: the tool asks for it with a request of its own", #saved == 1 and said("s9") == "answer s9 saved" and state_line("s9") == nil)
start(); selected_track(LEAD); send("s11", "save")
check("no state line unless asked for", state_line("s11") == nil)
start(); selected_track(LEAD); send("s12", "state", 3)
check("state of another protocol is refused", state_line("s12") == nil and said("s12") == "answer s12 refused outdated")

start()
mpcmate.OnUnload()
check("unloading stops the timer, gives SysEx back and says so", stopped == true and sysex == false and count("script unloaded") == 1)
check("all seven callbacks exist", mpcmate.HandleMIDINoteOn and mpcmate.HandleMIDINoteOff and mpcmate.HandleMIDICC and mpcmate.HandleMIDISysex and mpcmate.HandleTimer and mpcmate.OnLoad and mpcmate.OnUnload)
start(); write("w9"); start(); command("b16", { cmd = "takeback" })
check("loading again starts clean and ready, with the record forgotten", count("script 4 ready dev") == 1 and messages()[1] == "ready 4 dev" and answered("b16", "refused nothing-to-take-back"))
start(function() mpcmate.mappings.script.SetHandleSysex = function() error("no SysEx here") end end)
check("without SysEx the script does not say ready, and says why in the journal", #sent == 0 and count("no SysEx, not ready") == 1 and count("script 4 ready dev") == 0)
start(); mpcmate.midiOut = nil; send("m1", "ping")
check("a port that is not there does not stop the script", count("answer m1 pong 4") == 1)

-- the contract with the tool: a request as the real encoder of the tool wrote it into a file (test/mpcmate.test.ts) ------
-- The name has a quote, a backslash, both line breaks, a percent sign, a double quote and an umlaut, as in the test of the tool.
local contract_file = arg and arg[1]
if contract_file then
  local name = "a'b\\c\n\r%\"\xC3\xBC"
  local file = assert(io.open(contract_file, "rb"))
  local body = file:read("a")
  file:close()
  start(); dev.names[3] = name; dev.tracks[3].Name.value = name
  mpcmate.HandleMIDISysex("\x7D\x71" .. body)
  check("a request from the real encoder of the tool is read: odd name, 256 notes", answered("contract1", "written slot=3,2 notes=256 events=256"))
  check("track and clip name arrive byte for byte", dev.clips["3,2"] ~= nil and dev.clips["3,2"].name == name and #dev.clips["3,2"].events == 256)
end

real_print("all ok")
