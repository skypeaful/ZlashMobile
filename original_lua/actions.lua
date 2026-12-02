function hexa(s)
  local v = 0
  local i
  local l = string.len(s)
  for i = 1, l do
    local c
    c = string.byte(s, i)
    if c >= 97 then
      c = c - 97 + 10
    elseif c >= 65 then
      c = c - 65 + 10
    else
      c = c - 48
    end
    v = v * 16 + c
  end
  return v
end
function tohex(k)
  return (string.gsub(k, ".", function(c)
    return string.format("%02x", string.byte(c))
  end))
end
function fromhex(k)
  return (string.gsub(k, "..", function(c)
    return string.char(hexa(c))
  end))
end
function setFocus(nopropose)
  local res
  if regKey.fname then
    local k = fromhex(regKey.key)
    local id, key = "", ""
    local i
    for i = 0, 15 do
      id = id .. string.sub(k, 1 + i * 2, 1 + i * 2)
      key = key .. string.sub(k, 2 + i * 2, 2 + i * 2)
    end
    res = key == md5.sum("Z" .. id .. "l" .. regKey.fname .. "A" .. regKey.lname .. "s" .. regKey.email .. "H" .. regKey.company)
  end
  if not res and not nopropose then
    ShowRegister()
  end
  return res
end
swfActions = {
  ["end"] = hexa("00"),
  ["nextFrame"] = hexa("04"),
  ["prevFrame"] = hexa("05"),
  ["play"] = hexa("06"),
  ["stop"] = hexa("07"),
  ["toggleQuality"] = hexa("08"),
  ["stopSounds"] = hexa("09"),
  ["gotoFrame"] = hexa("81"),
  ["getURL"] = hexa("83"),
  ["ifFrameLoaded"] = hexa("8A"),
  ["setTarget"] = hexa("8B"),
  ["gotoLabel"] = hexa("8C"),
  ["oldAdd"] = hexa("0A"),
  ["subtract"] = hexa("0B"),
  ["multiply"] = hexa("0C"),
  ["divide"] = hexa("0D"),
  ["oldEquals"] = hexa("0E"),
  ["oldLessThan"] = hexa("0F"),
  ["and"] = hexa("10"),
  ["or"] = hexa("11"),
  ["not"] = hexa("12"),
  ["stringEq"] = hexa("13"),
  ["stringLength"] = hexa("14"),
  ["substring"] = hexa("15"),
  ["pop"] = hexa("17"),
  ["int"] = hexa("18"),
  ["getVariable"] = hexa("1C"),
  ["setVariable"] = hexa("1D"),
  ["setTargetExpr"] = hexa("20"),
  ["concat"] = hexa("21"),
  ["getProperty"] = hexa("22"),
  ["setProperty"] = hexa("23"),
  ["duplicateClip"] = hexa("24"),
  ["removeClip"] = hexa("25"),
  ["trace"] = hexa("26"),
  ["startDragMovie"] = hexa("27"),
  ["stopDragMovie"] = hexa("28"),
  ["stringLessThan"] = hexa("29"),
  ["random"] = hexa("30"),
  ["mblength"] = hexa("31"),
  ["ord"] = hexa("32"),
  ["chr"] = hexa("33"),
  ["getTimer"] = hexa("34"),
  ["mbsubstring"] = hexa("35"),
  ["mbord"] = hexa("36"),
  ["mbchr"] = hexa("37"),
  ["ifFrameLoadedExpr"] = hexa("8D"),
  ["push"] = hexa("96"),
  ["branch"] = hexa("99"),
  ["getURL2"] = hexa("9A"),
  ["branchIfTrue"] = hexa("9D"),
  ["callFrame"] = hexa("9E"),
  ["gotoExpression"] = hexa("9F"),
  ["delete"] = hexa("3A"),
  ["delete2"] = hexa("3B"),
  ["varEquals"] = hexa("3C"),
  ["callFunction"] = hexa("3D"),
  ["return"] = hexa("3E"),
  ["modulo"] = hexa("3F"),
  ["new"] = hexa("40"),
  ["var"] = hexa("41"),
  ["initArray"] = hexa("42"),
  ["initObject"] = hexa("43"),
  ["typeof"] = hexa("44"),
  ["targetPath"] = hexa("45"),
  ["enumerate"] = hexa("46"),
  ["add"] = hexa("47"),
  ["lessThan"] = hexa("48"),
  ["equals"] = hexa("49"),
  ["toNumber"] = hexa("4A"),
  ["toString"] = hexa("4B"),
  ["dup"] = hexa("4C"),
  ["swap"] = hexa("4D"),
  ["getMember"] = hexa("4E"),
  ["setMember"] = hexa("4F"),
  ["increment"] = hexa("50"),
  ["decrement"] = hexa("51"),
  ["callMethod"] = hexa("52"),
  ["newMethod"] = hexa("53"),
  ["bitwiseAnd"] = hexa("60"),
  ["bitwiseOr"] = hexa("61"),
  ["bitwiseXor"] = hexa("62"),
  ["shiftLeft"] = hexa("63"),
  ["shiftRight"] = hexa("64"),
  ["shiftRight2"] = hexa("65"),
  ["setRegister"] = hexa("87"),
  ["constants"] = hexa("88"),
  ["with"] = hexa("94"),
  ["function"] = hexa("9B"),
  ["instanceOf"] = hexa("54"),
  ["enumerateValue"] = hexa("55"),
  ["strictEquals"] = hexa("66"),
  ["greaterThan"] = hexa("67"),
  ["stringGreaterThan"] = hexa("68"),
  ["strictMode"] = hexa("89"),
  ["cast"] = hexa("2B"),
  ["implements"] = hexa("2C"),
  ["extends"] = hexa("69"),
  ["function2"] = hexa("8E"),
  ["try"] = hexa("8F"),
  ["throw"] = hexa("2A")
}
local i, v
local revtags = {}
for i, v in pairs(swfActions) do
  revtags[v] = i
