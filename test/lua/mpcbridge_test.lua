-- Runs script/mpcbridge.lua against a made-up MPC: lua5.4 test/lua/mpcbridge_test.lua (in the repo root)
local real_print, real_loadfile = print, loadfile
local lines, saved, file, state, save_result
local PATH = "/tmp/mpc-bridge/command.lua"

local function property(key)
  return setmetatable({}, { __index = function(_, k) if k == "value" then return state[key] end end })
end

local function start(before)
  lines, saved, file, save_result = {}, {}, nil, true
  state = { popup = "No Popup", playing = false, record = 0 }
  print = function(text) lines[#lines + 1] = text end
  loadfile = function(path, mode, env)
    assert(path == PATH and mode == "t" and next(env) == nil, "text mode and nothing to call")
    if file then return load(file, path, mode, env) end
    return nil, "no such file"
  end
  mpc = {
    engineMode = { CurrentPopup = property("popup") },
    sequencer = { Playing = property("playing"), RecordState = property("record") },
    project = { Save = function(path) saved[#saved + 1] = path; return save_result end },
  }
  mpcbridge = { timer = { Start = function() end } }
  if before then before() end
  real_loadfile("script/mpcbridge.lua")()
  mpcbridge.OnLoad()
end

local function send(id, cmd, protocol)
  file = string.format('return { id = "%s", cmd = "%s", protocol = %d }', id, cmd, protocol or 2)
  mpcbridge.HandleTimer()
  mpcbridge.HandleTimer()
end

local function count(text)
  local n = 0
  for _, line in ipairs(lines) do if line == "[mpc-bridge] " .. text then n = n + 1 end end
  return n
end
local function check(name, ok) assert(ok, name .. "\n" .. table.concat(lines, "\n")); real_print("ok  " .. name) end

start()
check("says that it is ready", count("script 2 ready") == 1)
mpcbridge.HandleTimer()
check("without a command nothing is printed", #lines == 1)
send("a", "ping")
check("ping is taken and answered once, though the file stays", count("taken a") == 1 and count("answer a pong 2") == 1)

send("b", "save")
check("save goes to the one place", count("answer b saved") == 1 and #saved == 1 and saved[1] == "/nvme/mpc-bridge/copy.xpj")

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

start(); send("f", "save", 3); send("g", "later"); send("h", "save", 1)
check("another protocol and unknown commands are refused",
  #saved == 0 and count("answer f refused outdated") == 1 and count("answer g refused outdated") == 1
  and count("answer h refused outdated") == 1) -- protocol 1 saved to /tmp, the first build

start(function() file = 'return { id = "old", cmd = "save", protocol = 2 }' end)
mpcbridge.HandleTimer()
check("a command from before the start does not run", #saved == 0)

start()
for _, text in ipairs({ "return {", "os.exit(1)", "return { id = 5 }", 'return { id = "a b", cmd = "save" }' }) do
  file = text; mpcbridge.HandleTimer()
end
check("a file that is no command does nothing", #saved == 0 and #lines == 1)
