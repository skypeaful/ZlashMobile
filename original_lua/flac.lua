if arg[0] then
  standalone = 1
end
format = string.format
if not getglobals then
  getglobals = getfenv
  setglobals = setfenv
end
function enter_namespace(name)
  local parent = getglobals(2)
  local namespace = {parent_globals = parent}
  local i, v
  for i, v in pairs(parent) do
    if i ~= "parent_globals" then
      namespace[i] = v
    end
  end
  parent[name] = namespace
  namespace[name] = namespace
  setglobals(2, namespace)
end
function exit_namespace()
  local parent = getglobals(2)
  setglobals(2, parent.parent_globals)
end
enter_namespace("flac")
symbols = "~!#%%%^&*()%-%+=|/%.,<>:;\"'%[%]{}%?"
symbolset = "[" .. symbols .. "]"
msymbols = "<>!%&%*%-%+%=%|%/%%%^"
msymbolset = "[" .. msymbols .. "]"
defines = {}
paths = {""}
version = 7
function add_path(path)
  table.insert(paths, path)
end
local loadfile_orig = loadfile
function loadfile(name)
  local success, _, path, module, error
  for _, path in pairs(paths) do
    module, error = loadfile_orig(path .. name)
    if module then
      setglobals(module, getglobals(2))
      break
    end
  end
  return module, error
end
function new_ptree(op)
  return {
    op = op,
    children = {}
  }
end
function add_ptree(child, parent)
  parent = parent or cur_ptree
  table.insert(parent.children, child)
  child.parent = parent
end
root_ptree = new_ptree("statements")
cur_ptree = root_ptree
ptree_stack = {}
function copy_type(t)
  local r = {}
  local i, v
  for i, v in pairs(t) do
    r[i] = v
  end
  if r.modifiers then
    r.modifiers = copy_type(r.modifiers)
  end
  return r
end
function push_namespace(n)
  table.insert(namespace_stack, cur_namespace)
  cur_namespace = n
end
function pop_namespace()
  cur_namespace = table.remove(namespace_stack)
end
function push_ptree(n)
  table.insert(ptree_stack, cur_ptree)
  cur_ptree = n
end
function pop_ptree()
  cur_ptree = table.remove(ptree_stack)
end
function message(msg)
  io.stderr:write(msg .. "\n")
end
function dbgmessage(msg)
  if dbgmode then
    message(msg)
  end
end
regi = 1
reglimit = 3
registers = {}
registers_stack = {}
function push_regs()
  table.insert(registers_stack, {
    regs = registers,
    regi = regi,
    reglimit = reglimit
  })
  registers = {}
  regi = 1
  reglimit = 255
end
function pop_regs()
  local t = table.remove(registers_stack)
  registers = t.regs
  regi = t.regi
  reglimit = t.reglimit
end
function newreg(name)
  if regi > reglimit then
    return
  end
  local reg = format("r:%d", regi)
  regi = regi + 1
  registers[name] = reg
  return reg
end
function emiterror(msg, source)
  local p = ""
  if source or cursource then
    source = source or cursource
    p = format("%s (%d) at token '%s' : ", source.filename, source.nline or -1, source.token or "<null>")
  end
  message(p .. msg)
  hasError = 1
  numError = (numError or 0) + 1
  if traceLevel == 2 then
    tracemode()
    dbgmode = 1
  end
end
label_id = 0
function new_label()
  label_id = label_id + 1
  return format("label%d", label_id)
end
function opensource(realfn, filename)
  local source = {}
  source.filename = filename
  if standalone then
    if realfn then
      source.handle = io.open(filename, "r")
    else
      source.handle = io.stdin
    end
    if not source.handle then
      emiterror(format("Can't open source '%s'", filename))
      return nil
    end
  else
    source.buffer = gBuffer
    source.bufpos = 1
  end
  source.nline = 0
  source.ntoken = 0
  source.tokens = {}
  source.tokentypes = {}
  source.tokenlines = {}
  local token = basegettoken(source)
  while token do
    table.insert(source.tokens, token)
    table.insert(source.tokentypes, source.tokentype)
    table.insert(source.tokenlines, source.nline)
    source.ntoken = source.ntoken + 1
    token = basegettoken(source)
  end
  source.tokenpos = 1
  return source
end
function closesource(source)
  if standalone then
    source.handle:close()
    source.handle = nil
  end
  cursource = nil
end
function getline(source)
  if standalone then
    source.linebuffer = source.handle:read("*l")
  else
    if not source.bufpos then
      return
    end
    local i = string.find(source.buffer, "\n", source.bufpos)
    source.linebuffer = string.sub(source.buffer, source.bufpos, (i or 0) - 1)
    source.bufpos = i and i + 1
  end
  source.nline = source.nline + 1
  source.newline = 1
end
function savepos(source)
  return source.tokenpos
end
function gotopos(source, pos)
  source.tokenpos = pos - 1
  return gettoken(source)
end
function gettoken(source)
  cursource = source
  local pos = source.tokenpos
  local token = source.tokens[pos]
  source.token = token
  source.tokentype = source.tokentypes[pos]
  source.nline = source.tokenlines[pos]
  if not token then
    return
  end
  source.tokenpos = pos + 1
  dbgmessage(token)
  return token
end
function set_numberdef(a)
  local def = defines[a]
  if not def then
    def = {
      type = "define",
      name = a,
      namespace = main_namespace
    }
    defines[a] = def
  end
  if def then
    def.isnumber = 1
    def.isstring = nil
  end
end
function set_stringdef(a)
  local def = defines[a]
  if not def then
    def = {
      type = "define",
      name = a,
      namespace = main_namespace
    }
    defines[a] = def
  end
  if def then
    def.isnumber = nil
    def.isstring = 1
  end
