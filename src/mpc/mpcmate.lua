-- mpc-mate: looks for a command the laptop wrote over SSH, runs it once and answers in the journal.
--   return { id = "1", cmd = "ping" | "save" | "write" | "takeback" | "reload" | "state", protocol = 3, ... }
-- `write` makes a clip with notes in an empty slot. `reload` switches "Unverified Controller Scripts" off and on, so
-- that the app loads the files of the script again (and those of every other unsigned script).
-- `state` says what is selected and what the MPC does; any command with `state = true` gets that line as well.

local VERSION = 3 -- of the protocol between this script and the tool
local BUILD_ID = "dev" -- `script build` puts a short hash of this source here; `ready` names it (037/D7)
-- The one setting this script ever writes, and only to reload itself (037/D3).
local RELOAD_KEY = "Enhancements.UnverifiedControllerScripts"
local FOLDER = "/tmp/mpc-mate/"
local COMMAND = FOLDER .. "command.lua"
local COPY = "/nvme/mpc-mate/copy.xpj" -- the only file the script ever writes, by way of Save; on the SSD, not in memory
local TAG = "[mpc-mate] "

local MAX_NOTES = 256 -- a guess until the time of a write is measured on the device (008, open points)
local TRACK_NAME_BASE = 0 -- what GetTrackName takes for the first column: not yet measured (008, open points)

local last_id = nil
local reload_pending = false -- set by the command `reload`, done by HandleTimer after the answer is in the journal
local record = nil -- the last write, for taking it back: { column, row, before, after, events }

-- One line in the journal of the MPC (`journalctl -u acvs`). The journal stamps every line with its time itself, and a
-- script has no `os`, so there is no clock to read here.
local function log(text)
  print(TAG .. text)
end

local function read(get)
  local ok, value = pcall(get)
  if ok then return value end
  return nil
end

-- An id is made of letters, digits and hyphens only, so that it can be used in the journal without surprises.
local function valid_id(id)
  return type(id) == "string" and id:match("^[%w-]+$") ~= nil
end

-- The command the laptop wrote, or nil. Text only and no names to call: the file can hold data, nothing else.
local function read_request()
  local chunk = loadfile(COMMAND, "t", {})
  if not chunk then return nil end
  local ok, request = pcall(chunk)
  if not ok or type(request) ~= "table" then return nil end
  if not valid_id(request.id) then return nil end
  return request
end

-- Why nothing may be saved now, or nil. What cannot be read counts as a dialog, so nothing is saved in doubt.
local function busy()
  local record = read(function() return mpc.sequencer.RecordState.value end)
  local playing = read(function() return mpc.sequencer.Playing.value end)
  if record == nil or playing == nil then return "dialog" end
  if record ~= 0 then return "recording" end
  if playing ~= false then return "playing" end
  if read(function() return mpc.engineMode.CurrentPopup.value end) ~= "No Popup" then return "dialog" end
  return nil
end

-- Saves a copy of the open project, unless the MPC is busy or the tool speaks another protocol.
local function save_copy(request)
  if request.protocol ~= VERSION then return "refused outdated" end
  local reason = busy()
  if reason then return "refused " .. reason end
  local ok, result = pcall(function() return mpc.project.Save(COPY) end)
  if ok and result == true then return "saved" end
  return "refused failed"
end

-- Writing a clip. Every call to the API goes through pcall: a script that fails must not take the app down.

local function whole(v) return math.type(v) == "integer" end

-- Whether the request has the shape the tool promises; nothing about the matrix yet.
local function well_formed(r)
  if not (whole(r.column) and r.column >= 0 and whole(r.row) and r.row >= 1) then return false end
  if type(r.track) ~= "string" or (r.name ~= nil and type(r.name) ~= "string") then return false end
  if r.from ~= nil then
    if type(r.from) ~= "table" or type(r.from.track) ~= "string" or not (whole(r.from.column) and r.from.column >= 0 and whole(r.from.row) and r.from.row >= 1) then
      return false
    end
  elseif not (whole(r.pulses) and r.pulses >= 3840 and r.pulses <= 61440) then
    return false
  end
  if type(r.notes) ~= "table" or #r.notes < 1 or #r.notes > MAX_NOTES then return false end
  for _, n in ipairs(r.notes) do
    if type(n) ~= "table" or not (whole(n[1]) and n[1] >= 0 and n[1] <= 127) then return false end
    if not (whole(n[2]) and n[2] >= 0) then return false end
    if not (type(n[3]) == "number" and n[3] > 0 and n[3] <= 1) then return false end
    if not (whole(n[4]) and n[4] >= 1) then return false end
  end
  return true
