-- Minimal device script for the spec 005 check: no controller, so the main chunk runs at every start of the MPC app.
local VERSION = "1"

-- The loader creates a global table named like the script file (here `hello`) and calls hello.OnLoad() even without
-- input/output; without this function the journal shows "attempt to call a nil value".
function hello.OnLoad()
end

print("[mpc-bridge] hello world, script version " .. VERSION)
