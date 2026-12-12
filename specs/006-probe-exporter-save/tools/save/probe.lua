-- Run 5 of the probe: mpc.project.Save with a path. The user starts each call by setting a tempo that is unusual for the
-- project, so nothing happens on its own: not at the start of the app, not again after a crash, not in another project.
-- Every step is made at most once per start, and it is logged before it runs, so the last line before an abort names it.
--
--   tempo   call                                   question
--   77      Save(<new file>), stopped              does it write the unsaved state to a second file?
--   66      Save(<new file without .xpj>)          only if 77 did not return true: does it want another form of path?
--   99      Save(<the same file again>), stopped   does it write over it, or ask?
--   111     Save(<the same file again>), playing   does it work, and does the music go on?

local FOLDER = "/nvme/MPC Documents/Projects/"
local STEPS = {
  { tempo = 77, file = "probe-save.xpj", playing = false },
  { tempo = 66, file = "probe-save-b", playing = false, only_after_failure = true },
  { tempo = 99, file = "probe-save.xpj", playing = false },
  { tempo = 111, file = "probe-save.xpj", playing = true },
}

local NO_POPUP = "No Popup" -- CurrentPopup.value with no dialog
local STEADY = 10 -- seconds the tempo must stay and no dialog may be open: turning the dial passes other steps' tempos

local TAG = "[probe5] "
local function say(text)
  print(TAG .. tostring(text))
end

local function show(value)
  return type(value) .. "(" .. tostring(value) .. ")"
end

-- Reads a property. Only properties are read while waiting: calls can end the app while a dialog is open.
local function read(get)
  local ok, value = pcall(get)
  if ok then
    return value
  end
  return nil
end

local function popup()
  return read(function() return mpc.engineMode.CurrentPopup.value end)
end

local function tempo()
  return tonumber(read(function() return mpc.project.BPM.value end))
end

-- The project has a master tempo and one per sequence; which one the property above gives is not known. This is a call, so
-- it is only made while no dialog has been open for a moment.
local function sequence_tempo()
  return tonumber(read(function() return mpc.currentSequence.GetBPM() end))
end

local function playing()
  return read(function() return mpc.sequencer.Playing.value end)
end

local function now()
  return tonumber(read(function() return probe.timer.Now() end))
end

local ticks = 0
local steady = 0
local quiet = 0 -- seconds without a dialog
local last = {}
local saved = false -- whether a call has returned true
local message = nil -- shown on the MPC as soon as no dialog is open

-- Logs a value whenever it changes.
local function watch(name, value)
  local text = show(value)
  if last[name] ~= text then
    say(ticks .. " s: " .. name .. " " .. text)
    last[name] = text
    return true
  end
  return false
end

local function save(step)
  step.done = true -- set first: a step is made once, whatever it does
  local path = FOLDER .. step.file
  say(ticks .. " s: calling mpc.project.Save(" .. path .. "), tempo " .. step.tempo .. ", playing " .. show(playing()))
  local before = now()
  local results = table.pack(pcall(function() return mpc.project.Save(path) end))
  local after = now()
  local took = before and after and (" after " .. (after - before) .. " ms") or ""
  if results[1] then
    saved = saved or results[2] == true
    say("returned " .. show(results[2]) .. took)
    message = { "Probe " .. step.tempo .. ": " .. tostring(results[2]), "Go on with the next step" }
  else
    say("error text: " .. tostring(results[2]) .. took)
    message = { "Probe " .. step.tempo .. ": error", "Tell the assistant" }
  end
end

local function is_set(bpm, step)
  return bpm ~= nil and math.abs(bpm - step.tempo) < 0.05
end

local function due(step, bpm, sequence_bpm, is_playing)
  return not step.done
    and (is_set(bpm, step) or is_set(sequence_bpm, step))
    and (is_playing == true) == step.playing
    and not (step.only_after_failure and saved)
end

function probe.OnLoad()
  local ok, err = pcall(function() return probe.timer.Start(1000) end)
  say("OnLoad; timer " .. (ok and "started" or ("error: " .. tostring(err))) .. "; waiting for tempo 77")
end

function probe.HandleTimer()
  ticks = ticks + 1
  local dialog, bpm, is_playing = popup(), tempo(), playing()
  quiet = dialog == NO_POPUP and quiet + 1 or 0
  local sequence_bpm = quiet >= 3 and sequence_tempo() or nil
  -- All are looked at every second, so each change is logged
  local changed = watch("popup", dialog)
  changed = watch("tempo", bpm) or changed
  changed = watch("playing", is_playing) or changed
  if quiet >= 3 then
    changed = watch("sequence tempo", sequence_bpm) or changed
  end
  steady = (changed or dialog ~= NO_POPUP) and 0 or steady + 1
  if message and steady >= 2 then
    local primary, secondary = message[1], message[2]
    message = nil
    pcall(function() mpc.ui.ShowTUIFeedback(primary, secondary) end)
    return
  end
  if steady < STEADY then
    return
  end
  for _, step in ipairs(STEPS) do
    if due(step, bpm, sequence_bpm, is_playing) then
      steady = 0
      save(step)
      return
    end
  end
end

say("main chunk ran, run 5: project.Save with a path")
