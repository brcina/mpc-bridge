-- mpc-bridge: looks for a command the laptop wrote over SSH, runs it once and answers in the journal.
--   return { id = "1", cmd = "ping" | "save", protocol = 1 }

local VERSION = 1 -- of the protocol between this script and the tool
local FOLDER = "/tmp/mpc-bridge/"
local COMMAND = FOLDER .. "command.lua"
local COPY = "/nvme/mpc-bridge/copy.xpj" -- the only file the script ever writes, by way of Save; on the SSD, not in memory
local TAG = "[mpc-bridge] "

local last_id = nil

local function say(text)
  print(TAG .. text)
end

local function read(get)
  local ok, value = pcall(get)
  if ok then return value end
  return nil
end

-- Text only and no names to call: the file can hold data, nothing else.
local function command()
  local chunk = loadfile(COMMAND, "t", {})
  if not chunk then return nil end
  local ok, c = pcall(chunk)
  if ok and type(c) == "table" and type(c.id) == "string" and c.id:match("^[%w-]+$") then return c end
  return nil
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

local function save(c)
  if c.protocol ~= VERSION then return "refused outdated" end
  local reason = busy()
  if reason then return "refused " .. reason end
  local ok, result = pcall(function() return mpc.project.Save(COPY) end)
  if ok and result == true then return "saved" end
  return "refused failed"
end

local function answer(c)
  if c.cmd == "ping" then return "pong " .. VERSION end
  if c.cmd == "save" then return save(c) end
  return "refused outdated" -- a command of a later tool
end

function mpcbridge.HandleTimer()
  local c = command()
  if not c or c.id == last_id then return end
  last_id = c.id -- set first: a command runs once, whatever it does
  say("taken " .. c.id)
  say("answer " .. c.id .. " " .. answer(c))
end

function mpcbridge.OnLoad()
  local old = command() -- a command left from before the start must not run
  last_id = old and old.id
  mpcbridge.timer.Start(1000)
  say("script " .. VERSION .. " ready")
end

function mpcbridge.OnUnload() end