end
function basegettoken(source)
  local newline, token
  if not source.linebuffer then
    newline = 1
    getline(source)
    if not source.linebuffer then
      return nil
    end
  else
    source.newline = nil
  end
  local i, j
  local s = source.linebuffer
  i = string.find(s, "%S")
  if not i then
    source.linebuffer = nil
    return basegettoken(source)
  end
  j = string.find(s, "[%s" .. symbols .. "]", i)
  if not j then
    j = string.len(s) + 1
  else
    j = j - 1
  end
  source.stick = i == 1
  source.tokentype = "word"
  if i ~= j then
    local c = string.sub(s, i, i)
    if string.find(c, symbolset) then
      j = i
      while string.find(string.sub(s, j + 1, j + 1), msymbolset) and string.find(c, msymbolset) do
        j = j + 1
      end
      source.tokentype = string.sub(s, i, j)
    elseif string.find(string.sub(s, j - 1, j), symbolset) then
      j = j - 1
    end
  end
  token = string.sub(s, i, j)
  source.token = token
  source.linebuffer = string.sub(s, j + 1)
  if token == "\"" or token == "'" then
    local t = token
    s = source.linebuffer
    local ok
    repeat
      local k
      _, k = string.find(s, t)
      while k and k > 1 do
        local l = k - 1
        local n = 0
        while l > 0 and string.sub(s, l, l) == "\\" do
          l = l - 1
          n = n + 0.5
        end
        if n > 0 then
          dbgmessage(format("N = %g (%g) '%s'", n, math.floor(n), source.linebuffer))
        end
        if math.floor(n) == n then
          break
        end
        _, k = string.find(s, t, k + 1)
      end
      if k then
        token = token .. string.sub(s, 1, k)
        source.linebuffer = string.sub(s, k + 1)
        dbgmessage(format("TOKEN(%s) REST(%s), k(%d)", token, source.linebuffer, k + 1))
        ok = 1
      else
        token = token .. string.sub(s, 1, -2)
        getline(source)
        if not source.linebuffer then
          return nil
        end
        s = source.linebuffer
      end
    until ok
    source.tokentype = t
  end
  if token == "#" then
    token = "#" .. (basegettoken(source) or "")
    return token
  end
  if nil and newline and token == "#" then
    token = basegettoken(source)
    if source.newline then
      return token
    end
    if token == "define" then
      local key = basegettoken(source)
      local value = {
        type = "define",
        namespace = main_namespace,
        name = key,
        raw = source.linebuffer,
        substituted = "",
        tokens = {}
      }
      defines[key] = value
      token = basegettoken(source)
      if source.stick and token == "(" then
        source.linebuffer = nil
        return basegettoken(source)
      end
      local isstring = not source.newline
      local isnumber = isstring
      while not source.newline do
        table.insert(value.tokens, token)
        local def = defines[token]
        if def then
          token = def.substituted
          isstring = isstring and def.isstring
          isnumber = isnumber and def.isnumber
        else
          if source.tokentype ~= "\"" then
            isstring = nil
          end
          if isnumber and string.find(string.sub(token, 1, 1), "[^0123456789.~!%^&*()-+|./']") then
            isnumber = nil
          end
        end
        value.substituted = value.substituted .. token
        value.isstring = isstring
        value.isnumber = isnumber
        token = basegettoken(source)
      end
      return token
    else
      if token == "undef" then
        local key = basegettoken(source)
        if key then
          defines[key] = nil
        end
      else
      end
    end
    source.linebuffer = nil
    return basegettoken(source)
  end
  if token == "//" then
    getline(source)
    return basegettoken(source)
  end
  if token == "/*" then
    local k
    _, k = string.find(s, "*/", j + 2)
    while not k do
      getline(source)
      s = source.linebuffer
      if not s then
        return nil
      end
      _, k = string.find(s, "*/")
    end
    source.linebuffer = string.sub(s, k + 1)
    return basegettoken(source)
  end
  if source.tokentype == "word" and not string.find(token, "[^0123456789%.]") then
    source.tokentype = "number"
    local s = source.linebuffer
    if string.sub(s, 1, 1) == "." then
      local i = string.find(s, "%D", 2)
      if i then
        source.linebuffer = string.sub(s, i)
        i = i - 1
      else
        source.linebuffer = nil
      end
      token = token .. string.sub(s, 1, i)
      if source.linebuffer and string.find(string.sub(source.linebuffer, 1, 1), "[eE]") then
        token = token .. basegettoken(source)
        local e = basegettoken(source)
        if e == "-" then
          e = e .. basegettoken(source)
        end
        token = token .. e
      end
    end
  end
  return token
end
function skip(source, open, close, n, t)
  if n < 1 then
    if gettoken(source) ~= open then
      return nil
    end
    n = 1
  end
  while n >= 1 do
    local token = gettoken(source)
    if not token then
      return nil
    end
    if token == open then
      n = n + 1
    elseif token == close then
      n = n - 1
    end
    if t and n >= 1 then
      table.insert(t, token)
    end
  end
  return 1
end
expression_terminators = {
  [";"] = 1,
  [")"] = 1,
  [","] = 1,
  ["]"] = 1,
  ["}"] = 1
}
function getexpression(source, token, t)
  while token and not expression_terminators[token] do
    if t then
      table.insert(t, token)
    end
    if token == "(" then
      skip(source, "(", ")", 1, t)
      if t then
        table.insert(t, ")")
      end
    end
    if token == "[" then
      skip(source, "[", "]", 1, t)
      if t then
        table.insert(t, "]")
      end
    end
    if token == "{" then
      skip(source, "{", "}", 1, t)
      if t then
        table.insert(t, "}")
      end
    end
    token = gettoken(source)
  end
  return token
end
breakstack = {}
function pushbreak(label)
  table.insert(breakstack, breaklabel)
  breaklabel = label
end
function popbreak()
  breaklabel = table.remove(breakstack)
end
function sure(func, source, token)
  local void
  if type(func) == "function" then
    token, void = func(source, token)
  else
    void = func
  end
  while type(void) == "table" do
    local pos = savepos(source)
    gotopos(source, void.pos)
    token, void = void.call(source, gettoken(source))
    token = gotopos(source, pos)
  end
  if void then
    pout("NULL")
  end
  return token
end
function _process_call(source, token, revert, movienum, prop)
  token = gettoken(source)
  local narg = 0
  local args = {}
  while token ~= ")" do
    if not revert then
      pushout()
    end
    if movienum and narg == 1 then
      pout("'_level'")
    end
    if prop == narg + 1 then
      local p = properties[token or ""]
      if not p then
        emiterror("unknown property " .. token, source)
      end
      pout(tostring(p or -1))
      token = gettoken(source)
    else
      token = process_expression(source, token)
    end
    if not revert then
      table.insert(args, popout())
    end
    if token ~= "," and token ~= ")" then
      emiterror("',' or ')' expected", source)
      break
    end
    if token == "," then
      token = gettoken(source)
    end
    narg = narg + 1
  end
  token = gettoken(source)
  return token, narg, args
end
function process_call(source, token, revert, movienum, prop)
  local args, narg
  token, narg, args = _process_call(source, token, revert, movienum, prop)
  if not revert then
    local i
    for i = narg, 1, -1 do
      outr(args[i])
    end
  end
  return token, narg
end
function output_args(narg, args)
  local i
  for i = 1, narg do
    outr(args[i])
  end
