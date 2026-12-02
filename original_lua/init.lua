if loaded_libs then
  return 1
end
function dbgmsg(f, ...)
  io.stderr:write(string.format(f .. "\n", ...))
end
dbgmsg("Running 'init.lua' ...")
loaded_libs = {init = 1}
if package and package.loadlib then
  loadlib = package.loadlib
end
if not table.getn then
  function table.getn(t)
    return #t
  end
end
function dolib(name, force)
  if not force and loaded_libs[name] then
    return 1
  end
  dbgmsg("Loading library '%s' ...", name)
  if not dofile(EXEDIR .. name .. ".lua") then
    dbgmsg(" --> FAILED !")
    return
  end
  loaded_libs[name] = 1
  return 1
end
format = string.format
getn = table.getn
tinsert = table.insert
tremove = table.remove
min = math.min
max = math.max
openfile = io.open
closefile = io.close
function read(file, f)
  if f == "*w" then
    local res = ""
    local c = file:read(1)
    if not c then
      return nil
    end
    while string.find(c, "%s") do
      c = file:read(1)
      if not c then
        return nil
      end
    end
    while not string.find(c, "%s") do
      res = res .. c
      c = file:read(1)
      if not c then
        break
      end
    end
    return res
  else
    return file:read(f)
  end
end
function write(file, s)
  file:write(s)
end
sort = table.sort
execute = os.execute
date = os.date
exit = os.exit
strrep = string.rep
return 1
