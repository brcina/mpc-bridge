-- API dump: walks `mpc` and the global names and writes their structure to the journal. It only reads: keys, types and
-- metatables, no function is called and no property value is read, so it needs no open project. One line per table,
-- long lines in pieces; the output is paced so the journal does not drop lines.
--   T <path>: key=type,...      keys of a table (numbers: only the first one is walked, the count is given)
--   MT <path>: key=type,...     keys of its metatable, and of the table behind __index if there is one
--   U <path>                    a userdata value; its metatable is listed once, as MT of the first path that has it
--   same <path> = <first path>  a table that was already listed (cycles, shared tables)

local TAG = "[dump] "
local PIECE = 600
local START_AT = 15 -- seconds after the start of the app
local PER_TICK = 8 -- pieces of output per second
local MAX_DEPTH = 6

local pieces = {}
local seen = {}
local seenMeta = {}

local function add(text)
  text = tostring(text)
  for i = 1, #text, PIECE do
    pieces[#pieces + 1] = text:sub(i, i + PIECE - 1)
  end
end

local function sortedKeys(t)
  local keys = {}
  local ok = pcall(function()
    for key in pairs(t) do
      keys[#keys + 1] = key
    end
  end)
  if not ok then
    return {}
  end
  table.sort(keys, function(a, b)
    return tostring(a) < tostring(b)
  end)
  return keys
end

local function listing(t)
  local parts = {}
  local numbers = 0
  for _, key in ipairs(sortedKeys(t)) do
    if math.type(key) == "integer" then
      numbers = numbers + 1
    end
    if numbers <= 1 or math.type(key) ~= "integer" then
      local ok, value = pcall(function() return t[key] end)
      parts[#parts + 1] = tostring(key) .. "=" .. (ok and type(value) or "?")
    end
  end
  if numbers > 1 then
    parts[#parts + 1] = "(" .. numbers .. " numeric keys, only the first listed)"
  end
  return table.concat(parts, ",")
end

local function metaOf(path, value)
  local ok, mt = pcall(getmetatable, value)
  if not ok or type(mt) ~= "table" or mt == value or seenMeta[mt] then
    return
  end
  seenMeta[mt] = path
  add("MT " .. path .. ": " .. listing(mt))
  local okIndex, index = pcall(function() return mt.__index end)
  if okIndex and type(index) == "table" and index ~= value then
    add("MT " .. path .. ".__index: " .. listing(index))
  end
end

local function walk(path, t, depth)
  if seen[t] then
    add("same " .. path .. " = " .. seen[t])
    return
  end
  seen[t] = path
  add("T " .. path .. ": " .. listing(t))
  metaOf(path, t)
  if depth >= MAX_DEPTH then
    return
  end
  local numbers = 0
  for _, key in ipairs(sortedKeys(t)) do
    local isNumber = math.type(key) == "integer"
    if isNumber then
      numbers = numbers + 1
    end
    if not isNumber or numbers <= 1 then
      local ok, value = pcall(function() return t[key] end)
      if ok then
        local sub = path .. "." .. tostring(key)
        if type(value) == "table" then
          walk(sub, value, depth + 1)
        elseif type(value) == "userdata" then
          add("U " .. sub)
          metaOf(sub, value)
        end
      end
    end
  end
end

local function collect()
  add("_VERSION " .. tostring(_VERSION))
  add("T _G: " .. listing(_G))
  local ok, loaded = pcall(function() return package.loaded end)
  if ok and type(loaded) == "table" then
    add("T package.loaded: " .. listing(loaded))
  end
  seen[_G] = "_G"
  walk("mpc", mpc, 1)
  walk("probe", probe, 1)
  add("end of dump, " .. #pieces + 1 .. " pieces")
end

local ticks = 0
local started = false
local index = 1
local finished = false

function probe.OnLoad()
  local ok, err = pcall(function() return probe.timer.Start(1000) end)
  print(TAG .. "OnLoad; timer " .. (ok and "started" or ("error: " .. tostring(err))) .. "; dump starts at " .. START_AT .. " s")
end

function probe.HandleTimer()
  if finished then
    return
  end
  ticks = ticks + 1
  if ticks < START_AT then
    return
  end
  if not started then
    started = true
    local ok, err = pcall(collect)
    if not ok then
      add("dump failed: " .. tostring(err))
    end
  end
  for _ = 1, PER_TICK do
    local piece = pieces[index]
    if not piece then
      finished = true
      pcall(function() probe.timer.Stop() end)
      print(TAG .. "done, timer stopped")
      return
    end
    print(TAG .. piece)
    index = index + 1
  end
end

print(TAG .. "main chunk ran")