end

local function selection()
  local m = mpc.clipMatrix
  return read(function() return m.GetSelectedClipColumn() end), read(function() return m.GetSelectedClipRow() end)
end

-- Selects a slot again, also row 0 (a track without a clip); true if the MPC says it is selected.
local function select_again(column, row)
  if not whole(column) or not whole(row) then return false end
  pcall(function() mpc.clipMatrix.SelectClip(column, row) end)
  local c, r = selection()
  return c == column and r == row
end

local function steps() return read(function() return mpc.commandManager.NumCommands() end) end
local function has_clip(column, row) return read(function() return mpc.clipMatrix.HasClip(column, row) end) end

-- Clip, length and notes. Raises an error at the first call that does not do what it should.
local function make_clip(r, state)
  local m = mpc.clipMatrix
  local c, row = r.column, r.row
  if r.from then
    m.CopyClip(r.from.column, r.from.row, c, row)
  else
    m.SelectClip(c, row)
    m.CreateClip(c, row)
  end
  -- The list of steps counts undone steps too and a new step cuts them off: after the first step of ours the list ends
  -- with it, so the position before the write is one less, also when the user had pressed Undo before.
  local first = steps()
  if state.had_redo then
    -- only then the position before the write differs from the length of the list; trust it if the tail is really gone
    if not first or read(function() return mpc.commandManager.CanRedo() end) ~= false then error("history not cut") end
    state.before = first - 1
  end -- without a pending Redo the position measured before the write is always right
  if not r.from then
    m.SetClipEnd(c, row, r.pulses)
    m.SetClipLoopEnd(c, row, r.pulses)
  end
  m.SelectClip(c, row)
  local sc, sr = selection()
  if m.HasClip(c, row) ~= true or sc ~= c or sr ~= row then error("no clip in the slot") end
  local events = m.selectedClip.events
  for _, n in ipairs(r.notes) do
    local event = events.CreateNoteEvent(n[1], n[2], n[3], n[4], 100)
    if type(event) ~= "string" then error("note not written") end
  end
  return events.GetSize()
end

-- Back to the state before a write that went wrong; true if the slot is empty again.
local function roll_back(r, before)
  local now = steps()
  if before and now and now > before then pcall(function() mpc.commandManager.UndoToIndex(before) end) end
  if has_clip(r.column, r.row) == true then pcall(function() mpc.clipMatrix.DeleteClip(r.column, r.row) end) end
  return has_clip(r.column, r.row) == false
end