end
for i, v in pairs(revtags) do
  swfActions[i] = v
end
local swfActionsInfo = {
  [hexa("00")] = {
    3,
    "End",
    ""
  },
  [hexa("81")] = {
    3,
    "GotoFrame",
    "f"
  },
  [hexa("9f")] = {
    4,
    "GotoFrame2",
    "m"
  },
  [hexa("83")] = {
    3,
    "GetUrl",
    "ul"
  },
  [hexa("9a")] = {
    4,
    "GetUrl2",
    "m"
  },
  [hexa("04")] = {
    3,
    "NextFrame",
    ""
  },
  [hexa("05")] = {
    3,
    "PreviousFrame",
    ""
  },
  [hexa("06")] = {
    3,
    "Play",
    ""
  },
  [hexa("07")] = {
    3,
    "Stop",
    ""
  },
  [hexa("08")] = {
    3,
    "ToggleQuality",
    ""
  },
  [hexa("09")] = {
    3,
    "StopSounds",
    ""
  },
  [hexa("8a")] = {
    3,
    "WaitForFrame",
    "fs"
  },
  [hexa("8d")] = {
    4,
    "WaitForFrame2",
    "s"
  },
  [hexa("8b")] = {
    3,
    "SetTarget",
    "t"
  },
  [hexa("20")] = {
    4,
    "SetTarget2",
    ""
  },
  [hexa("8c")] = {
    3,
    "GotoLabel",
    "l"
  },
  [hexa("0a")] = {
    4,
    "Add",
    ""
  },
  [hexa("0c")] = {
    4,
    "Multiply",
    ""
  },
  [hexa("0d")] = {
    4,
    "Divide",
    ""
  },
  [hexa("0b")] = {
    4,
    "Subtract",
    ""
  },
  [hexa("0f")] = {
    4,
    "Less",
    ""
  },
  [hexa("0e")] = {
    4,
    "Equals",
    ""
  },
  [hexa("10")] = {
    4,
    "And",
    ""
  },
  [hexa("11")] = {
    4,
    "Or",
    ""
  },
  [hexa("12")] = {
    4,
    "Not",
    ""
  },
  [hexa("21")] = {
    4,
    "StringAdd",
    ""
  },
  [hexa("14")] = {
    4,
    "StringLength",
    ""
  },
  [hexa("31")] = {
    4,
    "MBStringLength",
    ""
  },
  [hexa("13")] = {
    4,
    "StringEquals",
    ""
  },
  [hexa("29")] = {
    4,
    "StringLess",
    ""
  },
  [hexa("15")] = {
    4,
    "StringExtract",
    ""
  },
  [hexa("35")] = {
    4,
    "MBStringExtract",
    ""
  },
  [hexa("96")] = {
    4,
    "Push",
    "p"
  },
  [hexa("17")] = {
    4,
    "Pop",
    ""
  },
  [hexa("18")] = {
    4,
    "ToInteger",
    ""
  },
  [hexa("32")] = {
    4,
    "CharToAscii",
    ""
  },
  [hexa("33")] = {
    4,
    "AsciiToChar",
    ""
  },
  [hexa("36")] = {
    4,
    "MBCharToAscii",
    ""
  },
  [hexa("37")] = {
    4,
    "MBAsciiToChar",
    ""
  },
  [hexa("99")] = {
    4,
    "Jump",
    "b"
  },
  [hexa("9d")] = {
    4,
    "If",
    "b"
  },
  [hexa("9e")] = {
    4,
    "Call",
    ""
  },
  [hexa("1c")] = {
    4,
    "GetVariable",
    ""
  },
  [hexa("1d")] = {
    4,
    "SetVariable",
    ""
  },
  [hexa("22")] = {
    4,
    "GetProperty",
    ""
  },
  [hexa("23")] = {
    4,
    "SetProperty",
    ""
  },
  [hexa("25")] = {
    4,
    "RemoveSprite",
    ""
  },
  [hexa("27")] = {
    4,
    "StartDrag",
    ""
  },
  [hexa("28")] = {
    4,
    "EndDrag",
    ""
  },
  [hexa("24")] = {
    4,
    "CloneSprite",
    ""
  },
  [hexa("26")] = {
    4,
    "Trace",
    ""
  },
  [hexa("34")] = {
    4,
    "GetTime",
    ""
  },
  [hexa("30")] = {
    4,
    "RandomNumber",
    ""
  },
  [hexa("3f")] = {
    5,
    "Modulo",
    ""
  },
  [hexa("60")] = {
    5,
    "BitAnd",
    ""
  },
  [hexa("63")] = {
    5,
    "BitLShift",
    ""
  },
  [hexa("61")] = {
    5,
    "BitOr",
    ""
  },
  [hexa("64")] = {
    5,
    "BitRShift",
    ""
  },
  [hexa("65")] = {
    5,
    "BitURShift",
    ""
  },
  [hexa("62")] = {
    5,
    "BitXor",
    ""
  },
  [hexa("51")] = {
    5,
    "Decrement",
    ""
  },
  [hexa("50")] = {
    5,
    "Increment",
    ""
  },
  [hexa("4c")] = {
    5,
    "PushDuplicate",
    ""
  },
  [hexa("4d")] = {
    5,
    "StackSwap",
    ""
  },
  [hexa("87")] = {
    5,
    "StoreRegister",
    "r"
  },
  [hexa("3d")] = {
    5,
    "CallFunction",
    ""
  },
  [hexa("9b")] = {
    5,
    "DefineFunction",
    "{"
  },
  [hexa("8e")] = {
    5,
    "DefineFunction2",
    "["
  },
  [hexa("3e")] = {
    5,
    "Return",
    ""
  },
  [hexa("4e")] = {
    5,
    "GetMember",
    ""
  },
  [hexa("4f")] = {
    5,
    "SetMember",
    ""
  },
  [hexa("52")] = {
    5,
    "CallMethod",
    ""
  },
  [hexa("88")] = {
    5,
    "Constantpool",
    "Cc"
  },
  [hexa("3c")] = {
    5,
    "DefineLocal",
    ""
  },
  [hexa("41")] = {
    5,
    "DefineLocal2",
    ""
  },
  [hexa("43")] = {
    5,
    "Makehash",
    ""
  },
  [hexa("3a")] = {
    5,
    "Delete",
    ""
  },
  [hexa("3b")] = {
    5,
    "Delete2",
    ""
  },
  [hexa("46")] = {
    5,
    "Enumerate",
    ""
  },
  [hexa("49")] = {
    5,
    "Equals2",
    ""
  },
  [hexa("42")] = {
    5,
    "InitArray",
    ""
  },
  [hexa("53")] = {
    5,
    "NewMethod",
    ""
  },
  [hexa("40")] = {
    5,
    "NewObject",
    ""
  },
  [hexa("45")] = {
    5,
    "TargetPath",
    ""
  },
  [hexa("94")] = {
    5,
    "With",
    "o"
  },
  [hexa("4a")] = {
    5,
    "ToNumber",
    ""
  },
  [hexa("4b")] = {
    5,
    "ToString",
    ""
  },
  [hexa("44")] = {
    5,
    "TypeOf",
    ""
  },
  [hexa("47")] = {
    5,
    "Add2",
    ""
  },
  [hexa("48")] = {
    5,
    "Less2",
    ""
  },
  [hexa("67")] = {
    6,
    "Greater",
    ""
  },
  [hexa("68")] = {
    6,
    "StringGreater",
    ""
  },
  [hexa("55")] = {
    6,
    "Enumerate2",
    ""
  },
  [hexa("54")] = {
    6,
    "InstanceOf",
    ""
  },
  [hexa("66")] = {
    6,
    "StrictEquals",
    ""
  },
  [hexa("69")] = {
    7,
    "Extends",
    ""
  },
  [hexa("2B")] = {
    7,
    "cast",
    ""
  },
  [hexa("2C")] = {
    7,
    "implements",
    ""
  },
  [hexa("8F")] = {
    7,
    "try",
    ""
  },
  [hexa("2A")] = {
    7,
    "throw",
    ""
  }
}
revtags = {}
for i, v in pairs(swfActionsInfo) do
  revtags[i] = v