end
function process_function(source, token)
  local str
  local fun2 = version > 6
  local preloads = {
    "this",
    "arguments",
    "super",
    "_root",
    "_parent",
    "_global"
  }
  if fun2 then
    push_regs()
    regi = table.getn(preloads) + 1
  end
  if source.tokentype == "word" then
    str = token .. "("
    token = gettoken(source)
  else
    str = "("
  end
  if token ~= "(" then
    emiterror("'(' expected after 'function' keyword", source)
    return token
  end
  token = gettoken(source)
  while token ~= ")" do
    if fun2 then
      local reg = newreg(token)
      str = str .. reg .. "="
    end
    str = str .. "'" .. token .. "'"
    token = gettoken(source)
    if token == "," then
      str = str .. ", "
      token = gettoken(source)
    elseif token ~= ")" then
      emiterror("')' or ',' expected", source)
      return token
    end
  end
  if fun2 then
    local i, v, n
    str = str .. ") ("
    n = table.getn(preloads)
    for i = 1, n do
      local v = preloads[i]
      local reg = format("r:%d", i)
      str = str .. reg .. "='" .. v .. "'"
      if i < n then
        str = str .. ", "
      end
      registers[v] = reg
    end
    out("function2", str .. ")")
  else
    out("function", str .. ")")
  end
  outindent(1)
  token = process_block(source, gettoken(source))
  outindent(-1)
  out("end")
  if fun2 then
    pop_regs()
  end
  return token
end
properties = {
  _x = 0,
  _y = 1,
  _xscale = 2,
  _yscale = 3,
  _currentFrame = 4,
  _totalFrames = 5,
  _alpha = 6,
  _visible = 7,
  _width = 8,
  _height = 9,
  _rotation = 10,
  _target = 11,
  _framesLoaded = 12,
  _name = 13,
  _dropTarget = 14,
  _url = 15,
  _highQuality = 16,
  _focusRect = 17,
  _soundBufTime = 18,
  _quality = 19,
  _xmouse = 20,
  _ymouse = 21
}
local constant = {
  ["undefined"] = "UNDEF",
  ["null"] = "NULL",
  ["true"] = "TRUE",
  ["false"] = "FALSE"
}
local builtinfuncs = {
  getURL = {
    op = "getURL2 0, 0",
    narg = 2,
    void = 1,
    method = {
      GET = "getURL2 1, 0",
      POST = "getURL2 2, 0"
    }
  },
  loadMovie = {
    op = "getURL2 64, 0",
    narg = 2,
    void = 1,
    method = {
      GET = "getURL2 65, 0",
      POST = "getURL2 66, 0"
    }
  },
  loadVariables = {
    op = "getURL2 128, 0",
    narg = 2,
    void = 1,
    method = {
      GET = "getURL2 129, 0",
      POST = "getURL2 130, 0"
    }
  },
  cast = {op = "cast", narg = 2},
  implements = {
    op = "implements",
    narg = 3,
    void = 1
  },
  extends = {
    op = "extends",
    narg = 2,
    void = 1
  },
  chr = {op = "chr", narg = 1},
  Number = {
    op = "toNumber",
    narg = 1,
    constants = {
      NEGATIVE_INFINITY = "NEGATIVE_INFINITY",
      POSITIVE_INFINITY = "POSITIVE_INFINITY",
      NAN = "NAN"
    }
  },
  gotoAndStop = {
    op = "gotoExpression 0",
    narg = 1,
    void = 1
  },
  gotoAndPlay = {
    op = "gotoExpression 1",
    narg = 1,
    void = 1
  },
  getTimer = {op = "getTimer", narg = 0},
  setProperty = {
    op = "setProperty",
    narg = 3,
    prop = 2,
    void = 1
  },
  getProperty = {
    op = "getProperty",
    narg = 2,
    prop = 2
  },
  tellTarget = {
    op = "setTargetExpr",
    narg = 1,
    void = 1
  },
  int = {op = "int", narg = 1},
  random = {op = "random", narg = 1},
  eval = {narg = 1, lvalue = 1},
  trace = {
    op = "trace",
    narg = 1,
    void = 1
  },
  play = {
    op = "play",
    narg = 0,
    void = 1
  },
  gotoLabel = {
    op = "gotoLabel",
    direct = 1,
    void = 1
  },
  stop = {
    op = "stop",
    narg = 0,
    void = 1
  },
  nextFrame = {
    op = "nextFrame",
    narg = 0,
    void = 1
  },
  prevFrame = {
    op = "prevFrame",
    narg = 0,
    void = 1
  }
}
if common then
  common.builtinfuncs = builtinfuncs
  common.properties = properties
  common.constant = constant
