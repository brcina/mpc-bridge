-- mpc-bridge: looks for a command the laptop wrote over SSH, runs it once and answers in the journal.
--   return { id = "1", cmd = "ping" | "save", protocol = 2 }

local VERSION = 2 -- of the protocol between this script and the tool
local FOLDER = "/tmp/mpc-bridge/"
local COMMAND = FOLDER .. "command.lua"
local COPY = "/nvme/mpc-bridge/copy.xpj" -- the only file the script ever writes, by way of Save; on the SSD, not in memory
local TAG = "[mpc-bridge] "

local last_id = nil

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

-- What the script answers to a command.
local function answer_to(request)
  if request.cmd == "ping" then return "pong " .. VERSION end
  if request.cmd == "save" then return save_copy(request) end
  return "refused outdated" -- a command of a later tool
end

function mpcbridge.HandleTimer()
  local request = read_request()
  if not request or request.id == last_id then return end
  last_id = request.id -- set first: a command runs once, whatever it does
  log("taken " .. request.id)
  log("answer " .. request.id .. " " .. answer_to(request))
end

function mpcbridge.OnLoad()
  local left_over = read_request() -- a command left from before the start must not run
  last_id = left_over and left_over.id
  mpcbridge.timer.Start(1000)
  log("script " .. VERSION .. " ready")
end

function mpcbridge.OnUnload() end
