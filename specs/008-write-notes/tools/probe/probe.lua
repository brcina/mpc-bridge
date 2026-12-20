-- Trial of 008 (made from the probe of 007): looks for a command file that the laptop writes over SSH, runs the command once and answers with print.
-- The file returns a table: return { id = "1", cmd = "ping" }
--
--   ping                        answers
--   rate    ms=, reads=         looks every ms milliseconds, reads times per look (load test)
--   bench   n=                  time of n looks at once, with and without a file; only while nothing plays
--   report                      numbers since the last report
--   save    name=               saves a copy to /tmp/mpc-bridge/<name>.xpj, never anywhere else
--   state | select | make | length | notes | copy | delete | undoto  (008, see the README)
--   stop                        stops looking until the app starts again

local FOLDER = "/tmp/mpc-bridge/"
local COMMAND = FOLDER .. "command.lua"
local MISSING = FOLDER .. "missing.lua"
local NO_POPUP = "No Popup"
local TAG = "[probe8] "

local function say(text)
  print(TAG .. tostring(text))
end

local function read(get)
  local ok, value = pcall(get)
  if ok then return value end
  return nil
end

local function now() return tonumber(read(function() return probe.timer.Now() end)) or 0 end
local function popup() return read(function() return mpc.engineMode.CurrentPopup.value end) end
local function playing() return read(function() return mpc.sequencer.Playing.value end) end
local function record_state() return read(function() return mpc.sequencer.RecordState.value end) end

local interval, reads = 1000, 1
local last_id = nil
local last_error = nil
local last_tick = nil
local stats

local function reset()
  stats = { looks = 0, slow = 0, longest = 0, latest = 0, since = now() }
end

-- Text only and no names to call: the file can hold data, nothing else.
local function look(path)
  return loadfile(path, "t", {})
end

-- Why nothing heavy may run now, or nil. Anything that cannot be read counts as a reason.
local function busy()
  if popup() ~= NO_POPUP then return "dialog: " .. tostring(popup()) end
  if playing() ~= false then return "playing: " .. tostring(playing()) end
  if record_state() ~= 0 then return "record state: " .. tostring(record_state()) end
  return nil
end

local function measure(path, n)
  local before = now()
  for _ = 1, n do look(path) end
  return (now() - before) * 1000 / n
end

local commands = {}

function commands.ping()
  return "pong, playing " .. tostring(playing()) .. ", record state " .. tostring(record_state()) .. ", popup " .. tostring(popup())
end

function commands.rate(c)
  local ms, n = math.tointeger(c.ms), math.tointeger(c.reads or 1)
  if not ms or ms < 50 or ms > 60000 or not n or n < 1 or n > 20 then return "refused: ms 50 to 60000, reads 1 to 20" end
  interval, reads, last_tick = ms, n, nil
  probe.timer.Start(interval)
  reset()
  return "every " .. ms .. " ms, " .. n .. " reads"
end

function commands.bench(c)
  local n = math.tointeger(c.n)
  if not n or n < 1 or n > 1000 then return "refused: n 1 to 1000" end
  local reason = busy()
  if reason then return "refused, " .. reason end
  return string.format("%d looks: %.0f us without a file, %.0f us with", n, measure(MISSING, n), measure(COMMAND, n))
end