end
function process_lvalue(source, token, want_lvalue)
  local member
  pushout()
  if not token then
    return nil, popout()
  end
  local void
  local rvalue = 1
  local reg, prop
  if constant[token] then
    pout(constant[token])
    token = gettoken(source)
  elseif builtinfuncs[token] and (not want_lvalue or builtinfuncs[token].lvalue) then
    local func = builtinfuncs[token]
    local otoken = token
    token = gettoken(source)
    if func.lvalue then
      rvalue = nil
    end
    if func.constants and token == "." then
      local pos = savepos(source)
      token = gettoken(source)
      local cst = func.constants[token]
      if cst then
        pout(cst)
        token = gettoken(source)
      else
        token = gotopos(source, pos)
        pout("'" .. otoken .. "'")
        rvalue = nil
      end
    else
      if token ~= "(" then
        emiterror("'(' expected after built-in", source)
      end
      if func.direct then
        local s = func.op .. " "
        token = gettoken(source)
        local narg = 0
        while token ~= ")" do
          s = s .. token
          token = gettoken(source)
          if token ~= "," and token ~= ")" then
            emiterror("',' or ')' expected", source)
            break
          end
          if token == "," then
            s = s .. ", "
            token = gettoken(source)
          end
          narg = narg + 1
        end
        token = gettoken(source)
        if narg ~= func.direct then
          emiterror("Invalid number of argument in built-in function call", source)
        end
        out(s)
      else
        local narg, args
        local op = func.op
        token, narg, args = _process_call(source, token, nil, func.movienum, func.prop)
        if func.method and narg == 3 and args[3][1].opcode == "push" then
          op = func.method[string.sub(args[3][1].argument, 2, -2)] or "getURL2 64, 0"
          narg = 2
        end
        output_args(narg, args)
        if narg == 0 and otoken == "tellTarget" then
          out("setTarget")
        else
          if narg ~= func.narg then
            emiterror("Invalid number of argument in built-in function call", source)
          end
          if func.movienum then
            out("concat")
          end
          if op then
            out(op)
          end
        end
      end
      void = func.void
    end
  elseif nil and token == "gotoAndPlay" then
    token = gettoken(source)
    if token ~= "(" then
      emiterror("'(' expected after built-in", source)
    end
    num = gettoken(source)
    if source.tokentype ~= "number" and source.tokentype ~= "'" then
      emiterror("number or string expected", source)
    end
    token = gettoken(source)
    if token ~= ")" then
      emiterror("')' expected", source)
    end
    token = gettoken(source)
    out("gotoFrame", num)
    out("play")
    void = 1
  elseif token == "typeof" then
    token = gettoken(source)
    token = sure(process_primary, source, token)
    out("typeof")
  elseif token == "{" or token == "[" then
    local array
    local c = "}"
    if token == "[" then
      array = {}
      c = "]"
    end
    local count = 0
    token = gettoken(source)
    while token ~= c do
      if array then
        pushout()
      end
      token = process_expression(source, token)
      if array then
        table.insert(array, popout())
      end
      if not array then
        if token ~= ":" then
          emiterror("':' expected", source)
          return token
        end
        token = gettoken(source)
        token = process_expression(source, token)
      end
      if token == "," then
        token = gettoken(source)
      elseif token ~= c then
        emiterror("',' or '" .. c .. "' expected", source)
        return token
      end
      count = count + 1
    end
    if array then
      while next(array) do
        outr(table.remove(array))
      end
      if compat then
        poutf("%d.0", count)
      else
        poutf("%d", count)
      end
      out("initArray")
    else
      if compat then
        poutf("%d.0", count)
      else
        poutf("%d", count)
      end
      out("initObject")
    end
    token = gettoken(source)
  elseif token == "!" then
    token = gettoken(source)
    token = sure(process_primary, source, token)
    out("not")
  elseif token == "-" then
    token = gettoken(source)
    if source.tokentype == "number" then
      pout("-" .. token)
      token = gettoken(source)
    else
      pout("0")
      token = sure(process_primary, source, token)
      out("subtract")
    end
  elseif token == "(" then
    token, void = process_expression(source, gettoken(source), 1)
    while token == "," do
      if not void then
        out("pop")
      end
      token, void = process_expression(source, gettoken(source), 1)
    end
    if token ~= ")" then
      emiterror("')' expected", source)
    else
      token = gettoken(source)
    end
  elseif token == "++" or token == "--" then
    local sub
    if token == "--" then
      sub = 1
    end
    token = gettoken(source)
    local str, member, rvalue, _, reg, prop
    token, str, member, rvalue, _, reg, prop = process_lvalue(source, token)
    if rvalue then
      emiterror("Need an lvalue for this operator", source)
      return token
    end
    if not str or rvalue then
      popout()
      return token
    end
    if member then
      outr(str)
      outr(str)
      if prop then
        out("getProperty")
      else
        out("getMember")
      end
    elseif reg then
      out("push", registers[reg])
    else
      outr(str)
      out("dup")
      out("getVariable")
    end
    if sub then
      out("decrement")
    else
      out("increment")
    end
    if member then
      if prop then
        out("setProperty")
        outr(str)
        out("getProperty")
      else
        out("setMember")
        outr(str)
        out("getMember")
      end
    elseif reg then
      out("setRegister", registers[reg])
    else
      out("setVariable")
      outr(str)
      out("getVariable")
    end
  elseif token == "function" then
    token = gettoken(source)
    token = process_function(source, token)
  elseif source.tokentype == "word" then
    if registers[token] then
      reg = token
    end
    if nil and properties[token] then
      pout(properties[token])
      prop = 1
    else
      pout("'" .. token .. "'")
    end
    rvalue = nil
    token = gettoken(source)
  elseif source.tokentype == "'" or source.tokentype == "\"" then
    pout(token)
    token = gettoken(source)
  elseif source.tokentype == "number" then
    pout(token)
    token = gettoken(source)
  else
    void = 1
  end
  if token == "." or token == "[" then
    if rvalue then
      rvalue = nil
    else
      if prop then
        prop = nil
        emiterror("warning, cannot index a property", source)
      end
      if reg then
        unout()
        pout(registers[reg])
        reg = nil
      else
        out("getVariable")
      end
    end
    while token == "." or token == "[" do
      local t = token
      token = gettoken(source)
      if t == "[" then
        token = process_expression(source, token)
        if token ~= "]" then
          emiterror("']' missing", source)
          return token
        end
      elseif source.tokentype ~= "word" then
        emiterror("Word expected", source)
        break
      elseif nil and properties[token] then
        prop = 1
        pout(properties[token])
      else
        pout("'" .. token .. "'")
      end
      token = gettoken(source)
      if token == "." or token == "[" then
        if prop then
          prop = nil
          emiterror("warning, cannot index a property", source)
        end
        out("getMember")
      end
    end
    member = 1
  end
  if prop and not member then
    pout("''")
    table.insert(outtable, table.getn(outtable) - 1, table.remove(outtable))
    member = 1
  end
  return token, popout(), member, rvalue, void, reg, prop
