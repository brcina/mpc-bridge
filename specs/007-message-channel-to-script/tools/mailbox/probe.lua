-- Trial of 007: looks for a command file that the laptop writes over SSH, runs the command once and answers with print.
-- The file returns a table: return { id = "1", cmd = "ping" }
--
--   ping                        answers
--   rate    ms=, reads=         looks every ms milliseconds, reads times per look (load test)
--   bench   n=                  time of n looks at once, with and without a file; only while nothing plays
--   report                      numbers since the last report
--   save    name=               saves a copy to /tmp/mpc-bridge/<name>.xpj, never anywhere else
--   clip                        makes a clip in the selected slot, only if it is empty (for 008)
--   notes   root=               writes four notes into the selected clip, only if it is empty (for 008)
--   stop                        stops looking until the app starts again

local FOLDER = "/tmp/mpc-bridge/"
local COMMAND = FOLDER .. "command.lua"
local MISSING = FOLDER .. "missing.lua"
local NO_POPUP = "No Popup"
local TAG = "[probe7] "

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

-- Column and row of the selected slot, or nil and the reason why nothing may be written there.
-- Row 0 is the arrangement of the track, not a clip.
local function slot()
  local reason = busy()
  if reason then return nil, reason end
  local matrix = mpc.clipMatrix
  local column, row = math.tointeger(matrix.GetSelectedClipColumn()), math.tointeger(matrix.GetSelectedClipRow())
  if not column or not row or column < 0 or row < 1 then
    return nil, "no slot: column " .. tostring(column) .. ", row " .. tostring(row)
  end
  return column, row
end

function commands.clip()
  local column, row = slot()
  if not column then return "refused, " .. row end
  if mpc.clipMatrix.HasClip(column, row) ~= false then return "refused, there is a clip at " .. column .. "," .. row end
  say("calling CreateClip(" .. column .. ", " .. row .. ")")
  mpc.clipMatrix.CreateClip(column, row)
  return "clip at " .. column .. "," .. row .. ": " .. tostring(mpc.clipMatrix.HasClip(column, row))
end

-- A chord spread over one bar. Velocities and lengths differ, to see in the saved file which value means what.
local NOTES = {
  { step = 0, at = 0, velocity = 0.25, length = 240 },
  { step = 4, at = 960, velocity = 0.5, length = 480 },
  { step = 7, at = 1920, velocity = 0.75, length = 720 },
  { step = 12, at = 2880, velocity = 1.0, length = 960 },
}

function commands.notes(c)
  local root = math.tointeger(c.root)
  if not root or root < 0 or root > 115 then return "refused: root 0 to 115" end
  local column, row = slot()
  if not column then return "refused, " .. row end
  if mpc.clipMatrix.HasClip(column, row) ~= true then return "refused, no clip at " .. column .. "," .. row end
  local events = mpc.clipMatrix.selectedClip.events
  local size = events.GetSize()
  if size ~= 0 then return "refused, the clip has " .. tostring(size) .. " events" end
  local results = {}
  for i, n in ipairs(NOTES) do
    say("calling CreateNoteEvent " .. i)
    local event = events.CreateNoteEvent(root + n.step, n.at, n.velocity, n.length, 100)
    results[i] = type(event) == "string" and "string of " .. #event or tostring(event)
    if type(event) ~= "string" then break end
  end
  return "clip " .. column .. "," .. row .. ": " .. table.concat(results, ", ") .. "; events now " .. tostring(events.GetSize())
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
