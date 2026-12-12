-- Runs probe.lua against a made-up MPC: lua5.4 test.lua (in this folder)
local real_print, real_loadfile = print, loadfile
local lines, saved, files, state, clock, timer, clips, notes
local PATH = "/tmp/mpc-bridge/command.lua"

local function property(key)
  return setmetatable({}, { __index = function(_, k) if k == "value" then return state[key] end end })
end

local function start(before)
  lines, saved, files, clock, timer = {}, {}, {}, 0, nil
  clips, notes = {}, {}
  state = { popup = "No Popup", playing = false, record = 0, column = 0, row = 1 }
  print = function(text) lines[#lines + 1] = text end
  loadfile = function(path, mode, env)
    assert(mode == "t" and next(env) == nil, "text mode and nothing to call")
    if files[path] then return load(files[path], path, mode, env) end
    return nil, "cannot open " .. path .. ": No such file or directory"
  end
  mpc = {
    engineMode = { CurrentPopup = property("popup") },
    sequencer = { Playing = property("playing"), RecordState = property("record") },
    clipMatrix = {
      GetSelectedClipColumn = function() return state.column end, GetSelectedClipRow = function() return state.row end,
      HasClip = function(column, row) return clips[column .. "," .. row] == true end,
      CreateClip = function(column, row) clips[column .. "," .. row] = true end,
      selectedClip = { events = {
        GetSize = function() return #notes end,
        CreateNoteEvent = function(...) notes[#notes + 1] = { ... }; return "event" end } },
    },
    project = { Save = function(path) saved[#saved + 1] = path; return true end },
  }
  probe = { timer = {
    Start = function(ms) timer = ms end, Stop = function() timer = nil end, Now = function() return clock end } }
  if before then before() end
  real_loadfile("probe.lua")()
  probe.OnLoad()
end
local function ticks(n) for _ = 1, n do if timer then clock = clock + timer; probe.HandleTimer() end end end
local function send(text) files[PATH] = text; ticks(3) end
local function count(text)
  local n = 0
  for _, line in ipairs(lines) do if line:find(text, 1, true) then n = n + 1 end end
  return n
end
local function check(name, ok) assert(ok, name .. "\n" .. table.concat(lines, "\n")); real_print("ok  " .. name) end

start(); local quiet = #lines; ticks(1000)
check("without a command nothing is printed", #lines == quiet)
send('return { id = "1", cmd = "ping" }')
check("ping is answered once, though the file stays", count("answer 1 ping: pong") == 1)
send('return { id = "2", cmd = "ping" }')
check("a second command over the first is answered", count("answer 2 ping: pong") == 1)

start(function() files[PATH] = 'return { id = "9", cmd = "save", name = "x" }' end); ticks(5)
check("a command from before the start does not run", #saved == 0)

start(); send('return { id = "1", cmd = "save", name = "copy" }')
check("save goes to /tmp/mpc-bridge", #saved == 1 and saved[1] == "/tmp/mpc-bridge/copy.xpj")
for i, name in ipairs({ "../x", "a/b", "", "a.b", "x\\n" }) do
  send('return { id = "n' .. i .. '", cmd = "save", name = "' .. name .. '" }')
end
send('return { id = "n9", cmd = "save" }')
check("no other place can be named", #saved == 1 and count("refused: name") == 6)
for key, value in pairs({ popup = "Save", playing = true, record = 2 }) do
  local old = state[key]; state[key] = value
  send('return { id = "' .. key .. '", cmd = "save", name = "copy" }'); state[key] = old
end
check("no save with a dialog, while playing or recording", #saved == 1 and count("refused, ") == 3)
mpc.sequencer = nil; send('return { id = "gone", cmd = "save", name = "copy" }')
check("no save when the state cannot be read", #saved == 1)

start(); local before = #lines
files[PATH] = "return {"; ticks(50)
check("a broken file is reported once", #lines == before + 1)
send('os.exit(1)'); send('return { id = 5 }'); send('return { id = "7", cmd = "nope" }')
check("code in the file can call nothing, an unknown command is named", count("answer 7 nope: unknown command") == 1)

start(); send('return { id = "1", cmd = "rate", ms = 100, reads = 1 }'); check("rate changes the timer", timer == 100)
send('return { id = "2", cmd = "rate", ms = 1 }'); check("too fast is refused", timer == 100)
send('return { id = "3", cmd = "report" }'); check("report", count("answer 3 report: ") == 1 and count("error") == 0)
send('return { id = "4", cmd = "bench", n = 100 }'); check("bench", count("100 looks: ") == 1)
send('return { id = "5", cmd = "stop" }'); check("stop", timer == nil)

start(); send('return { id = "1", cmd = "notes", root = 60 }')
check("no notes without a clip", #notes == 0 and count("refused, no clip at 0,1") == 1)
state.row = 0; send('return { id = "2", cmd = "clip" }'); state.row = 1
check("row 0 is the arrangement and stays as it is", next(clips) == nil and count("no slot") == 1)
state.playing = true; send('return { id = "3", cmd = "clip" }'); state.playing = false
check("no clip while playing", next(clips) == nil)
send('return { id = "4", cmd = "clip" }'); send('return { id = "5", cmd = "clip" }')
check("a clip is made once", clips["0,1"] and count("there is a clip") == 1)
send('return { id = "6", cmd = "notes", root = 60 }')
check("four notes, velocity 0 to 1, within one bar", #notes == 4 and notes[1][1] == 60 and notes[4][1] == 72
  and notes[4][3] == 1.0 and notes[4][2] + notes[4][4] == 3840)
send('return { id = "7", cmd = "notes", root = 60 }')
check("a clip with notes is not touched", #notes == 4 and count("the clip has 4 events") == 1)

start(function() loadfile = nil end)
check("without loadfile: says so, no timer", timer == nil and count("does not work") == 1)