end
local opteq = {
  ["+="] = "add",
  ["-="] = "subtract",
  ["*="] = "multiply",
  ["/="] = "divide",
  ["%="] = "modulo",
  ["&="] = "bitwiseAnd",
  ["|="] = "bitwiseOr",
  ["^="] = "bitwiseXor",
  ["<<="] = "shiftLeft",
  ["<<<="] = "shiftLeft2",
  [">>="] = "shiftRight",
  [">>>="] = "shiftRight2"
}
function process_primary(source, token)
  local void, new, var, delete
  if token == "new" then
    new = 1
    token = gettoken(source)
    if source.tokentype ~= "word" then
      emiterror("Type name expected after new", source)
      return token
    end
  end
  if token == "var" then
    var = 1
    token = gettoken(source)
    if source.tokentype ~= "word" then
      emiterror("Variable name expected after var", source)
      return token
    end
    if version > 6 and reglimit > 3 then
      newreg(token)
    end
  end
  if token == "delete" then
    delete = 1
    token = gettoken(source)
  end
  local str, member, rvalue, reg, prop
  token, str, member, rvalue, void, reg, prop = process_lvalue(source, token, var or new or delete)
  if not str then
    popout()
    return token
  end
  if rvalue then
    if var or new or delete then
      emiterror("lvalue expected", source)
    end
    outr(str)
  elseif not prop and token == "(" then
    local narg
    token, narg = process_call(source, token)
    if compat then
      poutf("%d.0", narg)
    else
      poutf("%d", narg)
    end
    outr(str)
    if member then
      if new then
        out("newMethod")
      else
        out("callMethod")
      end
    elseif new then
      out("new")
    else
      out("callFunction")
    end
    if var or delete then
      emiterror("Syntax error", source)
    end
  elseif token == "=" then
    if not reg then
      outr(str)
    end
    local pos = savepos(source)
    token = process_expression(source, gettoken(source))
    if member then
      if prop then
        out("setProperty")
      else
        out("setMember")
      end
    elseif reg then
      out("setRegister", registers[reg])
      out("pop")
    elseif var then
      out("varEquals")
    else
      out("setVariable")
    end
    void = {call = process_expression, pos = pos}
    if new or delete then
      emiterror("Syntax error", source)
    end
  elseif opteq[token] then
    local op = opteq[token]
    if member then
      outr(str)
      outr(str)
      if prop then
        out("getProperty")
      else
        out("getMember")
      end
    elseif reg then
      pout(registers[reg])
    else
      outr(str)
      out("dup")
      out("getVariable")
    end
    token = process_expression(source, gettoken(source))
    out(op)
    if member then
      if prop then
        out("setProperty")
      else
        out("setMember")
      end
    elseif reg then
      out("setRegister", registers[reg])
      out("pop")
    else
      out("setVariable")
    end
    void = 1
    if var or new or delete then
      emiterror("Syntax error", source)
    end
  elseif token == "++" or token == "--" then
    local sub
    if token == "--" then
      sub = 1
    end
    token = gettoken(source)
    if member then
      outr(str)
      if prop then
        out("getProperty")
      else
        out("getMember")
      end
      outr(str)
    elseif reg then
      pout(registers[reg])
    else
      outr(str)
      out("dup")
      out("getVariable")
      out("swap")
    end
    if member then
      outr(str)
      if prop then
        out("getProperty")
      else
        out("getMember")
      end
    elseif not reg then
      out("dup")
      out("getVariable")
    end
    if sub then
      out("decrement")
    else
      out("increment")
    end
    if member then
      if prop then
        out("setProperty")
      else
        out("setMember")
      end
    elseif reg then
      out("setRegister", registers[reg])
      if not sub then
        out("decrement")
      else
        out("increment")
      end
    else
      out("setVariable")
    end
    if var or new or delete then
      emiterror("Syntax error", source)
    end
  else
    if member then
      outr(str)
      if delete then
        if prop then
          emiterror("warning, cannot delete a property", source)
        end
        out("delete")
      elseif prop then
        out("getProperty")
      else
        out("getMember")
      end
    elseif delete then
      outr(str)
      if var then
        emiterror("Syntax error", source)
      end
      out("delete2")
    elseif var then
      if not reg then
        outr(str)
        out("var")
      end
      void = 1
    elseif reg then
      pout(registers[reg])
    else
      outr(str)
      out("getVariable")
    end
    if new then
      emiterror("Syntax error", source)
    end
  end
  return token, void
end
local term_ops = {
  ["instanceof"] = "instanceOf",
  ["*"] = "multiply",
  ["/"] = "divide",
  ["%"] = "modulo"
}
function process_term(source, token)
  local void
  token, void = process_primary(source, token)
  while term_ops[token] do
    local op = term_ops[token]
    sure(void, source, token)
    token = gettoken(source)
    token = sure(process_primary, source, token)
    out(op)
  end
  return token, void
end
local subexp_ops = {
  ["=="] = "equals",
  ["==="] = "strictEquals",
  ["!="] = {"equals", "not"},
  ["!=="] = {
    "strictEquals",
    "not"
  },
  ["+"] = "add",
  ["-"] = "subtract",
  ["<"] = "lessThan",
  [">"] = "greaterThan",
  [">="] = {"lessThan", "not"},
  ["<="] = {
    "greaterThan",
    "not"
  },
  ["add"] = "concat",
  ["&"] = "bitwiseAnd",
  ["|"] = "bitwiseOr",
  ["^"] = "bitwiseXor",
  ["<<"] = "shiftLeft",
  ["<<<"] = "shiftLeft2",
  [">>"] = "shiftRight",
  [">>>"] = "shiftRight2"
}
function process_subexpression(source, token)
  local void
  token, void = process_term(source, token)
  while subexp_ops[token] do
    local op = subexp_ops[token]
    sure(void, source, token)
    token = gettoken(source)
    if op == "add" or op == "subtract" then
      token = sure(process_term, source, token)
    else
      token = sure(process_subexpression, source, token)
    end
    if type(op) == "table" then
      local i, n
      n = table.getn(op)
      for i = 1, n do
        out(op[i])
      end
    else
      out(op)
    end
  end
  return token, void
end
function process_expression(source, token, acceptvoid)
  local void
  token, void = process_subexpression(source, token)
  while true do
    if token == "?" then
      sure(void, source, token)
      local labelTrue = new_label()
      local labelFalse
      out("branchIfTrue", labelTrue)
      outindent(1)
      pushout()
      token = gettoken(source)
      token = process_expression(source, token)
      local str = popout()
      if token ~= ":" then
        emiterror("':' expected", source)
        return token
      end
      token = gettoken(source)
      token = process_expression(source, token)
      labelFalse = new_label()
      out("branch", labelFalse)
      outindent(-1)
      out(labelTrue .. ":")
      outindent(1)
      outr(str)
      outindent(-1)
      out(labelFalse .. ":")
    elseif token == "&&" then
      sure(void, source, token)
      out("dup")
      out("not")
      local label = new_label()
      out("branchIfTrue", label)
      out("pop")
      token = gettoken(source)
      token = sure(process_subexpression, source, token)
      out(label .. ":")
    elseif token == "||" then
      sure(void, source, token)
      out("dup")
      local label = new_label()
      out("branchIfTrue", label)
      out("pop")
      token = gettoken(source)
      token = process_expression(source, token)
      out(label .. ":")
    else
      break
    end
  end
  if not void or acceptvoid then
    return token, void
  else
    sure(void, source, token)
    return token
  end
end
function process_block(source, token, gatherConstants)
  local oc = constants
  local clipinit
  if gatherConstants then
    constants = {}
    pushout()
  end
  if token == "{" then
    token = gettoken(source)
    while token and token ~= "}" do
      if token == "#initclip" then
        pushout()
        token = gettoken(source)
      end
      if token == "#endinitclip" then
        local init = popout()
        if curMovieClip then
          curMovieClip.init = init
          clipinit = 1
        else
          emiterror("#initclip/#endiniclip directive outside of a movie clip", source)
        end
        token = gettoken(source)
      end
      token = process_block(source, token)
    end
    token = gettoken(source)
  else
    token = processstatement(source, token)
  end
  if gatherConstants then
    local b = popout()
    local i, v, str
    for i, v in pairs(constants) do
      if v > 1 then
        if str then
          str = str .. ", " .. i
        else
          str = i
        end
      end
    end
    if str then
      if clipinit then
        table.insert(curMovieClip.init, 1, {
          indent = outcurindent,
          opcode = "constants",
          argument = str
        })
      else
        out("constants", str)
      end
    end
    outr(b)
  end
  constants = oc
  return token