end
for i, v in pairs(revtags) do
  v.version = v[1]
  v.otherName = v[2]
  v.parameters = v[3]
  swfActionsInfo[swfActions[i]] = v
end
revtags = nil
swfPreloads = {
  this = hexa("1"),
  arguments = hexa("4"),
  super = hexa("10"),
  _root = hexa("40"),
  _parent = hexa("80"),
  _global = hexa("100")
}
swfSuprecesses = {
  this = hexa("2"),
  arguments = hexa("8"),
  super = hexa("20")
}
local indent = 0
function ActionsDesa(code, start, stop, consts, labels, res, skipac)
  local cp = start or 1
  stop = stop or string.len(code)
  consts = consts or {}
  labels = labels or {
    list = {}
  }
  local target
  local function get8()
    local res = string.byte(code, cp)
    cp = cp + 1
    return res or 0
  end
  local function get16()
    local a = get8()
    a = a + get8() * 256
    return a
  end
  local function get32()
    local a = get16()
    a = a + get16() * 65536
    return a
  end
  local function getint()
    local res = swfGetInt(string.sub(code, cp, cp + 3))
    cp = cp + 4
    return res
  end
  local function getfloat()
    local res = swfGetFloat(string.sub(code, cp, cp + 3))
    cp = cp + 4
    return res
  end
  local function getdouble()
    local res = swfGetDouble(string.sub(code, cp, cp + 7))
    cp = cp + 8
    return res
  end
  local function getstring(quote)
    local i = string.find(code, "\000", cp)
    if not i then
      print("ERROR no end of string")
      i = string.len(code) + 1
      return
    end
    local res = string.sub(code, cp, i - 1)
    cp = i + 1
    if quote then
      res = string.gsub(format("%q", res), "'", "\\'")
      res = string.gsub(res, [[
(\?[
	])]], function(c)
        if c == "\\\n" then
          return "\\n"
        elseif c == "\t" then
          return "\\t"
        else
          return c
        end
      end)
      res = "'" .. string.sub(res, 2, -2) .. "'"
    end
    return res
  end
  res = res or {}
  while cp <= stop do
    if skipac then
      if skipac <= 0 then
        break
      end
      skipac = skipac - 1
    end
    local skipac
    local adr = cp
    local op = get8()
    if not op then
      break
    end
    local bstop
    if op >= 128 then
      bstop = get16()
      bstop = cp + bstop
    end
    op = swfActions[op] or string.format("unknown%x", op)
    if not swfActionsInfo[op] then
      local info = {parameters = ""}
    end
    local b = {op = op, adr = adr}
    if op == "setTarget" or op == "setTargetExpr" then
    end
    local par = {}
    local sub
    if op == "constants" then
      local n = get16()
      local i
      while cp < bstop do
        local s = getstring(1)
        if not s or s == "" then
          break
        end
        table.insert(par, s)
      end
      consts = par
      if getn(par) ~= n then
        print("constant pool number of element mismatch, expected", n, "got", getn(par))
      end
    else
      local pardesc = info.parameters
      while pardesc and pardesc ~= "" do
        local pt = string.sub(pardesc, 1, 1)
        if pt == "f" then
          table.insert(par, get16())
        elseif pt == "b" then
          local nadr = get16()
          if nadr > 32767 then
            nadr = nadr - 65536
          end
          local nadr = nadr + cp
          if not labels[nadr] then
            table.insert(labels.list, nadr)
            labels[nadr] = getn(labels.list)
          end
          table.insert(par, nadr)
        elseif pt == "t" then
          table.insert(par, getstring())
        elseif pt == "u" or pt == "l" then
          table.insert(par, getstring(1))
        elseif pt == "s" then
          skipac = get8()
        elseif pt == "m" then
          table.insert(par, get8())
          if op ~= "gotoExpression" or 1 < par[table.getn(par)] then
            table.insert(par, get16())
          end
          if op == "getURL2" and par[1] >= 192 then
            print("TROUVE !!!")
          end
        elseif pt == "r" then
          table.insert(par, format("r:%d", get8()))
        elseif pt == "o" then
          local size = get16()
          sub = cp + size - 1
          getstring()
        elseif pt == "[" then
          b.name = getstring()
          local n = get16()
          local i
          b.nreg = get8()
          b.preload = get16()
          local regs = {}
          for i = 1, n do
            local reg = get8()
            table.insert(par, getstring())
            if reg > 0 then
              regs[getn(par)] = format("r:%d", reg)
            end
          end
          local pre = swfGetPreload(b.preload)
          local ini = {}
          local iregs = {}
          string.gsub(pre, "(r:%d+)=(%b'')", function(r, var)
            var = string.sub(var, 2, -2)
            table.insert(ini, var)
            table.insert(iregs, r)
          end)
          b.regs = regs
          b.ini = ini
          b.iregs = iregs
          local size = get16()
          sub = cp + size - 1
        elseif pt == "{" then
          b.name = getstring()
          local n = get16()
          local i
          for i = 1, n do
            table.insert(par, getstring())
          end
          local size = get16()
          sub = cp + size - 1
        elseif pt == "p" then
          while cp < bstop do
            local type = get8()
            if type == 0 then
              local s = getstring(1)
              table.insert(par, s)
            elseif type == 1 then
              table.insert(par, getfloat())
            elseif type == 2 then
              table.insert(par, "NULL")
            elseif type == 3 then
              table.insert(par, "UNDEF")
            elseif type == 4 then
              table.insert(par, "r:" .. tostring(get8()))
            elseif type == 5 then
              local bool = get8()
              if bool ~= 0 then
                bool = "TRUE"
              else
                bool = "FALSE"
              end
              table.insert(par, bool)
            elseif type == 6 then
              table.insert(par, getdouble())
            elseif type == 7 then
              table.insert(par, getint())
            elseif type == 8 then
              local lookup = get8()
              table.insert(par, consts[lookup + 1] or format("<lookup failed %d>", lookup))
            elseif type == 9 then
              local lookup = get16()
              table.insert(par, consts[lookup + 1] or format("<lookup failed %d>", lookup))
            else
              break
            end
          end
        end
        pardesc = string.sub(pardesc, 2)
      end
    end
    b.par = par
    if bstop then
      cp = bstop
    end
    table.insert(res, b)
    if sub or skipac then
      indent = indent + 1
      res, cp = ActionsDesa(code, cp, sub or stop, consts, labels, res, skipac)
      if sub then
        cp = sub + 1
      end
      table.insert(res, {
        op = "end",
        par = {},
        adr = cp
      })
      b.endadr = cp
      indent = indent - 1
    end
  end
  if target then
    table.insert(res, {
      op = "end",
      par = {},
      adr = adr
    })
    target.endadr = adr
  end
  res.labels = labels
  return res, cp
