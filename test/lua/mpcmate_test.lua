-- Runs src/mpc/mpcmate.lua against a made-up MPC: lua5.4 test/lua/mpcmate_test.lua (in the repo root)
local real_print, real_loadfile = print, loadfile
local lines, saved, file, state, save_result, dev, make_device, stopped, settings, setting_fails, written, late
local PATH = "/tmp/mpc-mate/command.lua"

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
  lines, saved, file, save_result = {}, {}, nil, true
  settings, setting_fails, written, late = {}, nil, false, 0
  dev = make_device()
  state = { popup = "No Popup", playing = false, record = 0 }
  print = function(text) lines[#lines + 1] = text end
  loadfile = function(path, mode, env)
    assert(path == PATH and mode == "t" and next(env) == nil, "text mode and nothing to call")
    if file then return load(file, path, mode, env) end
    return nil, "no such file"
  end
  local real = {
    engineMode = { CurrentPopup = property("popup") },
    sequencer = { Playing = property("playing"), RecordState = property("record") },
    project = { Save = function(path) saved[#saved + 1] = path; return save_result end },
    clipMatrix = dev.matrix, commandManager = dev.history,
    engine = { SetUserSetting = function(key, value)
      -- the journal line of the answer must stand before the first write (037/D3)
      settings[#settings + 1] = { key, value, lines_before = #lines }
      if #settings == 2 then written = true end
      if setting_fails == #settings then error("fails: SetUserSetting") end
    end },
  }
  -- every access to mpc after the second write is counted: the script must not touch mpc after it (037/D3)
  mpc = setmetatable({}, { __index = function(_, k) if written then late = late + 1 end return real[k] end, __newindex = function(_, k, v) real[k] = v end })
  mpcmate = { timer = { Start = function() stopped = false end, Stop = function() stopped = true end } }
  if before then before() end
  real_loadfile("src/mpc/mpcmate.lua")()
  mpcmate.OnLoad()
end

local function send(id, cmd, protocol)
  file = string.format('return { id = "%s", cmd = "%s", protocol = %d }', id, cmd, protocol or 3)
  mpcmate.HandleTimer()
  mpcmate.HandleTimer()
end

local function count(text)
  local n = 0
  for _, line in ipairs(lines) do if line == "[mpc-mate] " .. text then n = n + 1 end end
  return n
end
local function check(name, ok) assert(ok, name .. "\n" .. table.concat(lines, "\n")); real_print("ok  " .. name) end

start()
check("says that it is ready", count("script 3 ready dev") == 1)
mpcmate.HandleTimer()
check("without a command nothing is printed", #lines == 1)
send("a", "ping")
check("ping is taken and answered once, though the file stays", count("taken a") == 1 and count("answer a pong 3") == 1)

send("b", "save")
check("save goes to the one place", count("answer b saved") == 1 and #saved == 1 and saved[1] == "/nvme/mpc-mate/copy.xpj")

for reason, set in pairs({
  playing = { playing = true }, recording = { record = 2, playing = true }, dialog = { popup = "Mode Select" },
}) do
  start(); for k, v in pairs(set) do state[k] = v end
  send("c", "save")
  check("no save: " .. reason, #saved == 0 and count("answer c refused " .. reason) == 1)
end

start(); mpc.sequencer = nil; send("d", "save")
check("no save when the state cannot be read", #saved == 0 and count("answer d refused dialog") == 1)

start(); save_result = false; send("e", "save")
check("a Save that fails is said", count("answer e refused failed") == 1)

start(); send("f", "save", 4); send("g", "later"); send("h", "save", 1)
check("another protocol and unknown commands are refused",
  #saved == 0 and count("answer f refused outdated") == 1 and count("answer g refused outdated") == 1
  and count("answer h refused outdated") == 1) -- protocol 1 saved to /tmp, the first build

start(function() file = 'return { id = "old", cmd = "save", protocol = 3 }' end)
mpcmate.HandleTimer()
check("a command from before the start does not run", #saved == 0)

start()
for _, text in ipairs({ "return {", "os.exit(1)", "return { id = 5 }", 'return { id = "a b", cmd = "save" }' }) do
  file = text; mpcmate.HandleTimer()
end
check("a file that is no command does nothing", #saved == 0 and #lines == 1)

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
  fields.id, fields.protocol = id, fields.protocol or 3
  file = "return " .. lit(fields)
  mpcmate.HandleTimer(); mpcmate.HandleTimer()
end
local function write(id, extra)
  local r = { cmd = "write", column = 3, row = 2, track = "Lead", pulses = 7680, name = "Idea", notes = notes }
  for k, v in pairs(extra or {}) do r[k] = v ~= false and v or nil end -- false: leave the field out
  command(id, r)
end
local function answered(id, text)
  for _, line in ipairs(lines) do if line:find("[mpc-mate] answer " .. id .. " " .. text, 1, true) == 1 then return true end end
  return false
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
check("an occupied slot is refused and nothing changes", answered("o1", "refused occupied") and not answered("o1", "refused occupied ours=yes") and #dev.steps == 0)
start(); write("o2"); write("o3")
check("the slot of the last write is called ours", answered("o3", "refused occupied ours=yes"))

start(); write("t1", { track = "Bass" })
check("another track in that column is refused", answered("t1", "refused track-changed") and #dev.calls == 0)
start(); write("r1", { row = 9 })
check("a row beyond the matrix is refused", answered("r1", "refused rows"))
start(); write("r2", { row = 0 })
check("row 0 is refused", answered("r2", "refused invalid"))
start(); write("s1", { pulses = 100 })
check("a length that is not valid is refused", answered("s1", "refused invalid") and #dev.calls == 0)
for i, bad in ipairs({ { { 128, 0, 0.5, 10 } }, { { 60, 0, 0, 10 } }, { { 60, 0, 1.5, 10 } }, { { 60, -1, 0.5, 10 } }, { { 60, 0, 0.5, 0 } }, {}, { 5 } }) do
  start(); write("n" .. i, { notes = bad })
  check("invalid notes are refused " .. i, answered("n" .. i, "refused invalid") and #dev.calls == 0)
end
start(); write("p1", { protocol = 2 })
check("another protocol is refused", answered("p1", "refused outdated") and #dev.calls == 0)

start(); dev.clips["3,1"] = { events = { "a", "b" }, name = "Lead 1", stop = 7680 }
write("c1", { track = "Lead 2", column = 4, row = 1, pulses = false, from = { column = 3, row = 1, track = "Lead" }, name = "Copy" })
check("a copy keeps the notes and gets the new ones and its own name", answered("c1", "written slot=4,1 notes=3 events=5 selection=restored name=set")
  and #dev.clips["4,1"].events == 5 and dev.clips["4,1"].name == "Copy" and #dev.clips["3,1"].events == 2 and dev.clips["3,1"].name == "Lead 1")
start(); dev.clips["3,1"] = { events = { "a" }, name = "Lead 1", stop = 7680 }
write("c3", { track = "Lead 2", column = 4, row = 1, pulses = false, from = { column = 3, row = 1, track = "Bass" } })
check("a source column that holds another track is refused", answered("c3", "refused track-changed") and #dev.steps == 0)
start(); write("c2", { pulses = false, from = { column = 3, row = 1, track = "Lead" } })
check("a missing source is refused", answered("c2", "refused source-missing") and #dev.steps == 0)

start(); dev.fail.CreateNoteEvent = true; write("f1")
check("a failure in the middle goes back to the state before", answered("f1", "refused failed rolled-back") and next(dev.clips) == nil and dev.selected[1] == 4)
start(); dev.fail.SetClipName = true; write("f2")
check("a name that cannot be set is said and the clip stays", answered("f2", "written slot=3,2 notes=3 events=3 selection=restored name=failed") and dev.clips["3,2"] ~= nil)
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

start(); file = 'return { id = "e1", cmd = "write", protocol = 3, column = 3, row = 2, track = "Lead", pulses = 7680, notes = { { 60, 0, 0.5, 10 } }, name = os.exit(1) }'
mpcmate.HandleTimer(); mpcmate.HandleTimer()
check("a command file cannot call anything", #dev.calls == 0 and next(dev.clips) == nil)

-- reload (037/D3, D3a)
start(); send("r1", "reload")
check("reload answers first, then writes the one key off and on",
  count("answer r1 reloading") == 1 and #settings == 2
  and settings[1][1] == "Enhancements.UnverifiedControllerScripts" and settings[1][2] == "0"
  and settings[2][1] == "Enhancements.UnverifiedControllerScripts" and settings[2][2] == "1")
check("the answer is in the journal before the first write", settings[1].lines_before == 3 and lines[3] == "[mpc-mate] answer r1 reloading")
send("r1", "reload")
check("a command file that stays does not reload twice", #settings == 2)
for _, why in ipairs({ { "playing", true, "playing" }, { "record", 1, "recording" }, { "popup", "Save", "dialog" }, { "playing", nil, "dialog" } }) do
  start(); state[why[1]] = why[2]; send("g", "reload")
  check("reload is refused: " .. why[3], count("answer g refused " .. why[3]) == 1 and #settings == 0)
end
start(); send("r2", "reload", 2)
check("reload of another protocol is refused", count("answer r2 refused outdated") == 1 and #settings == 0)
start(); setting_fails = 1; send("r3", "reload")
check("a failing first write is logged and the script stays", count("answer r3 reloading") == 1 and count("reload failed first") == 1 and #settings == 1)
send("r3b", "ping")
check("after a failed first write the script still answers", count("answer r3b pong 3") == 1)
start(); setting_fails = 2; send("r4", "reload")
check("a failing second write is logged", count("reload failed second") == 1 and #settings == 2)
start(); send("r6", "reload")
check("nothing of mpc is touched after the second write", #settings == 2 and late == 0)
start(); send("r5", "ping")
check("only reload writes a setting", #settings == 0)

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
  for i, line in ipairs(lines) do
    local rest = line:match("^%[mpc%-mate%] state " .. id .. " (.*)$")
    if rest then assert(not found, "one state line"); found = { text = rest, at = i } end
  end
  return found
end
local function field(id, key) return (" " .. state_line(id).text .. " "):match(" " .. key .. "=(%S*) ") end
local LEAD = { index = 4, name = "Lead 2", type = "Plugin", preset = "Confused Chord" }

start(); selected_track(LEAD, { ["2,3"] = true, ["4,8"] = true }); dev.clips["4,3"] = { events = {}, name = "Lead 2" }; dev.selected = { 4, 3 }
send("s1", "state")
check("state says what is in front of the user", state_line("s1").text ==
  "clip=4,3 hasclip=yes clipname=Lead%202 track=4 trackname=Lead%202 tracktype=Plugin preset=Confused%20Chord mode=Clip%20Matrix popup=No%20Popup playing=no record=0 tempo=130.5 started=2,3,Bass;4,8,Lead%202")
check("state is answered once, after its line", count("answer s1 state") == 1 and lines[state_line("s1").at + 1] == "[mpc-mate] answer s1 state")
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
check("a save brings the state, read before it", #saved == 1 and count("answer s9 saved") == 1 and lines[state_line("s9").at + 1] == "[mpc-mate] answer s9 saved")
start(); selected_track(LEAD); state.playing = true; command("s10", { cmd = "save", state = true })
check("a refused save brings the state too", #saved == 0 and count("answer s10 refused playing") == 1 and field("s10", "playing") == "yes")
start(); selected_track(LEAD); send("s11", "save")
check("no state line unless asked for", state_line("s11") == nil)
start(); selected_track(LEAD); send("s12", "state", 4)
check("state of another protocol is refused", state_line("s12") == nil and count("answer s12 refused outdated") == 1)

start()
mpcmate.OnUnload()
check("unloading stops the timer and says so", stopped == true and count("script unloaded") == 1)
check("all seven callbacks exist", mpcmate.HandleMIDINoteOn and mpcmate.HandleMIDINoteOff and mpcmate.HandleMIDICC and mpcmate.HandleMIDISysex and mpcmate.HandleTimer and mpcmate.OnLoad and mpcmate.OnUnload)
start()
check("loading again starts clean and ready", count("script 3 ready dev") == 1 and stopped == false)

real_print("all ok")