end
clipsOrder = {}
function process_movie(source, token)
  if source.tokentype ~= "'" then
    emiterror("String expected", source)
    return token
  end
  movieClips = {}
  out("movie", token .. " compressed")
  outindent(1)
  token = gettoken(source)
  token = process_block(source, token)
  if #clipsOrder > 0 then
    local i, n
    n = table.getn(clipsOrder)
    for i = 1, n do
      local id = clipsOrder[i]
      local clip = movieClips[id]
      if clip and clip.init then
        out("initMovieClip", clip.num)
        outr(clip.init)
        out("end")
      end
    end
  else
    local i, n
    n = table.getn(movieClips)
    for i = 1, n do
      local clip = movieClips[i]
      if clip.init then
        out("initMovieClip", clip.num)
        outr(clip.init)
        out("end")
      end
    end
  end
  outindent(-1)
  out("end")
  return token
end
function process_instance(source, token)
  if source.tokentype ~= "word" then
    emiterror("Instance name expected", source)
    return token
  end
  local name = token
  if name ~= "of" then
    token = gettoken(source)
    if token ~= "of" then
      emiterror("'of' expected", source)
      return token
    end
  end
  token = gettoken(source)
  if token ~= "movieClip" then
    emiterror("'movieClip' expected", source)
    return token
  end
  token = gettoken(source)
  if source.tokentype ~= "number" then
    emiterror("Instance name expected", source)
    return token
  end
  local num = token
  token = gettoken(source)
  if name == "of" then
    outf("placeMovieClip", "%s", num)
  else
    outf("placeMovieClip", "%s as %s", num, name)
  end
  outindent(1)
  local export
  if source.tokentype == "word" then
    export = token
    token = gettoken(source)
  end
  token = process_block(source, token)
  outindent(-1)
  out("end")
  return token
end
function process_keyPress(source, token)
  return "keyPress _ENTER"
end
onconvert = {
  release = "overDownToOverUp",
  rollOver = "idleToOverUp",
  rollOut = "overUpToIdle",
  press = "overUpToOverDown",
  releaseOutside = "outDownToIdle",
  keyPress = {op = "keyPress", process = process_keyPress}
}
function process_on(source, token)
  if source.tokentype ~= "(" then
    emiterror("'(' expected", source)
    return token
  end
  token = gettoken(source)
  local what = onconvert[token]
  if not what then
    emiterror("Unknown event name", source)
    return token
  end
  token = gettoken(source)
  while token == "," do
    token = gettoken(source)
    local what2 = onconvert[token]
    if not what2 then
      emiterror("Unknown event name", source)
      return token
    end
    if type(what2) == "table" then
      what2 = what2.process(source, gettoken(source))
    end
    what = what .. "," .. what2
    token = gettoken(source)
  end
  if source.tokentype ~= ")" then
    emiterror("')' expected", source)
    return token
  end
  out("on", what)
  outindent(1)
  token = gettoken(source)
  token = process_block(source, token, 1)
  outindent(-1)
  out("end")
  return token
end
onClipEventconvert = {
  load = "load",
  initialize = "initialize",
  enterFrame = "enterFrame",
  data = "data"
}
function process_onClipEvent(source, token)
  if source.tokentype ~= "(" then
    emiterror("'(' expected", source)
    return token
  end
  token = gettoken(source)
  local what = onClipEventconvert[token]
  if not what then
    emiterror("Unknown clip event name", source)
    return token
  end
  token = gettoken(source)
  while token == "," do
    token = gettoken(source)
    local what2 = onClipEventconvert[token]
    if not what2 then
      emiterror("Unknown clip event name", source)
      return token
    end
    what = what .. "," .. what2
    token = gettoken(source)
  end
  if source.tokentype ~= ")" then
    emiterror("')' expected", source)
    return token
  end
  out("onClipEvent", what)
  outindent(1)
  token = gettoken(source)
  token = process_block(source, token, 1)
  outindent(-1)
  out("end")
  return token
end
function process_if(source, token)
  token = process_expression(source, token)
  local labelTrue, labelFalse
  if token == "goto" or token == "break" then
    local label
    if token == "goto" then
      label = "_" .. gettoken(source)
    else
      if not breaklabel then
        emiterror("Break outside a loop or switch", source)
      end
      label = breaklabel or ""
    end
    out("branchIfTrue", label)
    token = gettoken(source)
    if token == ";" then
      token = gettoken(source)
    end
  else
    outindent(1)
    labelTrue = new_label()
    out("not")
    out("branchIfTrue", labelTrue)
    token = process_block(source, token)
    if token == "else" then
      labelFalse = new_label()
      out("branch", labelFalse)
    end
    outindent(-1)
    out(labelTrue .. ":")
  end
  if token == "else" then
    outindent(1)
    token = gettoken(source)
    token = process_block(source, token)
    outindent(-1)
    if labelFalse then
      out(labelFalse .. ":")
    end
  end
  return token
end
function process_with(source, token, what)
  token = process_expression(source, token)
  if what == "ifFrameLoaded" then
    out("ifFrameLoadedExpr")
  else
    out(what)
  end
  outindent(1)
  token = process_block(source, token)
  outindent(-1)
  out("end")
  return token
end
function process_do(source, token)
  local label = new_label()
  out(label .. ":")
  outindent(1)
  token = process_block(source, token)
  outindent(-1)
  if token ~= "while" then
    emiterror("'while' expected", source)
  else
    token = gettoken(source)
  end
  token = process_expression(source, token)
  out("branchIfTrue", label)
  return token
end
function process_while(source, token)
  local labelFalse = new_label()
  out(labelFalse .. ":")
  outindent(1)
  token = process_expression(source, token)
  local labelTrue = new_label()
  pushbreak(labelTrue)
  out("not")
  out("branchIfTrue", labelTrue)
  token = process_block(source, token)
  out("branch", labelFalse)
  outindent(-1)
  out(labelTrue .. ":")
  popbreak()
  return token
end
function process_for(source, token)
  if token ~= "(" then
    emiterror("'(' expected", source)
    return token
  end
  local var, reg
  token = gettoken(source)
  if token == "var" then
    var = 1
    token = gettoken(source)
    if version > 6 then
      newreg(token)
      reg = registers[token]
    end
  end
  local pos = savepos(source)
  if gettoken(source) == "in" then
    local name = token
    token = gettoken(source)
    token = process_expression(source, token)
    if token ~= ")" then
      emiterror("')' expected", source)
      return token
    end
    out("enumerateValue")
    local labelFalse = new_label()
    out(labelFalse .. ":")
    outindent(1)
    local labelTrue = new_label()
    pushbreak(labelTrue)
    out("setRegister r:0")
    pout("NULL")
    out("equals")
    out("branchIfTrue", labelTrue)
    if not reg then
      pout("'" .. name .. "'")
    end
    pout("r:0")
    if reg then
      out("setRegister", reg)
      out("pop")
    elseif var then
      out("varEquals")
    else
      out("setVariable")
    end
    token = gettoken(source)
    token = process_block(source, token)
    out("branch", labelFalse)
    outindent(-1)
    out(labelTrue .. ":")
    popbreak()
  else
    gotopos(source, pos)
    local void
    token, void = process_expression(source, token, 1)
    if not void then
      out("pop")
    end
    if token ~= ";" then
      emiterror("';' expected", source)
    else
      token = gettoken(source)
    end
    local labelFalse = new_label()
    out(labelFalse .. ":")
    outindent(1)
    local labelTrue = new_label()
    pushbreak(labelTrue)
    if token == ";" then
    else
      token = process_expression(source, token)
      out("not")
      out("branchIfTrue", labelTrue)
    end
    if token ~= ";" then
      emiterror("';' expected", source)
    else
      token = gettoken(source)
    end
    pushout()
    token, void = process_expression(source, token, 1)
    if not void then
      out("pop")
    end
    local str = popout()
    if token ~= ")" then
      emiterror("')' expected", source)
      popbreak()
      return token
    end
    token = gettoken(source)
    token = process_block(source, token)
    outr(str)
    out("branch", labelFalse)
    outindent(-1)
    out(labelTrue .. ":")
    popbreak()
  end
  return token