end
function ActionsPrint(code, start, stop, setprogress)
  local res = {}
  local indent = 0
  local function print(...)
    local i, n
    local s = ""
    local arg = {
      ...
    }
    n = getn(arg)
    for i = 1, n do
      if i > 1 then
        s = s .. "\t"
      end
      s = s .. tostring(arg[i])
    end
    table.insert(res, s)
  end
  local labels = code.labels
  local i, n
  i = start or 1
  stop = stop or getn(code)
  while i <= stop do
    local b = code[i]
    local op = b.op
    local par = b.par
    local sub = b.sub
    if setprogress then
      setprogress(i, stop)
    end
    if labels[code[i].adr] then
      print(format("label%d:", labels[code[i].adr]))
    end
    if op == "function" or op == "function2" then
      local i, n
      n = getn(par)
      local s = string.rep("\t", indent + 1) .. op .. "\t" .. b.name .. " ("
      for i = 1, n do
        if op == "function2" and b.regs[i] then
          s = s .. b.regs[i] .. "="
        end
        s = s .. "'" .. par[i] .. "'"
        if n > i then
          s = s .. ", "
        end
      end
      s = s .. ")"
      if op == "function2" then
        s = s .. " " .. swfGetPreload(b.preload)
      end
      print(s)
    elseif op == "branch" or op == "branchIfTrue" then
      print(string.rep("\t", indent), op, format("label%d", labels[par[1]] or -1))
    else
      local i, n
      n = getn(par)
      local s = string.rep("\t", indent + 1) .. op .. "\t"
      for i = 1, n do
        local p = par[i]
        if string.sub(p, 1, 1) == "'" then
        end
        s = s .. p
        if i < n then
          s = s .. ", "
        end
      end
      print(s)
    end
    if op == "end" then
      indent = indent - 1
    end
    if code[i].endadr then
      indent = indent + 1
    end
    i = i + 1
  end
  return res
