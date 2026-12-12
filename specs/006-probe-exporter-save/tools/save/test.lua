-- Runs probe.lua against a made-up MPC: lua5.4 test.lua (in this folder)
local calls, shown, lines, state
local function property(key)
  return setmetatable({}, { __index = function(_, k) if k == "value" then return state[key] end end })
end

local function start(result)
  calls, shown, lines = {}, {}, {}
  state = { popup = "New Project", bpm = 120.0, playing = false }
  print_ = print_ or print
  print = function(text) lines[#lines + 1] = text end
  mpc = {
    engineMode = { CurrentPopup = property("popup") },
    project = {
      BPM = property("bpm"),
      Save = function(path)
        assert(state.popup == "No Popup", "called while a dialog is open")
        calls[#calls + 1] = state.bpm .. " " .. path
        return result(path)
      end,
    },
    sequencer = { Playing = property("playing") },
    currentSequence = {
      GetBPM = function()
        assert(state.popup == "No Popup", "tempo asked while a dialog is open")
        return state.sequence_bpm or state.bpm
      end,
    },
    ui = { ShowTUIFeedback = function(a) shown[#shown + 1] = a end },
  }
  probe = { timer = { Start = function() end, Now = function() return 5 end } }
  dofile("probe.lua")
  probe.OnLoad()
end
local function wait(seconds) for _ = 1, seconds do probe.HandleTimer() end end
local function set(key, value, seconds) state[key] = value; wait(seconds) end
local P = "/nvme/MPC Documents/Projects/"
local function expect(name, want)
  local got = table.concat(calls, "\n")
  assert(got == table.concat(want, "\n"), name .. ", got:\n" .. got)
  print_("ok  " .. name)
end
local yes = function() return true end

start(yes); wait(700); set("popup", "No Popup", 700)
expect("nothing without one of the tempos", {})

start(yes); set("bpm", 77.0, 60)
expect("nothing while a dialog is open", {})

start(yes); set("popup", "No Popup", 5); set("bpm", 111.0, 3); set("bpm", 99.0, 3); set("bpm", 77.0, 9)
expect("passing other tempos does nothing, nor does 77 for 9 s", {})
wait(60)
expect("77 for 10 s saves once", { "77.0 " .. P .. "probe-save.xpj" })
assert(shown[1] == "Probe 77: true", "message on the screen")

set("bpm", 66.0, 60)
expect("66 does nothing after a success", { "77.0 " .. P .. "probe-save.xpj" })
set("bpm", 88.0, 60); set("bpm", 99.0, 60); set("bpm", 111.0, 60)
expect("88 does nothing, 99 saves again, 111 waits for playback",
  { "77.0 " .. P .. "probe-save.xpj", "99.0 " .. P .. "probe-save.xpj" })
set("playing", true, 60)
expect("111 while playing saves", { "77.0 " .. P .. "probe-save.xpj", "99.0 " .. P .. "probe-save.xpj", "111.0 " .. P .. "probe-save.xpj" })

start(function() return false end); set("popup", "No Popup", 5); set("bpm", 77.0, 30); set("bpm", 66.0, 30)
expect("66 tries the other form after a failure", { "77.0 " .. P .. "probe-save.xpj", "66.0 " .. P .. "probe-save-b" })

start(function() error("wrong argument") end); set("popup", "No Popup", 5); set("bpm", 77.0, 60)
expect("an error does not repeat the call", { "77.0 " .. P .. "probe-save.xpj" })
assert(table.concat(lines, "\n"):find("error text: .*wrong argument"), "error is logged")

start(yes); state.bpm = 118.0; state.sequence_bpm = 130.0; set("popup", "No Popup", 60); set("sequence_bpm", 77.0, 60)
expect("the tempo of the sequence counts too", { "118.0 " .. P .. "probe-save.xpj" })

start(yes); mpc.project.BPM = nil; mpc.currentSequence = nil; set("popup", "No Popup", 100)
expect("no tempo to read: no call, no crash", {})