end
switchstack = {}
function pushswitch()
  table.insert(switchstack, switchlabel)
  switchlabel = {
    cases = {}
  }
end
function popswitch()
  switchlabel = table.remove(switchstack)
end
function process_switch(source, token)
  if token ~= "(" then
    emiterror("'(' expected", source)
    return token
  end
  pushout()
  token = gettoken(source)
  token = process_expression(source, token)
  local str = popout()
  local labelTrue = new_label()
  pushbreak(labelTrue)
  if token ~= ")" then
    emiterror("')' expected", source)
    return token
  end
  pushswitch()
  switchlabel.str = str
  pushout()
  token = gettoken(source)
  token = process_block(source, token)
  local block = popout()
  local i, n
  local t = switchlabel.cases
  n = table.getn(t)
  for i = 1, n do
    local l = t[i]
    if i == 1 then
      outr(switchlabel.str)
      out("setRegister", "r:0")
    else
      pout("r:0")
    end
    outr(l.str)
    out("strictEquals")
    out("branchIfTrue", l.label)
  end
  if switchlabel.default then
    out("branch", switchlabel.default)
  else
    out("branch", labelTrue)
  end
  popswitch()
  outr(block)
  out(labelTrue .. ":")
  popbreak()
  return token
end
function process_case(source, token, what)
  local label = new_label()
  out(label .. ":")
  if what == "default" then
    switchlabel.default = label
  else
    pushout()
    token = process_expression(source, token)
    table.insert(switchlabel.cases, {
      str = popout(),
      label = label
    })
  end
  if token ~= ":" then
    emiterror("':' expected", source)
  else
    token = gettoken(source)
  end
  return token
end
local components = {
  frame = "frame",
  movieClip = "defineMovieClip",
  button = "defineButton"
}
local keywords = {
  ["movie"] = process_movie,
  ["on"] = process_on,
  ["onClipEvent"] = process_onClipEvent,
  ["instance"] = process_instance,
  ["with"] = process_with,
  ["ifFrameLoaded"] = process_with,
  ["if"] = process_if,
  ["do"] = process_do,
  ["while"] = process_while,
  ["for"] = process_for,
  ["switch"] = process_switch,
  ["return"] = function(source, token)
    token = process_expression(source, token)
    out("return")
    return token
  end,
  ["break"] = function(source, token)
    if breaklabel then
      out("branch", breaklabel)
    else
      emiterror("Break outside a loop or switch", source)
    end
    return token
  end,
  ["goto"] = function(source, token)
    out("branch", "_" .. token)
    return gettoken(source)
  end,
  ["case"] = process_case,
  ["default"] = process_case,
  ["function"] = process_function
}
function processstatement(source, token)
  if standalone and components[token] then
    local type = components[token]
    token = gettoken(source)
    if source.tokentype ~= "number" then
      emiterror("Number expected", source)
      return token
    end
    local num = token
    if type == "frame" then
      num = tostring(num - 1)
    end
    token = gettoken(source)
    local export
    if source.tokentype == "word" then
      export = token
      token = gettoken(source)
    end
    out(type, num)
    outindent(1)
    if type == "defineMovieClip" then
      local clip = {num = num}
      table.insert(movieClips, clip)
      movieClips[num] = clip
      curMovieClip = clip
    end
    token = process_block(source, token, type ~= "defineButton")
    if type == "defineMovieClip" then
      curMovieClip = nil
    end
    outindent(-1)
    out("end")
    if export then
      out("exportAssets")
      out(num, "as '" .. export .. "'")
      out("end")
    end
  elseif keywords[token] then
    return keywords[token](source, gettoken(source), token)
  else
    if string.find(token, "__PUSH%d+") == 1 then
      local i, j, reg = string.find(token, "__PUSH(%d+)")
      local void
      token = gettoken(source)
      token, void = process_expression(source, token, 1)
      if void then
        out("push", "UNDEF")
      end
      out("setRegister", "r:" .. format("%d", reg + 0))
      out("pop")
    else
      local void
      local label = token
      local pos
      pos = savepos(source)
      token = gettoken(source)
      if token == ":" then
        out("_" .. label .. ":")
        return gettoken(source)
      else
        token = gotopos(source, pos)
      end
      token, void = process_expression(source, token, 1)
      if not void then
        out("pop")
      end
    end
    if token ~= ";" then
      emiterror("warning ';' or '}' expected", source)
      token = gettoken(source)
    end
    if token == ";" then
      token = gettoken(source)
    end
  end
  return token
end
function processsource(source)
  tokens = {}
  local token = gettoken(source)
  while token do
    token = processstatement(source, token)
  end
end
function loadmodule(name, ns)
  local mname = "mod_" .. name
  local ons = getglobals()
  if ns then
    setglobals(1, ns)
  end
  enter_namespace(mname)
  local table = getglobals()
  local module, error = loadfile(name .. ".lua")
  if module then
    message(format("Module '%s' loaded", name))
    setglobals(module, table)
    module()
    add_options(table.options)
  else
    emiterror(format("Could not load module '%s'", name))
    message(error)
    table = nil
  end
  exit_namespace()
  setglobals(1, ons)
  return table
end
if not standalone then
  local curs = ""
  function prints(s)
    curs = curs .. s
    if string.len(curs) > 80 then
      print()
      pi()
      pr("  ")
    end
  end
  function print(...)
    local i, n
    local arg = {
      ...
    }
    n = getn(arg)
    for i = 1, n do
      if i > 1 then
        curs = curs .. "\t"
      end
      curs = curs .. tostring(arg[i])
    end
    table.insert(resultString, curs)
    curs = ""
  end
else
  function prints(s)
    io.write(s)
  end