function commands.report()
  local s = stats
  local text = string.format("%d looks in %d s, %d took 1 ms or more, longest %d ms, latest tick %d ms late, lua %d KB",
    s.looks, (now() - s.since) // 1000, s.slow, s.longest, s.latest, collectgarbage("count") // 1)
  reset()
  return text
end

function commands.save(c)
  if type(c.name) ~= "string" or not c.name:match("^[%w-]+$") then return "refused: name" end
  local reason = busy()
  if reason then return "refused, " .. reason end
  local path = FOLDER .. c.name .. ".xpj"
  say("calling mpc.project.Save(" .. path .. ")") -- the last line before a crash names its cause
  local before = now()
  local ok, result = pcall(function() return mpc.project.Save(path) end)
  return (ok and "returned " or "error ") .. tostring(result) .. " after " .. (now() - before) .. " ms"
end

-- Trial of 008. Every command that writes refuses unless the MPC stands still. Slots are given as column= and row=
-- (row 1 and up; row 0 is the arrangement of the track).
local function still()
  local reason = busy()
  if reason then return nil, reason end
  return true
end

local function slot_of(c)
  local column, row = math.tointeger(c.column), math.tointeger(c.row)
  if not column or not row or column < 0 or row < 1 then return nil, "column and row needed, row from 1" end
  return column, row
end

local function selection()
  local m = mpc.clipMatrix
  return tostring(m.GetSelectedClipColumn()) .. "," .. tostring(m.GetSelectedClipRow())
end

local function commands_count()
  return tostring(read(function() return mpc.commandManager.NumCommands() end))
end

function commands.state()
  local m = mpc.clipMatrix
  return "selected " .. selection() .. ", columns " .. tostring(m.GetColumns()) .. ", rows " .. tostring(m.GetRows())
    .. ", undo steps " .. commands_count() .. ", can undo " .. tostring(read(function() return mpc.commandManager.CanUndo() end))
    .. ", can redo " .. tostring(read(function() return mpc.commandManager.CanRedo() end))
end

function commands.select(c)
  local ok, why = still()
  if not ok then return "refused, " .. why end
  local column, row = math.tointeger(c.column), math.tointeger(c.row)
  if not column or not row or column < 0 or row < 0 then return "refused, column and row needed, row from 0" end -- row 0: the track without a clip
  local before = selection()
  mpc.clipMatrix.SelectClip(column, row)
  return "selection " .. before .. " -> " .. selection()
end

function commands.make(c)
  local ok, why = still()
  if not ok then return "refused, " .. why end
  local column, row = slot_of(c)
  if not column then return "refused, " .. row end
  local m = mpc.clipMatrix
  if m.HasClip(column, row) ~= false then return "refused, there is a clip at " .. column .. "," .. row end
  local before, steps = selection(), commands_count()
  m.SelectClip(column, row)
  local selected = selection()
  say("calling CreateClip(" .. column .. ", " .. row .. ")")
  m.CreateClip(column, row)
  return "selection " .. before .. " -> " .. selected .. " -> " .. selection() .. ", has clip " .. tostring(m.HasClip(column, row))
    .. ", undo steps " .. steps .. " -> " .. commands_count()
end

-- pulses= : the length of the clip from its start; 960 per quarter note, 3840 per bar of 4/4
function commands.length(c)
  local ok, why = still()
  if not ok then return "refused, " .. why end
  local column, row = slot_of(c)
  if not column then return "refused, " .. row end
  local pulses = math.tointeger(c.pulses)
  if not pulses or pulses < 960 or pulses > 3840 * 16 then return "refused: pulses 960 to " .. 3840 * 16 end
  local m = mpc.clipMatrix
  if m.HasClip(column, row) ~= true then return "refused, no clip at " .. column .. "," .. row end
  local steps = commands_count()
  say("calling SetClipEnd(" .. column .. ", " .. row .. ", " .. pulses .. ")")
  local e1, r1 = pcall(function() return m.SetClipEnd(column, row, pulses) end)
  local e2, r2 = pcall(function() return m.SetClipLoopEnd(column, row, pulses) end)
  return "SetClipEnd " .. tostring(e1) .. " " .. tostring(r1) .. ", SetClipLoopEnd " .. tostring(e2) .. " " .. tostring(r2)
    .. ", undo steps " .. steps .. " -> " .. commands_count()
end

-- A chord spread over bars; velocities and lengths differ, to see in the saved file which value means what.
-- Into the clip at column,row, only if it is empty; the selection is put back afterwards when keep=1.
local NOTES = {
  { step = 0, at = 0, velocity = 0.25, length = 240 },
  { step = 4, at = 960, velocity = 0.5, length = 480 },
  { step = 7, at = 1920, velocity = 0.75, length = 720 },
  { step = 12, at = 2880, velocity = 1.0, length = 960 },
}

function commands.notes(c)
  local ok, why = still()
  if not ok then return "refused, " .. why end
  local column, row = slot_of(c)
  if not column then return "refused, " .. row end
  local root = math.tointeger(c.root)
  if not root or root < 0 or root > 115 then return "refused: root 0 to 115" end
  local m = mpc.clipMatrix
  if m.HasClip(column, row) ~= true then return "refused, no clip at " .. column .. "," .. row end
  local before, steps = selection(), commands_count()
  m.SelectClip(column, row)
  local events = m.selectedClip.events
  if events.GetSize() ~= 0 and c.force ~= "1" then return "refused, the clip has " .. tostring(events.GetSize()) .. " events" end
  local results = {}
  for i, n in ipairs(NOTES) do
    say("calling CreateNoteEvent " .. i)
    local event = events.CreateNoteEvent(root + n.step, n.at, n.velocity, n.length, 100)
    results[i] = type(event) == "string" and "string of " .. #event or tostring(event)
    if type(event) ~= "string" then break end
  end
  local text = "clip " .. column .. "," .. row .. ": " .. table.concat(results, ", ") .. "; events now " .. tostring(events.GetSize())
    .. ", undo steps " .. steps .. " -> " .. commands_count()
  if c.keep == "1" then
    local bc, br = before:match("^(%-?%d+),(%-?%d+)$")
    if bc and math.tointeger(br) and math.tointeger(br) >= 1 then
      m.SelectClip(math.tointeger(bc), math.tointeger(br))
      text = text .. "; selection put back to " .. selection()
    else
      text = text .. "; could not put the selection back (" .. before .. ")"
    end
  end
  return text
end

-- fc,fr -> tc,tr : the target slot has to be empty
function commands.copy(c)
  local ok, why = still()
  if not ok then return "refused, " .. why end
  local fc, fr, tc, tr = math.tointeger(c.fc), math.tointeger(c.fr), math.tointeger(c.tc), math.tointeger(c.tr)
  if not (fc and fr and tc and tr) or fr < 1 or tr < 1 then return "refused: fc, fr, tc, tr, rows from 1" end
  local m = mpc.clipMatrix
  if m.HasClip(fc, fr) ~= true then return "refused, no clip at " .. fc .. "," .. fr end
  if m.HasClip(tc, tr) ~= false then return "refused, target " .. tc .. "," .. tr .. " is not empty" end
  local steps = commands_count()
  say("calling CopyClip(" .. fc .. ", " .. fr .. ", " .. tc .. ", " .. tr .. ")")
  m.CopyClip(fc, fr, tc, tr)
  return "has clip at target " .. tostring(m.HasClip(tc, tr)) .. ", name " .. tostring(m.GetClipName(tc, tr))
    .. ", undo steps " .. steps .. " -> " .. commands_count()
end

function commands.delete(c)
  local ok, why = still()
  if not ok then return "refused, " .. why end
  local column, row = slot_of(c)
  if not column then return "refused, " .. row end
  local m = mpc.clipMatrix
  if m.HasClip(column, row) ~= true then return "refused, no clip at " .. column .. "," .. row end
  local steps = commands_count()
  say("calling DeleteClip(" .. column .. ", " .. row .. ")")
  m.DeleteClip(column, row)
  return "has clip " .. tostring(m.HasClip(column, row)) .. ", undo steps " .. steps .. " -> " .. commands_count()
end

-- index= : goes back in the history, for the question whether many notes can be taken back in one step
function commands.undoto(c)
  local ok, why = still()
  if not ok then return "refused, " .. why end
  local index = math.tointeger(c.index)
  if not index or index < 0 then return "refused: index" end
  local steps = commands_count()
  say("calling UndoToIndex(" .. index .. ")")
  local e, r = pcall(function() return mpc.commandManager.UndoToIndex(index) end)
  return tostring(e) .. " " .. tostring(r) .. ", undo steps " .. steps .. " -> " .. commands_count()
end

function commands.stop()
  probe.timer.Stop()
  return "stopped"
end

local function run(chunk)
  local ok, c = pcall(chunk)
  if not ok or type(c) ~= "table" or type(c.id) ~= "string" then
    return false, "no command in the file"
  end
  if c.id == last_id then return true end
  last_id = c.id -- set first: a command runs once, whatever it does
  local command = commands[c.cmd]
  local done, answer = true, "unknown command"
  if command then done, answer = pcall(command, c) end
  say("answer " .. c.id .. " " .. tostring(c.cmd) .. ": " .. (done and "" or "error ") .. tostring(answer))
  return true
end

function probe.HandleTimer()
  local start = now()
  if last_tick then stats.latest = math.max(stats.latest, start - last_tick - interval) end
  last_tick = start
  local chunk, err
  for _ = 1, reads do chunk, err = look(COMMAND) end
  local took = now() - start
  stats.looks = stats.looks + reads
  stats.longest = math.max(stats.longest, took)
  if took >= 1 then stats.slow = stats.slow + 1 end
  local ok, why = true, nil
  if chunk then
    ok, why = run(chunk)
  elseif not tostring(err):find("No such file", 1, true) then
    ok, why = false, tostring(err)
  end
  if not ok and why ~= last_error then say("cannot read: " .. why) end -- once, not every second
  last_error = why
end

function probe.OnLoad()
  if type(loadfile) ~= "function" then
    say("loadfile is " .. type(loadfile) .. ": this way does not work")
    return
  end
  -- A command left from before the start must not run again
  local old = look(COMMAND)
  local ok, c = pcall(old or function() end)
  if ok and type(c) == "table" then last_id = c.id end
  reset()
  probe.timer.Start(interval)
  say("looking for " .. COMMAND .. " every " .. interval .. " ms; loadfile is there, dofile is " .. type(dofile))
end

say("main chunk ran")