end
local nopc
function ActionsAssemble(source, opt, pos, cp, res, labels, constants, nline)
  local i, j, toplvl
  if not labels then
    toplvl = 1
    nopc = 0
  end
  cp = cp or 1
  res = res or {}
  labels = labels or {}
  constants = constants or {}
  pos = pos or 1
  local idx = table.getn(res)
  nline = nline or 0
  local function emiterror(...)
    flac.flac.message(format("stdin (%d) : ", nline) .. format(...))
  end
  local function add(s)
    table.insert(res, s)
    idx = idx + 1
    cp = cp + string.len(s)
  end
  local to8 = function(v)
    return swfToChar(v)
  end
  local to16 = function(v)
    return swfToShort(v)
  end
  local to32 = function(v)
    return swfToInt(v)
  end
  local function tos(s, quote)
    if string.find(s, "\000") then
      emiterror("String contains embeded zero !")
    end
    if quote then
      s = string.sub(s, 2, -2)
      local err
      s, err = loadstring("return '" .. s .. "'")
      if s then
        s = s()
      else
        emiterror(err)
      end
    end
    return (s or "") .. "\000"
  end
  local function add8(v)
    add(to8(v))
  end
  local function add16(v)
    add(to16(v))
  end
  local function add32(v)
    add(to32(v))
  end
  local function adds(v, quote)
    add(tos(v, quote))
  end
  if toplvl then
    add8(swfActions.constants)
    add16(0)
    add16(0)
    add8(0)
  end
  i = string.find(source, "\n", pos)
  local l = string.sub(source, pos, (i or 0) - 1)
  pos = (i or 0) + 1
  while l do
    local r, op
    local par = {}
    local ini, name, regs, iregs, sub, skipac, subcp
    nline = nline + 1
    l = string.gsub(l, "\\\\", string.char(253))
    l = string.gsub(l, "\\'", string.char(254))
    i, j, op = string.find(l, "([%w_:]+)")
    if op == "function" then
      local p
      i, j, name, p = string.find(l, "([%w_]*)%s*(%b())", j + 1)
      string.gsub(p, "(%b'')", function(var)
        var = string.sub(var, 2, -2)
        table.insert(par, var)
      end)
      j = nil
    elseif op == "function2" then
      local p
      i, j, name, p, ini = string.find(l, "([%w_]*)%s*(%b())%s*(%b())", j + 1)
      regs = {}
      string.gsub(p, "(r:%d+)=(%b'')", function(r, var)
        var = string.sub(var, 2, -2)
        table.insert(par, var)
        regs[getn(par)] = r
      end)
      if not par[1] then
        string.gsub(p, "(%b'')", function(var)
          var = string.sub(var, 2, -2)
          table.insert(par, var)
        end)
      end
      p = ini
      ini = {}
      iregs = {}
      string.gsub(p, "(r:%d+)=(%b'')", function(r, var)
        var = string.sub(var, 2, -2)
        table.insert(ini, var)
        table.insert(iregs, r)
      end)
      j = nil
    end
    if op then
      nopc = nopc + 1
      while j do
        local p
        if op == "push" or op == "constants" then
          local _
          _, _, p = string.find(l, "([^%s,])", j + 1)
          if p == "'" then
            i, j, p = string.find(l, "(%b'')", j + 1)
          elseif p == "\"" then
            i, j, p = string.find(l, "(%b\"\")", j + 1)
          else
            i, j, p = string.find(l .. ",", "%s([^,]+)", j + 1)
          end
        else
          i, j, p = string.find(l .. ",", "[%s,]([^, ]+)", j + 1)
        end
        if p == "//" then
          break
        end
        if p then
          p = string.gsub(p, string.char(254), "\\'")
          p = string.gsub(p, string.char(253), "\\\\")
          table.insert(par, p)
        end
      end
      if string.find(op, ":") then
        label = string.sub(op, 1, -2)
        if not labels[label] then
          labels[label] = {}
        end
        labels[label].adr = cp
      elseif op == "end" then
        break
      elseif op == "constants" then
      else
        local valop = swfActions[op]
        if not valop then
          emiterror("unknown opcode '%s'", op)
          return
        end
        local info = swfActionsInfo[valop]
        if not info then
          emiterror("unknown opcode '%s'", op)
          return
        end
        add8(valop)
        local sizeidx, sizecp, fixafter
        if valop >= 128 then
          add16(0)
          sizeidx = idx
          sizecp = cp
        end
        local pardesc = info.parameters
        local function getpar(noerr)
          local res = table.remove(par, 1)
          if not res then
            if not noerr then
              emiterror("Missing parameter")
            end
            return ""
          end
          return res
        end
        while pardesc and pardesc ~= "" do
          local pt = string.sub(pardesc, 1, 1)
          if pt == "f" then
            add16(getpar())
          elseif pt == "b" then
            local label = par[1]
            if not labels[label] then
              labels[label] = {}
            end
            add16(16)
            table.insert(labels[label], {cp = cp, idx = idx})
          elseif pt == "t" then
            adds(getpar(1))
          elseif pt == "u" or pt == "l" then
            adds(getpar(), 1)
          elseif pt == "s" then
            add8(0)
            skipac = idx
          elseif pt == "m" then
            local p = getpar()
            add8(p)
            if op ~= "gotoExpression" or p and tonumber(p) and tonumber(p) > 2 then
              add16(getpar())
            end
          elseif pt == "r" then
            add8(tonumber(string.sub(getpar(), 3)))
          elseif pt == "o" then
            add16(0)
            sub = idx
            subcp = cp
          elseif pt == "[" then
            adds(name)
            local n = table.getn(par)
            add16(n)
            local i
            add8(255)
            local preload = 0
            local r
            for r, i in pairs(swfSuprecesses) do
              preload = preload + i
            end
            for i = 1, table.getn(ini) do
              r = ini[i]
              if not swfPreloads[r] then
                emiterror("Wrong list of preload registers")
                break
              end
              preload = preload + swfPreloads[r]
              if swfSuprecesses[r] then
                preload = preload - swfSuprecesses[r]
              end
            end
            add16(preload)
            for i = 1, n do
              add8(tonumber(string.sub(regs[i] or "r:0", 3)) or 0)
              adds(par[i])
            end
            add16(0)
            sub = idx
            subcp = cp
          elseif pt == "{" then
            adds(name)
            local n = table.getn(par)
            add16(n)
            local i
            for i = 1, n do
              adds(par[i])
            end
            add16(0)
            sub = idx
            subcp = cp
          elseif pt == "p" then
            local i, n
            n = table.getn(par)
            for i = 1, n do
              local p = par[i]
              local c = string.sub(p, 1, 1)
              if c == "'" or c == "\"" then
                local s = tos(p, 1)
                local id
                id = constants[s]
                if not id and opt ~= -1 and table.getn(constants) < 65535 then
                  table.insert(constants, s)
                  id = table.getn(constants)
                  constants[s] = {id = id, num = 1}
                elseif id then
                  if opt ~= -1 then
                    id.num = id.num + 1
                  end
                  id = id.id
                end
                if id then
                  if id < 256 then
                    add8(8)
                    add8(id - 1)
                  else
                    add8(9)
                    add16(id - 1)
                  end
                else
                  add8(0)
                  add(s)
                end
              elseif p == "NULL" then
                add8(2)
              elseif p == "UNDEF" then
                add8(3)
              elseif string.sub(p, 1, 2) == "r:" then
                add8(4)
                add8(tonumber(string.sub(p, 3)))
              elseif p == "TRUE" then
                add8(5)
                add8(1)
              elseif p == "FALSE" then
                add8(5)
                add8(0)
              elseif p == "NAN" then
                add8(1)
                add(swfToFloat(0 / 0))
              elseif p == "POSITIVE_INFINITY" then
                add8(1)
                add(swfToFloat(1 / 0))
              elseif p == "NEGATIVE_INFINITY" then
                add8(1)
                add(swfToFloat(-1 / 0))
              elseif string.find(p, "%.") then
                if string.find(p, "f") then
                  add8(1)
                  add(swfToFloat(string.sub(p, 1, -2)))
                else
                  add8(6)
                  add(swfToDouble(p))
                end
              else
                local op = p
                p = tonumber(p)
                if not p then
                  emiterror("Number expected")
                  p = -1
                end
                add8(7)
                add32(p)
              end
            end
          end
          pardesc = string.sub(pardesc, 2)
        end
        if sizeidx then
          res[sizeidx] = to16(cp - sizecp)
        end
        if skipac or sub then
          local onopc = nopc
          if pos == 1 then
            break
          end
          res, pos, cp = ActionsAssemble(source, opt, pos, cp, res, labels, constants, nline)
          if not cp then
            return res, pos
          end
          idx = table.getn(res)
          if sub then
            res[sub] = to16(cp - subcp)
          end
          if skipac then
            res[skipac] = to8(nopc - onopc - 1)
          end
        end
        if fixafter and sizeidx then
          res[sizeidx] = to16(cp - sizecp)
        end
      end
    end
    if pos == 1 then
      break
    end
    i = string.find(source, "\n", pos)
    l = string.sub(source, pos, (i or 0) - 1)
    pos = (i or 0) + 1
  end
  if toplvl and opt and opt ~= -1 then
    local i, n
    n = table.getn(constants)
    local newcst = {}
    local id = 1
    for i = 1, n do
      local s = constants[i]
      local t = constants[s]
      local cost1 = t.num * (1 + string.len(s))
      local cost2
      if id < 256 then
        cost2 = t.num * 2 + string.len(s)
      else
        cost2 = t.num * 3 + string.len(s)
      end
      if cost1 > cost2 then
        table.insert(newcst, s)
        t.id = id
        newcst[s] = t
        id = id + 1
      end
    end
    return ActionsAssemble(source, -1, nil, nil, nil, nil, newcst, nline)
  end
  if toplvl then
    local label
    for i, label in pairs(labels) do
      if label.adr then
        local j, n
        n = table.getn(label)
        for j = 1, n do
          res[label[j].idx] = to16(label.adr - label[j].cp)
        end
      end
    end
    local size = 2
    local s = ""
    n = table.getn(constants)
    if 0 < n then
      for i = 1, n do
        s = s .. constants[i]
        size = size + string.len(constants[i])
      end
      res[2] = to16(size)
      res[3] = to16(n)
      res[4] = s
    else
      table.remove(res, 1)
      table.remove(res, 1)
      table.remove(res, 1)
      table.remove(res, 1)
    end
  end
  return res, pos, cp
end
return 1