end
function flac(f)
  label_id = 0
  hasError = nil
  numError = 0
  if not standalone then
    resultString = {}
  end
  local filename = f
  if not f then
    filename = "stdin"
  end
  message("Reading " .. filename)
  local source = opensource(f, filename)
  if not source then
    return
  end
  message(format("%d lines, %d tokens", source.nline, source.ntoken))
  message("Processing " .. filename)
  processsource(source)
  closesource(source)
  finalout()
  if hasError then
    message(format("%d error(s) while compiling", numError))
    return {}
  else
    message(format("no error while compiling"))
  end
  return resultString
end
function tracemode()
  traceindent = ""
  debug.sethook(function(event)
    if event == "return" then
      traceindent = string.sub(traceindent, 1, -4)
    end
    local name = debug.getinfo(2, "n").name
    message(format("%s%s '%s'", traceindent, event, name))
    if event == "call" then
      traceindent = traceindent .. "   "
    end
  end, "cr")
end
postprocess = {}
function do_postprocess()
  local v
  for _, v in pairs(postprocess) do
    v()
  end
end
function add_postprocess(f)
  table.insert(postprocess, f)
end
outcurindent = ""
outindentstring = "  "
outindentlevel = 0
outhandle = io.stdout
outstack = {}
outtable = {}
function pushout()
  table.insert(outstack, outtable)
  outtable = {}
end
function popout()
  local str = outtable
  outtable = table.remove(outstack)
  return str
end
if standalone then
  function _out(s)
    outhandle:write(s .. "\n")
  end
else
  _out = print
end
strfind = string.find
strsub = string.sub
function unout()
  return table.remove(outtable)
end
function out(op, a)
  local line = {
    indent = outcurindent,
    opcode = op,
    argument = a
  }
  table.insert(outtable, line)
end
function pout(s)
  if constants and strsub(s, 1, 1) == "'" then
    constants[s] = (constants[s] or 0) + 1
  end
  out("push", s)
end
function outf(...)
  local arg = {
    ...
  }
  local op = table.remove(arg, 1)
  local s = format(unpack(arg))
  out(op, s)
end
function poutf(...)
  local s = format(...)
  pout(s)
end
function get_outcurindent()
  return outcurindent
end
function outr(s)
  local i, n
  n = table.getn(s)
  for i = 1, n do
    local line = s[i]
    table.insert(outtable, line)
  end
end
function finalout()
  message("Writing output ...")
  local i, n
  local t = outtable
  local line
  n = table.getn(t)
  line = t[1]
  local nt = {}
  i = 1
  while n >= i do
    i = i + 1
    local n = t[i]
    local op = line.opcode or ""
    local a = line.argument or ""
    local cancel
    if n then
      if op == "not" and n.opcode == "not" then
        i = i + 1
        n = t[i]
        cancel = 1
      end
      if op == "branch" and n.opcode == a .. ":" then
        cancel = 1
      end
    end
    if not cancel then
      table.insert(nt, line)
    end
    line = n
  end
  t = nt
  n = table.getn(t)
  line = t[1]
  i = 1
  while n >= i do
    local op = line.opcode or ""
    local a = line.argument or ""
    local n = t[i + 1]
    while op == "push" and n and n.opcode == "push" do
      a = a .. ", " .. (n.argument or "")
      i = i + 1
      n = t[i + 1]
    end
    _out(line.indent .. op .. " " .. a)
    i = i + 1
    line = n
  end
  outstack = {}
  outtable = {}
end
function outindent(l)
  outindentlevel = outindentlevel + l
  local i
  outcurindent = ""
  for i = 1, outindentlevel do
    outcurindent = outcurindent .. outindentstring
  end
end
function option_list(opt)
  local i, v
  for i, v in pairs(opt) do
    emiterror(i .. " " .. v.help)
  end
end
function option_help()
  print("usage : flac [options] [filenames]")
  option_list(options)
  os.exit()
end
function option_module()
  local name = option_getarg()
  loadmodule(name)
end
function option_compat()
  message("Compatibility mode turned on")
  compat = 1
end
function option_clipsorder()
  local name = option_getarg()
  message("Reading initMovieClip order")
  local h = io.open(name, "r")
  if h then
    local l = h:read("*l")
    while l do
      if strfind(l, "initMovieClip") and not strfind(l, "end") then
        local num = string.sub(l, string.find(l, "%d+"))
        table.insert(clipsOrder, num)
      end
      l = h:read("*l")
    end
    h:close()
  end
end
options = {
  ["-d"] = {
    call = function()
      dbgmode = 1
    end,
    help = "turn debug mode on"
  },
  ["-t"] = {
    call = tracemode,
    help = "turn lua trace mode on"
  },
  ["-t2"] = {
    call = function()
      traceLevel = 2
    end,
    help = "turn lua trace level 2"
  },
  ["--module"] = {
    call = option_module,
    help = "<modulename> load a module"
  },
  ["--compat"] = {
    call = option_compat,
    help = "produce less optimised code but looking more similar to normal code"
  },
  ["--clipsorder"] = {
    call = option_clipsorder,
    help = "read initMovieClip order from a flm file"
  },
  ["--version"] = {
    call = function()
      version = tonumber(option_getarg() or 6)
    end,
    help = "set target flash version"
  },
  ["--help"] = {
    call = option_help,
    help = "display this help message"
  }
}
function add_options(table)
  local i, v
  for i, v in pairs(table) do
    if options[i] then
      emiterror(format("Option '%s' overriden", i))
    end
    options[i] = v
  end
end
function option_getarg()
  local arg = option_args[option_argind]
  option_argind = option_argind + 1
  return arg
end
exit_namespace()
if standalone then
  local name = arg[0]
  if name then
    local i = 0
    local j
    repeat
      j = i
      i = string.find(name, "[/\\]", i + 1)
    until not i
    if j then
      name = string.sub(name, 0, j)
      flac.emiterror(format("Adding path '%s'", name))
      flac.add_path(name)
    end
  end
  flac.option_args = arg
  flac.option_argind = 1
  local filename = {}
  while flac.option_argind <= #flac.option_args do
    local arg = flac.option_getarg()
    if string.sub(arg, 1, 1) == "-" then
      local opt = flac.options[arg]
      if opt then
        if opt.call then
          opt.call()
        end
        if opt.postcall then
          flac.add_postprocess(opt.postcall)
        end
      else
        flac.emiterror(format("Unknown option '%s'\n", arg))
        flac.option_help()
      end
    else
      table.insert(filename, arg)
    end
  end
  if not next(filename) then
    flac.flac()
  else
    local v
    for _, v in pairs(filename) do
      flac.flac(v)
    end
  end
  flac.do_postprocess()
  if hasError then
    os.exit(-1)
  end
end
