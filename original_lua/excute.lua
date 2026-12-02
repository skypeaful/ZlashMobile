EXEDIR = "./"
local name = arg[0]
if name then
  local i = 0
  local j
  repeat
    j = i
    i = string.find(name, "[/\\]", i + 1)
  until not i
  if j then
    EXEDIR = string.sub(name, 0, j)
  end
end
dofile("init.lua")
if not dolib("swfparse") then
  return
end
if not dolib("actions") then
  return
end
if not dolib("swf") then
  return
end
if not dolib("vm") then
  return
end
function loadmodule(name)
  local t, err = loadfile(EXEDIR .. name)
  if err then
    print(err)
    return
  end
  local i, v, g
  g = {}
  for i, v in pairs(getfenv()) do
    g[i] = v
  end
  setfenv(t, g)
  g.arg = {}
  t()
  return g
end
flac = loadmodule("flac.lua")
local fn = arg[1]
local file = io.open(fn, "r")
if not file then
  return
end
flac.flac.gBuffer = file:read("*a")
file:close()
function Colapse(t)
  local i, n
  if not t[1] then
    return ""
  end
  while t[2] do
    n = getn(t)
    local t2 = {}
    for i = 1, n, 2 do
      table.insert(t2, t[i] .. "\n" .. (t[i + 1] or ""))
    end
    t = t2
  end
  return t[1] .. "\n"
end
function Colapse2(t)
  local i, n
  while t[2] do
    n = getn(t)
    local t2 = {}
    for i = 1, n, 2 do
      table.insert(t2, t[i] .. (t[i + 1] or ""))
    end
    t = t2
  end
  return t[1]
end
flac.flac.version = 6
local res = Colapse(flac.flac.flac())
res = ActionsAssemble(res)
res = Colapse2(res) .. "\000"
res = ActionsDesa(res)
if arg[2] then
  print(Colapse(ActionsPrint(res)))
end
ActionsExecute(res)