local function write_clip(r)
  if r.protocol ~= VERSION then return "refused outdated" end
  local reason = busy()
  if reason then return "refused " .. reason end
  if not well_formed(r) then return "refused invalid" end -- nothing was changed
  local m = mpc.clipMatrix
  local rows = read(function() return m.GetRows() end)
  if not whole(rows) or r.row >= rows then return "refused rows" end
  if read(function() return m.GetTrackName(r.column + TRACK_NAME_BASE) end) ~= r.track then return "refused track-changed" end
  if has_clip(r.column, r.row) ~= false then
    local ours = record and record.column == r.column and record.row == r.row and record.after ~= nil
      and read(function() return mpc.commandManager.CanRedo() end) == false and steps() == record.after
    return "refused occupied" .. (ours and " ours=yes" or "")
  end
  if r.from then
    if has_clip(r.from.column, r.from.row) ~= true then return "refused source-missing" end
    if read(function() return m.GetTrackName(r.from.column + TRACK_NAME_BASE) end) ~= r.from.track then
      return "refused track-changed"
    end
  end

  local old_column, old_row = selection()
  local before = steps()
  if not before then return "refused invalid" end -- the history cannot be read: nothing was changed
  log("writing " .. r.column .. "," .. r.row)
  local state = { before = before, had_redo = read(function() return mpc.commandManager.CanRedo() end) ~= false }
  local ok, events = pcall(make_clip, r, state)
  before = state.before
  if not ok then
    local undone = roll_back(r, before)
    select_again(old_column, old_row)
    return "refused failed " .. (undone and "rolled-back" or "not-rolled-back")
  end
  if not whole(events) then events = -1 end
  local named = "none"
  if r.name then
    named = pcall(function() mpc.clipMatrix.SetClipName(r.column, r.row, r.name) end) and "set" or "failed"
  end
  record = { column = r.column, row = r.row, before = before, after = steps(), events = events }
  local back = select_again(old_column, old_row) and "restored" or "moved"
  return string.format("written slot=%d,%d notes=%d events=%d selection=%s name=%s steps=%d-%s",
    r.column, r.row, #r.notes, events, back, named, before, tostring(record.after))
end

-- Takes the last write back, if the history shows that nothing else happened since.
local function take_back(r)
  if r.protocol ~= VERSION then return "refused outdated" end
  local reason = busy()
  if reason then return "refused " .. reason end
  if not record then return "refused nothing-to-take-back" end
  local can_redo = read(function() return mpc.commandManager.CanRedo() end)
  if can_redo ~= false or steps() ~= record.after then return "refused history-changed" end
  local m = mpc.clipMatrix
  if has_clip(record.column, record.row) ~= true then return "refused history-changed" end
  local old_column, old_row = selection()
  if not pcall(function() m.SelectClip(record.column, record.row) end) then return "refused failed" end
  local size = read(function() return m.selectedClip.events.GetSize() end)
  if size ~= record.events then
    select_again(old_column, old_row)
    return "refused history-changed"
  end
  local slot = record.column .. "," .. record.row
  pcall(function() mpc.commandManager.UndoToIndex(record.before) end)
  select_again(old_column, old_row)
  if has_clip(record.column, record.row) ~= false then return "refused failed" end
  record = nil
  return "taken-back slot=" .. slot
end

-- Switches the setting off and on: the app unloads this script and loads the files again. Called after the answer is
-- logged; nothing of `mpc` is used after the second write. A failure is logged, a script that is still here can say so.
local function reload_now()
  if not pcall(function() mpc.engine.SetUserSetting(RELOAD_KEY, "0") end) then
    log("reload failed first")
    return
  end
  if not pcall(function() mpc.engine.SetUserSetting(RELOAD_KEY, "1") end) then log("reload failed second") end
end

-- What is in front of the user. It only reads, so it runs also while the MPC plays, records or shows a dialog.

-- The tracks of the master section, by the types the scripts of Akai test them for: they have no column in the matrix.
local MASTER_TYPES = { Output = true, Send = true, Submix = true }

-- Text without anything that could end a value or look like another line; `?` (encoded: %3F) means not readable.
local function text(v)
  if type(v) ~= "string" then return "?" end
  return (v:gsub("[^%w%-_.~]", function(c) return string.format("%%%02X", c:byte()) end))
end

local function number(v)
  if type(v) ~= "number" or v ~= v then return "?" end
  return tostring(math.tointeger(v) or v)
end

local function yes_no(v)
  if type(v) ~= "boolean" then return "?" end
  return v and "yes" or "no"
end

-- More slots than this are not asked for: all of it runs in one go in the thread that also draws the screen of the MPC
-- (256 slots took about 10 ms there).
local MAX_SLOTS = 2048

-- The clips that are started, as `column,row,track;column,row,track`; they stay started after the Stop key.
local function started()
  local m = mpc.clipMatrix
  local found = {}
  local columns, rows = mpc.tracks.SizeNormalTracks(), m.GetRows()
  if columns * (rows - 1) > MAX_SLOTS then return nil end
  for column = 0, columns - 1 do
    for row = 1, rows - 1 do
      if m.ClipIsPlaying(column, row) then
        local name = read(function() return m.GetTrackName(column + TRACK_NAME_BASE) end)
        found[#found + 1] = table.concat({ number(column), number(row), text(name) }, ",")
      end
    end
  end
  return table.concat(found, ";")
end

local function current_state()
  local track = read(function() return mpc.tracks.currentTrack end) or {}
  local function of_track(name) return read(function() return track[name].value end) end
  local track_type = of_track("Type")
  local clip, has, name = "?", nil, nil
  if not MASTER_TYPES[track_type] then
    local column, row = selection()
    column, row = math.tointeger(column), math.tointeger(row)
    if column and row and column >= 0 and row >= 0 then
      clip = column .. "," .. row
      if row == 0 then has = false else has = has_clip(column, row) end
      if has then name = read(function() return mpc.clipMatrix.GetClipName(column, row) end) end
      if has == false then name = "" end
    end
  end
  return table.concat({
    "clip=" .. clip,
    "hasclip=" .. yes_no(has),
    "clipname=" .. text(name),
    "track=" .. number(of_track("Index")),
    "trackname=" .. text(of_track("Name")),
    "tracktype=" .. text(track_type),
    "preset=" .. text(of_track("PluginPresetName")),
    "mode=" .. text(read(function() return mpc.engineMode.CurrentMode.value end)),
    "popup=" .. text(read(function() return mpc.engineMode.CurrentPopup.value end)),
    "playing=" .. yes_no(read(function() return mpc.sequencer.Playing.value end)),
    "record=" .. number(read(function() return mpc.sequencer.RecordState.value end)),
    "tempo=" .. number(read(function() return mpc.project.BPM.value end)),
    "started=" .. (read(started) or "?"),
  }, " ")
end

-- What the script answers to a command.
local function answer_to(request)
  if request.cmd == "ping" then return "pong " .. VERSION end
  if request.cmd == "state" then return request.protocol == VERSION and "state" or "refused outdated" end
  if request.cmd == "save" then return save_copy(request) end
  if request.cmd == "write" then return write_clip(request) end
  if request.cmd == "takeback" then return take_back(request) end
  if request.cmd == "reload" then
    if request.protocol ~= VERSION then return "refused outdated" end
    local reason = busy()
    if reason then return "refused " .. reason end
    reload_pending = true
    return "reloading"
  end
  return "refused outdated" -- a command of a later tool
end

function mpcmate.HandleTimer()
  local request = read_request()
  if not request or request.id == last_id then return end
  last_id = request.id -- set first: a command runs once, whatever it does
  log("taken " .. request.id)
  -- before the command runs, as that may change what is selected, and before its answer, which the tool waits for
  if request.protocol == VERSION and (request.cmd == "state" or request.state == true) then
    local line = read(current_state)
    log("state " .. request.id .. " " .. (line or "failed"))
  end
  local ok, answer = pcall(answer_to, request)
  -- an error nobody foresaw: what was changed is not known, so a write says "not rolled back"
  if not ok then answer = request.cmd == "write" and "refused failed not-rolled-back" or "refused failed" end
  log("answer " .. request.id .. " " .. answer)
  if reload_pending then
    reload_pending = false
    reload_now()
  end
end

function mpcmate.OnLoad()
  local left_over = read_request() -- a command left from before the start must not run
  last_id = left_over and left_over.id
  mpcmate.timer.Start(1000)
  log("script " .. VERSION .. " ready " .. BUILD_ID)
end

-- The timer does not stop by itself when the script is unloaded (SDK, script lifecycle): stop it, and forget what
-- belongs to the last run, as OnLoad starts clean again.
function mpcmate.OnUnload()
  mpcmate.timer.Stop()
  last_id = nil
  record = nil
  reload_pending = false
  log("script unloaded")
end

-- The interface wants all seven callbacks defined. The script maps no MIDI, so these are never called.
function mpcmate.HandleMIDINoteOn() end
function mpcmate.HandleMIDINoteOff() end
function mpcmate.HandleMIDICC() end
function mpcmate.HandleMIDISysex() end
