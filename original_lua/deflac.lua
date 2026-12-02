if arg[0] then
  standalone = 1
end
debug = nil
format = string.format
getn = table.getn
ident = ""
identn = 0
function iid(n)
  identn = identn + n
  local i = identn * 2
  if i > 70 then
    i = 70
  end
  ident = string.rep(" ", i)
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
function printf(...)
  print(ident .. string.format(...))
end
function pi()
  prints(ident)
end
function pr(...)
  prints(string.format(...))
end
function dbg(a, ...)
  io.stderr:write(string.format(a .. "\n", ...))
end
transtack = {}
translat = {}
ct = {}
treestack = {}
function pusht(t)
  table.insert(treestack, ct)
  ct = t
end
function popt()
  local t = ct
  ct = table.remove(treestack)
  return t
end
function push(c)
  table.insert(ct.stack, c)
end
function pop(c, nomark)
  if not table.remove(ct.stack) then
    local r = {type = "const", value = "UNDEF"}
  end
  if not nomark then
    r.poped = 1
  end
  return r
end
tempVarId = 0
function newtempvar()
  tempVarId = tempVarId + 1
  return {
    type = "tempVar",
    name = format("temp%d", tempVarId),
    tempid = tempVarId
  }
end
function statement(c)
  c.cp = cp
  table.insert(ct.statements, c)
end
function copystack(s)
  local i, n
  local r = {}
  n = getn(s)
  for i = 1, n do
    table.insert(r, s[i])
  end
  return r
end
function dump_stack(msg)
  if not debug then
    return
  end
  print(msg)
  local i, n
  n = getn(ct.stack)
  for i = 1, n do
    print_op(ct.stack[i])
    print()
  end
end
function r2var(r)
  local i, j, n = string.find(r, "r:(%d+)")
  return "v" .. n
end
function lab2n(r)
  local i, j, n = string.find(r, "label(%d+)")
  return tonumber(n)
end
if standalone then
  code = {}
  local l
  l = io.read("*l")
  local idx = 1
  while l do
    local i, j, r, op
    local par = {}
    local ini, name, regs, iregs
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
          table.insert(par, p)
        end
      end
      if op == "frame" then
        par[1] = tostring(par[1] + 1)
      end
      table.insert(code, {
        op = op,
        par = par,
        name = name,
        ini = ini,
        regs = regs,
        iregs = iregs,
        idx = idx
      })
      idx = idx + 1
    end
    l = io.read("*l")
  end
end
function proc_default(c)
  local i, j, label
  i, j, label = string.find(c.op, "(%w+):")
  if label then
    c.label = label
    proc_label(label)
  else
    statement({type = "unknown", op = c})
  end
end
function proc_ignore(c)
end
function proc_raw(c)
  table.insert(ct.sub, c)
end
function proc_push(c)
  local i, n
  n = table.getn(c.par)
  for i = 1, n do
    local value = c.par[i]
    if string.find(value, "r:%d+") == 1 then
      if not interp_regs then
        push({type = "register", reg = value})
      else
        value = ct.registers[value]
        if value then
          push(value)
        else
          push({type = "const", value = "NULL"})
        end
      end
    else
      push({type = "const", value = value})
    end
  end
end
function proc_1_1(c)
  local p = pop()
  local s
  if ct.statements[1] then
    s = ct.statements[getn(ct.statements)]
  end
  if s and c.op == "getVariable" and s.type == "2_0" and s.op.op == "setVariable" and s[1].type == "1_1" and (s[1].op.op == "increment" or s[1].op.op == "decrement") and cmp_op(p, s[2]) then
    table.remove(ct.statements)
    push({
      ["type"] = "1_1",
      ["op"] = {
        op = "pre" .. s[1].op.op
      },
      [1] = p
    })
  else
    push({
      ["type"] = "1_1",
      ["op"] = c,
      [1] = p
    })
  end
end
function proc_0_0(c)
  statement({type = "0_0", op = c})
end
function proc_0_1(c)
  push({type = "0_0", op = c})
end
function proc_1_0(c)
  local p = pop()
  statement({
    ["type"] = "1_0",
    ["op"] = c,
    [1] = p
  })
end
function proc_2_0(c)
  local p = pop()
  local p2 = pop()
  local s
  if ct.stack[1] then
    s = ct.stack[getn(ct.stack)]
  end
  if s and c.op == "setVariable" and p.type == "1_1" and s.type == "1_1" and s.op.op == "getVariable" and (p.op.op == "increment" or p.op.op == "decrement") and cmp_op(p[1], s) and cmp_op(p2, s[1]) then
    pop()
    push({
      ["type"] = "1_1",
      ["op"] = {
        op = "post" .. p.op.op
      },
      [1] = p2
    })
  else
    if c.op == "getURL2" then
      if c.par[1] >= 128 then
        c.op = "loadVariables"
      elseif math.fmod(c.par[1], 128) >= 64 then
        c.op = "loadMovie"
      end
      if math.fmod(c.par[1], 4) == 2 then
        c.method = "POST"
      end
      if math.fmod(c.par[1], 4) == 1 then
        c.method = "GET"
      end
    end
    statement({
      ["type"] = "2_0",
      ["op"] = c,
      [1] = p,
      [2] = p2
    })
  end
end
function proc_3_0(c)
  local p = pop()
  local p2 = pop()
  local p3 = pop()
  local s
  if ct.stack[1] then
    s = ct.stack[getn(ct.stack)]
  end
  if s and c.op == "setMember" and p.type == "1_1" and s.type == "2_1" and s.op.op == "getMember" and (p.op.op == "increment" or p.op.op == "decrement") and cmp_op(p[1], s) and cmp_op(p2, s[1]) and cmp_op(p3, s[2]) then
    pop()
    push({
      ["type"] = "2_1",
      ["op"] = {
        op = "post" .. p.op.op
      },
      [1] = p2,
      [2] = p3
    })
  else
    statement({
      ["type"] = "3_0",
      ["op"] = c,
      [1] = p,
      [2] = p2,
      [3] = p3
    })
  end
end
function proc_2_1(c)
  local p = pop()
  local p2 = pop()
  local s
  if ct.statements[1] then
    s = ct.statements[getn(ct.statements)]
  end
  if s and c.op == "getMember" and s.type == "3_0" and s.op.op == "setMember" and s[1].type == "1_1" and (s[1].op.op == "increment" or s[1].op.op == "decrement") and cmp_op(p, s[2]) and cmp_op(p2, s[3]) then
    table.remove(ct.statements)
    push({
      ["type"] = "2_1",
      ["op"] = {
        op = "pre" .. s[1].op.op
      },
      [1] = p,
      [2] = p2
    })
  else
    push({
      ["type"] = "2_1",
      ["op"] = c,
      [1] = p,
      [2] = p2
    })
  end
end
function proc_3_1(c)
  local p = pop()
  local p2 = pop()
  local p3 = pop()
  push({
    ["type"] = "3_1",
    ["op"] = c,
    [1] = p,
    [2] = p2,
    [3] = p3
  })
end
function proc_getURL(c)
  statement({
    ["type"] = "getURL",
    [1] = c.par[1],
    [2] = c.par[2]
  })
end
function proc_label(label)
  local i, n, n2
  local sstack = {}
  if ct.labels[label] then
    n = getn(ct.stack)
    n2 = ct.labels[label] or n
    if n then
      for i = 1, n do
        local p = ct.stack[i]
        if p.type ~= "pop" then
          statement({
            ["type"] = "push",
            [1] = p,
            ["id"] = i
          })
        end
        sstack[i] = p
      end
      for i = 1, n do
        pop()
      end
    end
  end
  ct.walk[label] = cp
  statement({type = "label", label = label})
  if ct.labels[label] and n2 then
    for i = 1, n2 do
      local c = {
        type = "pop",
        id = i,
        p = sstack[i]
      }
      push(c)
    end
  end
end
function find_label2(i, label)
  local oi = i
  local idx = "adr"
  if standalone then
    idx = "op"
    label = label .. ":"
  end
  while code[i] do
    if code[i][idx] == label then
      return i
    end
    i = i + 1
  end
  i = oi - 1
  while code[i] do
    if code[i][idx] == label then
      return i
    end
    i = i - 1
  end
  dbg("OUCH")
end
function proc_branchIfTrue(c)
  local cond = pop()
  proc_branch(c, cond)
end
function proc_branch(c, cond)
  local label = c.par[1]
  if not standalone then
    label = format("label%d", code.labels[label] or -1)
  end
  local i, n
  local sstack = {}
  n = getn(ct.stack)
  ct.labels[label] = n
  for i = 1, n do
    local p = ct.stack[i]
    if p.type ~= "pop" then
      statement({
        ["type"] = "push",
        [1] = p,
        ["id"] = i
      })
    end
    sstack[i] = p
  end
  for i = 1, n do
    pop()
  end
  statement({
    type = "branch",
    label = label,
    cond = cond
  })
  if 1 or cond then
    for i = 1, n do
      local c = {
        type = "pop",
        id = i,
        p = sstack[i]
      }
      push(c)
    end
  end
end
function proc_initObject(c)
  local np = pop()
  local arg = {}
  local i
  while np.type == "pop" and np.p do
    np = np.p
  end
  np = tonumber(np.value)
  if not np then
    print("ERROR initObject")
    print_bop(c)
    print()
    return
  end
  for i = 1, np do
    table.insert(arg, {
      value = pop(),
      id = pop()
    })
  end
  push({type = "initObject", arg = arg})
end
function proc_callFunction(c)
  local p
  if c.op ~= "initArray" then
    p = pop()
  end
  local np = pop()
  local arg = {}
  local i
  while np.type == "pop" and np.p do
    np = np.p
  end
  np = tonumber(np.value)
  if not np then
    dbg("ERROR callFunction")
    print_bop(c)
    print()
    return
  end
  for i = 1, np do
    table.insert(arg, pop())
  end
  push({
    ["type"] = c.op,
    [1] = p,
    ["arg"] = arg
  })
end
function proc_callMethod(c)
  local p = pop()
  local p2 = pop()
  local np = pop()
  local arg = {}
  local i
  if not np then
    dbg("ERROR callMethod")
    print_bop(c)
    print()
    return
  end
  while np.type == "pop" and np.p do
    np = np.p
  end
  np = tonumber(np.value)
  if not np then
    print("ERROR callMethod np not a number")
    dbg("ERROR callMethod np not a number")
    print_bop(c)
    print()
    return
  end
  for i = 1, np do
    table.insert(arg, pop())
  end
  push({
    ["type"] = c.op,
    [1] = p,
    [2] = p2,
    ["arg"] = arg
  })
end
function proc_dup()
  local c = pop(1)
  push(c)
  push(c)
end
function proc_swap()
  local c1 = pop(1)
  local c2 = pop(1)
  push(c1)
  push(c2)
end
function proc_pop()
  if not ct.stack[1] then
    return
  end
  if ct.stack[getn(ct.stack)].poped then
    pop()
  else
    local p = pop()
    local s
    if ct.stack[1] then
      s = ct.stack[getn(ct.stack)]
    end
    if s and p.type == "register" and p.op and s.type == "register" and p.reg == s.reg and not s.op then
      s.op = "post" .. string.sub(p.op, 4)
    else
      statement(p)
    end
  end
end
function proc_setRegister(c)
  local p = pop()
  local reg = c.par[1]
  if interp_regs then
    push(p)
    ct.registers[c.par[1]] = p
  else
    if p.type == "1_1" and (p.op.op == "increment" or p.op.op == "decrement") and p[1].type == "register" and p[1].reg == reg and not p[1].op then
      push({
        type = "register",
        op = "pre" .. p.op.op,
        reg = reg
      })
    else
      if p.type == "register" and p.reg == reg then
        push(p)
      else
        push({type = "register", reg = reg})
      end
      statement({
        ["type"] = "setRegister",
        ["reg"] = reg,
        [1] = p
      })
    end
    if not ct.registers[reg] and not ct.registers["R" .. reg] then
      ct.registers["R" .. reg] = 1
      table.insert(ct.registers.func.statements, 1, {
        type = "setRegister",
        reg = reg
      })
    end
  end
end
function proc_block(t)
  local oct = ct
  t.nwith = 0
  if t.op == "with" then
    t.registers = ct.registers
    t[1] = pop()
  elseif t.op == "setTarget" and not t.par[1] then
    return
  elseif t.op == "setTargetExpr" then
    t[1] = pop()
  elseif t.op == "ifFrameLoadedExpr" then
    t.registers = ct.registers
    t[1] = pop()
  elseif t.op == "ifFrameLoaded" then
    t.registers = ct.registers
    t[1] = {
      type = "const",
      value = t.par[1]
    }
  else
    t.registers = {func = t}
  end
  t.labels = {}
  t.sub = {}
  t.stack = {}
  t.statements = {}
  t.walk = {}
  t.towalk = {}
  t.assets = oct.assets or {}
  pusht(t)
  if t.op == "function2" then
    if debug then
      pr("FUNCTION")
      print_bop(t)
      print()
    end
    local i, n
    n = getn(t.par)
    for i = 1, n do
      if t.regs[i] then
        if interp_regs then
          ct.registers[t.regs[i]] = {
            ["type"] = "1_1",
            ["op"] = {
              op = "getVariable"
            },
            [1] = {
              type = "const",
              value = "'" .. t.par[i] .. "'"
            }
          }
        else
          ct.registers[t.regs[i]] = t.par[i]
        end
      end
    end
    n = getn(t.ini)
    for i = 1, n do
      if interp_regs then
        ct.registers[t.iregs[i]] = {
          ["type"] = "1_1",
          ["op"] = {
            op = "getVariable"
          },
          [1] = {
            type = "const",
            value = "'" .. t.ini[i] .. "'"
          }
        }
      else
        ct.registers[t.iregs[i]] = t.ini[i]
      end
    end
  end
  local unreachable
  while cp <= cn do
    if setprogress then
      setprogress(cp, cn * 2)
    end
    if not standalone and code.labels[code[cp].adr] then
      if unreachable then
        if code.labels[unreachable.par[1]] ~= code.labels[code[cp].adr] then
          proc_branch(unreachable)
        end
        unreachable = nil
      end
      proc_label(format("label%d", code.labels[code[cp].adr]))
    end
    local op = code[cp].op
    if ct.nwith > 0 and op == "end" then
      op = "endwith"
    end
    if op == "end" then
      while ct.stack[1] do
        proc_pop()
      end
      if t.op == "with" and 1 < cp and string.find(code[cp - 1].op, "label%d+:") == 1 then
        local old = code[cp]
        code[cp] = code[cp - 1]
        code[cp - 1] = old
      else
        cp = cp + 1
      end
      local r = popt()
      if t.op == "function" or t.op == "function2" or t.op == "setTarget" then
        if t.op == "setTarget" or t.name ~= "" then
          statement({type = "tree", tree = r})
        else
          push({type = "tree", tree = r})
        end
      else
        if not ct.sub then
          return
        end
        table.insert(ct.sub, r)
      end
      if debug then
        print_tree(r)
      end
      return
    end
    if debug then
      local i, j
      local t = code[cp]
      j = string.format("'%s' --> ", t.op or "")
      for i = 1, table.getn(t.par) do
        j = j .. string.format("'%s', ", t.par[i] or "")
      end
      printf("%s", j)
    end
    if t.op == "exportAssets" then
      oct.assets[op] = string.sub(code[cp].par[2], 2, -2)
      cp = cp + 1
    else
      local f = tf[op]
      f = f or tf.default
      local c = code[cp]
      cp = cp + 1
      if op == "branch" then
        unreachable = c
      end
      if not unreachable or f == proc_default or f == proc_label then
        f(c)
      end
    end
  end
  dbg("Missing 'end'")
end
function proc_with(c)
  local p = pop()
  ct.nwith = ct.nwith + 1
  statement({
    ["type"] = "with",
    [1] = p
  })
end
function proc_endwith(c)
  ct.nwith = ct.nwith - 1
  statement({type = "endwith"})
end
tf = {
  ["movie"] = proc_block,
  ["frame"] = proc_block,
  ["on"] = proc_block,
  ["defineButton"] = proc_block,
  ["placeMovieClip"] = proc_block,
  ["onClipEvent"] = proc_block,
  ["with"] = proc_with,
  ["endwith"] = proc_endwith,
  ["gotoLabel"] = proc_0_0,
  ["gotoExpression"] = proc_1_0,
  ["gotoFrame"] = proc_0_0,
  ["setTarget"] = proc_0_0,
  ["setTargetExpr"] = proc_1_0,
  ["function"] = proc_block,
  ["function2"] = proc_block,
  ["ifFrameLoaded"] = proc_block,
  ["ifFrameLoadedExpr"] = proc_block,
  ["exportAssets"] = proc_block,
  ["defineMovieClip"] = proc_block,
  ["constants"] = proc_ignore,
  ["default"] = proc_default,
  ["push"] = proc_push,
  ["not"] = proc_1_1,
  ["getVariable"] = proc_1_1,
  ["toNumber"] = proc_1_1,
  ["toString"] = proc_1_1,
  ["getURL"] = proc_getURL,
  ["getURL2"] = proc_2_0,
  ["loadMovie"] = proc_2_0,
  ["typeof"] = proc_1_1,
  ["int"] = proc_1_1,
  ["trace"] = proc_1_0,
  ["delete"] = proc_2_1,
  ["delete2"] = proc_1_1,
  ["strictEquals"] = proc_2_1,
  ["getMember"] = proc_2_1,
  ["and"] = proc_2_1,
  ["or"] = proc_2_1,
  ["concat"] = proc_2_1,
  ["add"] = proc_2_1,
  ["oldAdd"] = proc_2_1,
  ["subtract"] = proc_2_1,
  ["modulo"] = proc_2_1,
  ["divide"] = proc_2_1,
  ["multiply"] = proc_2_1,
  ["lessThan"] = proc_2_1,
  ["greaterThan"] = proc_2_1,
  ["equals"] = proc_2_1,
  ["stringEq"] = proc_2_1,
  ["varEquals"] = proc_2_0,
  ["setVariable"] = proc_2_0,
  ["setMember"] = proc_3_0,
  ["branchIfTrue"] = proc_branchIfTrue,
  ["branch"] = proc_branch,
  ["callFunction"] = proc_callFunction,
  ["callMethod"] = proc_callMethod,
  ["newMethod"] = proc_callMethod,
  ["new"] = proc_callFunction,
  ["initArray"] = proc_callFunction,
  ["initObject"] = proc_initObject,
  ["increment"] = proc_1_1,
  ["decrement"] = proc_1_1,
  ["return"] = proc_1_0,
  ["dup"] = proc_dup,
  ["swap"] = proc_swap,
  ["pop"] = proc_pop,
  ["stop"] = proc_0_0,
  ["nextFrame"] = proc_0_0,
  ["prevFrame"] = proc_0_0,
  ["getTimer"] = proc_0_1,
  ["random"] = proc_1_1,
  ["play"] = proc_0_0,
  ["gotoFrame"] = proc_0_0,
  ["setRegister"] = proc_setRegister,
  ["stopSounds"] = proc_0_0,
  ["enumerateValue"] = proc_1_1,
  ["var"] = proc_1_0,
  ["loadVariablesNum"] = proc_2_0,
  ["setProperty"] = proc_3_0,
  ["getProperty"] = proc_2_1,
  ["instanceOf"] = proc_2_1,
  ["bitwiseAnd"] = proc_2_1,
  ["bitwiseOr"] = proc_2_1,
  ["bitwiseXor"] = proc_2_1,
  ["removeClip"] = proc_1_0,
  ["substring"] = proc_3_1,
  ["stringLength"] = proc_1_1,
  ["duplicateClip"] = proc_3_0,
  ["callFrame"] = proc_1_0,
  ["shiftRight"] = proc_2_1,
  ["shiftRight2"] = proc_2_1,
  ["shiftLeft"] = proc_2_1,
  ["shiftLeft2"] = proc_2_1,
  ["cast"] = proc_2_1,
  ["extends"] = proc_2_0,
  ["implements"] = proc_3_0,
  ["chr"] = proc_1_1
}
properties = {
  ["X_PROPERTY"] = "_x",
  ["Y_PROPERTY"] = "_y",
  ["XSCALE_PROPERTY"] = "_xscale",
  ["YSCALE_PROPERTY"] = "_yscale",
  ["CURRENTFRAME_PROPERTY"] = "_currentFrame",
  ["TOTALFRAMES_PROPERTY"] = "_totalFrames",
  ["ALPHA_PROPERTY"] = "_alpha",
  ["VISIBLE_PROPERTY"] = "_visible",
  ["WIDTH_PROPERTY"] = "_width",
  ["HEIGHT_PROPERTY"] = "_height",
  ["ROTATION_PROPERTY"] = "_rotation",
  ["TARGET_PROPERTY"] = "_target",
  ["FRAMESLOADED_PROPERTY"] = "_framesLoaded",
  ["NAME_PROPERTY"] = "_name",
  ["DROPTARGET_PROPERTY"] = "_dropTarget",
  ["URL_PROPERTY"] = "_url",
  ["HIGHQUALITY_PROPERTY"] = "_highQuality",
  ["FOCUSRECT_PROPERTY"] = "_focusRect",
  ["SOUNDBUFTIME_PROPERTY"] = "_soundBufTime",
  ["QUALITY_PROPERTY"] = "_quality",
  ["XMOUSE_PROPERTY"] = "_xmouse",
  ["YMOUSE_PROPERTY"] = "_ymouse",
  [0] = "_x",
  [1] = "_y",
  [2] = "_xscale",
  [3] = "_yscale",
  [4] = "_currentFrame",
  [5] = "_totalFrames",
  [6] = "_alpha",
  [7] = "_visible",
  [8] = "_width",
  [9] = "_height",
  [10] = "_rotation",
  [11] = "_target",
  [12] = "_framesLoaded",
  [13] = "_name",
  [14] = "_dropTarget",
  [15] = "_url",
  [16] = "_highQuality",
  [17] = "_focusRect",
  [18] = "_soundBufTime",
  [19] = "_quality",
  [20] = "_xmouse",
  [21] = "_ymouse"
}
function print_bop(t)
  local i, n
  local op = t.op
  if op == "function2" then
    op = "function"
  end
  pr("%s", transfunc[op] or op)
  if op == "setTarget" or op == "function" or op == "on" or op == "onClipEvent" then
    if t.name then
      pr(" %s", t.name)
    end
    pr("(")
  else
    pr(" ")
  end
  if op ~= "ifFrameLoaded" then
    n = table.getn(t.par)
    if op == "movie" then
      t.par[1] = "'test.swf'"
      n = 1
    end
    i = 1
    while n >= i do
      local p = t.par[i]
      if op == "function" or op == "on" or op == "onClipEvent" then
        if i > 1 then
          pr(", ")
        end
      else
        pr(" ")
      end
      if op == "on" or op == "onClipEvent" then
        p = transevent[p] or p
        if p == "keyPress" then
          local key = t.par[i + 1]
          p = format("%s '%s'", p, transkey[key] or key)
          i = i + 1
        end
      end
      pr("%s", p)
      i = i + 1
    end
  end
  if assetable[op] and t.par and t.par[1] and ct.assets[t.par[1]] then
    pr(" %s", ct.assets[t.par[1]])
  end
  if op == "setTarget" or op == "function" or op == "on" or op == "onClipEvent" then
    pr(")")
  end
  if t[1] then
    pr("(")
    print_op(t[1])
    pr(")")
  end
end
transop = {
  ["concat"] = " add ",
  ["equals"] = "==",
  ["stringEq"] = "==",
  ["different"] = "!=",
  ["strictEquals"] = "===",
  ["strictDifferent"] = "!==",
  ["add"] = "+",
  ["subtract"] = "-",
  ["divide"] = "/",
  ["multiply"] = "*",
  ["modulo"] = "%",
  ["not"] = "!",
  ["increment"] = "1 +",
  ["decrement"] = "-1 +",
  ["lessThan"] = "<",
  ["greaterThan"] = ">",
  ["and"] = "&&",
  ["or"] = "||",
  ["bitwiseAnd"] = "&",
  ["bitwiseOr"] = "|",
  ["bitwiseXor"] = "^",
  ["oldAdd"] = "+",
  ["shiftRight"] = ">>",
  ["shiftRight2"] = ">>>",
  ["shiftLeft"] = "<<",
  ["shiftLeft2"] = "<<<"
}
postop = {postincrement = "++", postdecrement = "--"}
preop = {preincrement = "++", predecrement = "--"}
priop = {
  ["||"] = 1,
  ["&&"] = 2,
  ["!"] = 3,
  ["=="] = 4,
  ["!="] = 4,
  ["==="] = 4,
  ["!=="] = 4,
  ["<<"] = 4,
  ["<<<"] = 4,
  [">>"] = 4,
  [">>>"] = 4,
  ["<"] = 4,
  [">"] = 4,
  ["<="] = 4,
  [">="] = 4,
  ["&"] = 4.5,
  ["|"] = 4.5,
  ["^"] = 4.5,
  ["1 +"] = 5,
  ["-1 +"] = 5,
  ["-"] = 5,
  [" add "] = 5,
  ["+"] = 5,
  ["*"] = 6,
  ["/"] = 5.5,
  ["%"] = 6
}
noncomop = {
  ["-"] = 1,
  ["/"] = 1,
  ["%"] = 1
}
invop = {
  ["=="] = "!=",
  ["!="] = "==",
  ["==="] = "!==",
  ["!=="] = "===",
  ["<"] = ">=",
  [">="] = "<",
  [">"] = "<=",
  ["<="] = ">"
}
transfunc = {
  callFrame = "call",
  duplicateClip = "duplicateMovieClip",
  stringLength = "length",
  getURL2 = "getURL",
  toNumber = "Number",
  toString = "String",
  defineMovieClip = "movieClip",
  defineButton = "button",
  placeMovieClip = "instance of movieClip",
  stopSounds = "stopAllSounds",
  delete2 = "delete",
  setTarget = "tellTarget",
  ifFrameLoadedExpr = "ifFrameLoaded",
  instanceOf = "instanceof",
  setTargetExpr = "tellTarget",
  gotoFrame = "gotoAndStop",
  removeClip = "removeMovieClip"
}
internalfunc = {cast = "cast", implements = "implements"}
transevent = {
  overDownToOverUp = "release",
  idleToOverUp = "rollOver",
  overUpToIdle = "rollOut",
  overUpToOverDown = "press",
  outDownToIdle = "releaseOutside"
}
assetable = {defineMovieClip = 1, placeMovieClip = 1}
transkey = {_ENTER = "<Enter>"}
constants = {
  ["UNDEF"] = "undefined",
  ["NULL"] = "null",
  ["TRUE"] = "true",
  ["FALSE"] = "false",
  ["NAN"] = "Number.NAN",
  ["NEGATIVE_INFINITY"] = "Number.NEGATIVE_INFINITY",
  ["POSITIVE_INFINITY"] = "Number.POSITIVE_INFINITY",
  ["0.0"] = "0"
}
function depop(t, force)
  local done = {}
  local function doit(t, force)
    t = t or {type = "const", value = "UNDEF"}
    if done[t] then
      return t
    end
    done[t] = 1
    if not force and pre then
      return t
    end
    if t.type == "pop" and stores and stores[t.id] then
      return doit(stores[t.id])
    else
      return t
    end
  end
  return doit(t, force)
end
function print_idx(t)
  if not t then
    pr("<NULL??>")
    return
  end
  t = depop(t)
  if t.type == "const" and (string.sub(t.value, 1, 1) == "'" or string.sub(t.value, 1, 1) == "\"") then
    local const = string.sub(t.value, 2, -2)
    if not string.find(const, "[^%w_]") then
      pr(".%s", const)
      return
    end
  end
  pr("[")
  print_op(t)
  pr("]")
end
function print_ev(t)
  if not t then
    pr("<NULL??>")
    return
  end
  t = depop(t)
  if t.type == "const" and (string.sub(t.value, 1, 1) == "'" or string.sub(t.value, 1, 1) == "\"") then
    local const = string.sub(t.value, 2, -2)
    if not string.find(const, "[^%w_]") and (not common or not common.builtinfuncs[const] and not common.constant[const] and not common.properties[const]) then
      pr("%s", const)
      return
    end
  end
  pr("eval(")
  print_op(t)
  pr(")")
end
function print_cop(t, new)
  if t.type ~= "const" and (type(t.op) ~= "table" or t.op.op ~= "getVariable" and t.op.op ~= "getMember") and t.type ~= "register" then
    pr("(")
    if new then
      pr("new ")
    end
    print_op(t)
    pr(")")
  else
    if new then
      pr("new ")
    end
    print_op(t)
  end
end
function print_not(t, parent)
  t = depop(t)
  if t.op and type(t.op) == "table" then
    local op = t.op.op
    if t.type == "1_1" and op == "not" then
      print_op(t[1], parent)
      return
    elseif t.type == "2_1" and transop[op] and invop[transop[op]] then
      print_op(t, parent, 1)
      return
    end
  end
  pr("!")
  print_op(t, {
    op = {op = "not"}
  })
end
function cmp_op(a, b)
  if a == b then
    return true
  end
  if a.type == "const" and b.type == "const" then
    return a.value == b.value
  end
  if a.type == "register" and b.type == "register" then
    return a.reg == b.reg and a.op == b.op
  end
  if a.type == "1_1" and b.type == "1_1" and a.op.op == b.op.op then
    return cmp_op(a[1], b[1])
  end
  if a.type == "2_1" and b.type == "2_1" and a.op.op == b.op.op then
    return cmp_op(a[1], b[1]) and cmp_op(a[2], b[2])
  end
end
function print_prop(a, b, c)
  local p
  if a.type == "const" then
    local v = a.value
    if string.len(v) > 1 and string.sub(v, -1, -1) == "f" then
      v = string.sub(v, 1, -2)
    end
    if tonumber(v) then
      p = properties[tonumber(v)]
    else
      p = properties[a.value]
    end
  end
  if nil and (b.type ~= "const" or b.value ~= "''" and b.value ~= "\"\"") then
    if b.type == "const" and (string.sub(b.value, 1, 1) == "'" or string.sub(b.value, 1, 1) == "\"") then
      local s = string.sub(b.value, 2, -2)
      s = string.gsub(s, "[/:]", ".")
      if string.sub(s, 1, 1) == "." then
        s = "_level0" .. s
      end
      pr(s)
    else
      print_op(b)
    end
    pr(".")
  end
  pr(c and "getProperty(")
  print_op(b)
  pr(", ")
  pr(p or "[prop " .. (print_op(a) or "??") .. "]")
  if c then
    pr(", ")
    print_op(c)
  end
  pr(")")
end
opused = {}
nopused = 0
function print_op(t, parent, inv)
  if t and opused[t] then
    pr("<recursive op>")
    dbg("RECURSIVE OP !")
  else
    opused[t] = 1
    local res = _print_op(t, parent, inv)
    opused[t] = nil
    return res
  end
end
function _print_op(t, parent, inv)
  if not t then
    pr("<NULL??>")
    return
  end
  if t.type == "const" then
    pr("%s", constants[t.value] or t.value)
  elseif t.type == "unknown" then
    pr("/* UNKNOWN ")
    print_bop(t.op)
    pr("*/")
  elseif t.type == "label" then
    pr("%s:", t.label)
  elseif t.type == "branch" then
    if t.cond then
      pr("if (")
      print_op(t.cond)
      pr(") ")
    end
    pr("goto %s", t.label)
  elseif t.type == "push" then
    pr("__PUSH%d ", t.id)
    print_op(t[1])
  elseif t.type == "pop" then
    if stores[t.id] then
      print_op(depop(t))
    else
      pr("__POP%d", t.id)
    end
  elseif t.type == "pop2" then
  elseif t.type == "with" then
    pr("with (")
    print_op(t[1])
    print(") {")
    iid(1)
    return 1
  elseif t.type == "endwith" then
    print()
    iid(-1)
    pi()
    print("}")
    return 1
  elseif t.type == "setRegister" then
    if not ct.registers[t.reg] then
      pr("var ")
      ct.registers[t.reg] = r2var(t.reg)
    end
    pr("%s", ct.registers[t.reg])
    if t[1] then
      if t[1].type == "2_1" and transop[t[1].op.op] and t[1][2].type == "register" and t[1][2].reg == t.reg then
        pr(" %s= ", transop[t[1].op.op])
        print_op(t[1][1])
      elseif t[1].type == "1_1" and (t[1].op.op == "increment" or t[1].op.op == "decrement") and t[1][1].type == "register" and t[1][1].reg == t.reg then
        if t[1].op.op == "increment" then
          pr("++")
        else
          pr("--")
        end
      else
        pr(" = ")
        print_op(t[1])
      end
    end
  elseif t.type == "register" then
    local name = ct.registers[t.reg]
    if t.op and preop[t.op] then
      pr(preop[t.op])
    end
    pr(name or "<reg " .. t.reg .. " ?>")
    if t.op and postop[t.op] then
      pr(postop[t.op])
    end
  elseif t.type == "tree" then
    if not pre then
      print_tree(t.tree)
    end
    return
  elseif t.type == "initObject" then
    pr("{")
    local i, n
    n = getn(t.arg)
    for i = n, 1, -1 do
      if i < n then
        pr(", ")
      end
      print_op(t.arg[i].id)
      pr(": ")
      print_op(t.arg[i].value)
    end
    pr("}")
  elseif t.type == "callFunction" or t.type == "new" or t.type == "initArray" then
    if t.type == "new" then
      pr("new ")
    end
    if t.type == "initArray" then
      pr("[")
    else
      print_ev(t[1])
      pr("(")
    end
    local i
    for i = 1, getn(t.arg) do
      if i > 1 then
        pr(", ")
      end
      print_op(t.arg[i])
    end
    if t.type == "initArray" then
      pr("]")
    else
      pr(")")
    end
  elseif t.type == "callMethod" or t.type == "newMethod" then
    print_cop(t[2], t.type == "newMethod")
    print_idx(t[1])
    pr("(")
    local i
    for i = 1, getn(t.arg) do
      if i > 1 then
        pr(", ")
      end
      print_op(t.arg[i])
    end
    pr(")")
  elseif t.type == "tempVar" then
    pr(t.name)
  elseif t.type == "1_1" then
    if t.op.op == "getVariable" then
      print_ev(t[1])
    elseif postop[t.op.op] then
      print_ev(t[1])
      pr(postop[t.op.op])
    elseif preop[t.op.op] then
      pr(preop[t.op.op])
      print_ev(t[1])
    elseif t.op.op == "delete2" then
      pr("delete ")
      print_ev(t[1])
    elseif t.op.op == "not" then
      print_not(t[1], parent)
    elseif transop[t.op.op] then
      local op = transop[t.op.op]
      local needpar
      if parent then
        local pop = transop[parent.op.op] or "<" .. parent.op.op .. ">"
        local prio = priop[op]
        local pprio = priop[pop]
        if not noncomop[pop] or noncomop[op] then
          pprio = pprio - 0.1
        end
        if prio and pprio and prio <= pprio then
          needpar = 1
        end
      end
      if needpar then
        pr("(")
      end
      pr("%s ", op)
      print_op(t[1], t)
      if needpar then
        pr(")")
      end
    else
      pr("%s(", transfunc[t.op.op] or t.op.op)
      print_op(t[1])
      pr(")")
    end
  elseif t.type == "2_1" then
    if preop[t.op.op] then
      pr(preop[t.op.op])
      print_op(t[2])
      print_idx(t[1])
    elseif postop[t.op.op] then
      print_op(t[2])
      print_idx(t[1])
      pr(postop[t.op.op])
    elseif t.op.op == "getMember" then
      print_cop(t[2])
      print_idx(t[1])
    elseif t.op.op == "getProperty" then
      print_prop(t[1], t[2])
    elseif internalfunc[t.op.op] then
      pr(internalfunc[t.op.op])
      pr("(")
      print_op(t[2])
      pr(", ")
      print_op(t[1])
      pr(")")
    elseif t.op.op == "delete" then
      pr("delete ")
      print_op(t[2])
      print_idx(t[1])
    else
      local needpar
      local op = transop[t.op.op] or transfunc[t.op.op] or "<" .. t.op.op .. ">"
      if inv then
        op = invop[op]
      end
      if parent then
        local pop = transop[parent.op.op] or "<" .. parent.op.op .. ">"
        local prio = priop[op]
        local pprio = priop[pop]
        if not noncomop[pop] or noncomop[op] then
          pprio = pprio - 0.1
        end
        if prio and pprio and prio <= pprio then
          needpar = 1
        end
      end
      if needpar then
        pr("(")
      end
      if op ~= "+" and op ~= "-" or t[2].type ~= "const" or t[2].value ~= "0.0" and t[2].value ~= "0" then
        print_op(t[2], t)
      end
      pr(" %s ", op)
      print_op(t[1], {
        op = {op = "modulo"}
      })
      if needpar then
        pr(")")
      end
    end
  elseif t.type == "3_1" then
    if t.op.op ~= "choice" then
      pr(t.op.op)
      pr("(")
      print_op(t[3])
      pr(", ")
      print_op(t[2])
      pr(", ")
      print_op(t[1])
      pr(")")
    else
      pr("((")
      print_op(t[1])
      pr(")? ")
      if t.s1 then
        pr("(" .. t.s1)
      end
      print_op(t[2])
      if t.s1 then
        pr(")")
      end
      pr(" : ")
      if t.s2 then
        pr("(" .. t.s2)
      end
      print_op(t[3])
      if t.s2 then
        pr(")")
      end
      pr(")")
    end
  elseif t.type == "0_0" then
    pr("%s(", transfunc[t.op.op] or t.op.op)
    local i, n
    if t.op.op == "gotoFrame" then
      t.op.par[1] = tostring(t.op.par[1] + 1)
    end
    n = getn(t.op.par)
    for i = 1, n do
      if i > 1 then
        pr(", ")
      end
      pr(t.op.par[i])
    end
    pr(")")
  elseif t.type == "0_1" then
    pr("%s()", transfunc[t.op.op] or t.op.op)
  elseif t.type == "1_0" then
    if t.op.op == "return" then
      pr("return ")
      print_op(t[1])
    elseif t.op.op == "var" then
      pr("var ")
      print_ev(t[1])
    elseif t.op.op == "gotoExpression" then
      if t.op.par[1] == 0 then
        pr("gotoAndStop(")
      else
        pr("gotoAndPlay(")
      end
      print_op(t[1])
      pr(")")
    else
      pr("%s(", transfunc[t.op.op] or t.op.op)
      print_op(t[1])
      pr(")")
    end
  elseif t.type == "2_0" then
    if t.op.op == "setVariable" or t.op.op == "varEquals" then
      if t.op.op == "varEquals" then
        pr("var ")
      end
      if t[1].type == "2_1" and transop[t[1].op.op] and t[1][2].type == "1_1" and t[1][2].op.op == "getVariable" and cmp_op(t[1][2][1], t[2]) then
        print_ev(t[2])
        pr(" %s= ", transop[t[1].op.op])
        print_op(t[1][1])
      elseif t[1].type == "1_1" and (t[1].op.op == "increment" or t[1].op.op == "decrement") and t[1][1].type == "1_1" and t[1][1].op.op == "getVariable" and cmp_op(t[1][1][1], t[2]) then
        print_ev(t[2])
        if t[1].op.op == "increment" then
          pr("++")
        else
          pr("--")
        end
      else
        print_ev(t[2])
        pr(" = ")
        print_op(t[1])
      end
    elseif transop[t.op.op] then
      pr("(void) ")
      print_op(t[1])
      pr(" %s ", transop[t.op.op])
      print_op(t[2])
    else
      pr("%s(", transfunc[t.op.op] or t.op.op)
      print_op(t[2])
      pr(", ")
      print_op(t[1])
      if t.op.method then
        pr(", '" .. t.op.method .. "'")
      end
      pr(")")
    end
  elseif t.type == "3_0" then
    if t.op.op == "setMember" then
      if t[1].type == "2_1" and transop[t[1].op.op] and t[1][2].type == "2_1" and t[1][2].op.op == "getMember" and cmp_op(t[1][2][1], t[2]) and cmp_op(t[1][2][2], t[3]) then
        print_cop(t[3])
        print_idx(t[2])
        pr(" %s= ", transop[t[1].op.op])
        print_op(t[1][1])
      elseif t[1].type == "1_1" and (t[1].op.op == "increment" or t[1].op.op == "decrement") and t[1][1].type == "2_1" and t[1][1].op.op == "getMember" and cmp_op(t[1][1][1], t[2]) and cmp_op(t[1][1][2], t[3]) then
        print_cop(t[3])
        print_idx(t[2])
        if t[1].op.op == "increment" then
          pr("++")
        else
          pr("--")
        end
      else
        print_cop(t[3])
        print_idx(t[2])
        pr(" = ")
        print_op(t[1])
      end
    elseif t.op.op == "setProperty" then
      print_prop(t[2], t[3], t[1])
    elseif transop[t.op.op] then
      pr("(void) ")
      print_op(t[1])
      pr(" ")
      print_op(t[2])
      pr(" %s ", transop[t.op.op] or "<" .. t.op.op .. ">")
      print_op(t[3])
    else
      pr(transfunc[t.op.op] or t.op.op)
      pr("(")
      print_op(t[3])
      pr(", ")
      print_op(t[2])
      pr(", ")
      print_op(t[1])
      pr(")")
    end
  elseif t.type == "getURL" then
    pr("getURL(%s, %s)", t[1], t[2])
  else
    pr("<???>")
  end
end
function print_statement(s)
  if s.type == "register" and not s.op then
    return
  end
  if s.type == "pop2" then
    return
  end
  pi()
  if not print_op(s) then
    print(";")
  end
end
function find_label(statements, label, start, n)
  start = start or 1
  n = n or getn(statements)
  for i = start, n do
    if statements[i].type == "label" and statements[i].label == label then
      return i
    end
  end
end
function find_branch(statements, label, start, n)
  start = start or 1
  n = n or getn(statements)
  for i = n, start, -1 do
    if statements[i].type == "branch" and statements[i].label == label then
      return i
    end
  end
end
function store(s, id, value)
  if not s.stores then
    s.stores = {}
  end
  s.stores[id] = value
end
function lastid(st, start, i)
  while start <= i and (st[i].type == "label" or st[i].type == "branch") do
    i = i - 1
    if st[i].type == "push" then
      return st[i].id
    end
  end
end
function fixop(op)
  op = depop(op)
  explore_op(op, function(p)
    local i, n
    n = getn(op)
    for i = 1, n do
      op[i] = depop(op[i])
    end
  end)
  return op
end
function explore_op(op, cb)
  local done = {}
  local function doit(op, cb)
    if done[op] then
      return
    end
    done[op] = 1
    if type(op) ~= "table" then
      return
    end
    if op.cond then
      doit(op.cond, cb)
    end
    local i, n
    n = getn(op)
    for i = 1, n do
      doit(op[i], cb)
    end
    if op.arg then
      n = getn(op.arg)
      for i = 1, n do
        doit(op.arg[i], cb)
      end
    end
    cb(op)
  end
  doit(op, cb)
end
function branch(t, st, start, stop, pstores, bl, cases, brackets, stori, moved)
  local i
  stores = pstores
  if simple then
    for i = start, stop do
      print_statement(t.statements[i])
    end
    return
  end
  local pos
  if brackets == "(" then
    pos = #resultString
  elseif brackets == "{" then
    print("{")
    iid(1)
  end
  if debug then
    pi()
    print(" >>> branch")
  end
  i = start
  stores = pstores
  while stop >= i do
    local skip
    local s = st[i]
    local ns = st[i + 1]
    if setprogress and s.cp then
      setprogress(cn + s.cp, cn * 2)
    end
    if s.type == "push" then
      if i ~= stop and (not ns or ns.type ~= "branch") and (i ~= stop - 1 or ns.type ~= "label") then
        local used, j, n
        n = getn(st)
        for j = i + 1, n do
          local ns = st[j]
          explore_op(ns, function(op)
            if op.type == "pop" and op.id == s.id then
              used = 1
            end
          end)
          if ns.type == "push" and ns.id == s.id then
            break
          end
        end
        if not used then
          pi()
          print_op(s[1])
          print(";")
        end
      end
      stores[s.id] = fixop(s[1])
      skip = i + 1
    end
    if s.type == "label" then
      if cases and cases[s.label] then
        iid(-1)
        local _, v
        for _, v in pairs(cases[s.label]) do
          pi()
          if v == "default" then
            pr("default")
          else
            pr("case ")
            print_op(v)
          end
          print(":")
        end
        iid(1)
        skip = i + 1
      end
      local l
      l = find_branch(st, s.label, i + 1, stop)
      if l then
        local bl
        if st[l + 1] and st[l + 1].type == "label" then
          bl = st[l + 1].label
        end
        local s1 = st[i + 1]
        local s2 = st[i + 1]
        local wend
        skip = l + 1
        if (s2.type == "setRegister" or s2.type == "2_0" and (s2.op.op == "setVariable" or s2.op.op == "varEquals")) and depop(s2[1]).type == "1_1" and depop(s2[1]).op.op == "enumerateValue" then
          pi()
          pr("for (")
          if s2.type == "setRegister" then
            pr("%s", ct.registers[s2.reg])
          else
            print_ev(s2[2])
          end
          pr(" in ")
          print_op(depop(s2[1])[1])
          pr(") ")
          if bl and st[l + 2] and st[l + 2].type == "branch" and st[l + 2].cond and st[l + 2].label == bl then
            skip = l + 3
          end
          i = i + 3
        elseif st[l].cond then
          wend = st[l].cond
          pi()
          pr("do ")
        elseif s1.type == "branch" and s1.cond and s1.label == bl then
          pi()
          pr("while (")
          print_not(s1.cond)
          pr(") ")
          i = i + 2
        else
          pi()
          pr("for (;;) ")
        end
        branch(t, st, i, l - 1, stores, bl, nil, "{")
        if wend then
          pr(" while (")
          print_op(wend)
          print(");")
        else
          print()
        end
      else
        skip = i + 1
      end
      if skip == i + 1 and labels[s.label] then
        iid(-1)
        pi()
        pr(" %s:", s.label)
        print()
        iid(1)
        labels[s.label] = nil
      end
    end
    local branchDone
    if s.type == "branch" and s.label == bl then
      pi()
      if s.cond then
        pr("if (")
        print_op(s.cond)
        pr(") ")
      end
      print("break;")
      skip = i + 1
      branchDone = true
    elseif s.type == "branch" and s.cond then
      local l = find_label(st, s.label, i + 1, stop)
      if l then
        branchDone = true
        s.cond = fixop(s.cond)
        if s.cond.type == "1_1" and s.cond.op.op == "not" then
          s.cond[1] = depop(s.cond[1])
        end
        local l2
        if st[l - 1].type == "branch" and not st[l - 1].cond then
          l2 = find_label(st, st[l - 1].label, l, stop)
        end
        local function doswitch()
          pi()
          pr("switch (")
          print_op(s.cond[2])
          print(") {")
          iid(1)
          local cases = {}
          while s and s.type == "branch" and s.cond and s.cond.type == "2_1" and (s.cond.op.op == "strictEquals" or s.cond.op.op == "equals") do
            cases[s.label] = cases[s.label] or {}
            table.insert(cases[s.label], s.cond[1])
            i = i + 1
            s = st[i]
          end
          local fl
          local fls = s.label
          if s and s.type == "branch" then
            fl = find_label(st, s.label, i + 1, stop)
            if fl and st[fl - 1].type == "branch" and not st[fl - 1].cond and st[fl - 1].label ~= fls then
              cases[st[fl].label] = cases[st[fl].label] or {}
              table.insert(cases[st[fl].label], "default")
              fls = st[fl - 1].label
              fl = find_label(st, st[fl - 1].label, fl, stop)
            end
          end
          if fl then
            branch(t, st, i + 1, fl, stores, fls, cases)
            skip = fl
          end
          iid(-1)
          pi()
          print("}")
        end
        if l2 then
          local id = lastid(st, l + 1, l2)
          local moved
          if id and not moved then
            local p = stores[id]
            local cond = s.cond
            local p1, p2
            local s1 = branch(t, st, i + 1, l - 2, stores, bl, nil, "(", id)
            p1 = stores[id]
            stores[id] = p
            p1 = depop(p1)
            local s2 = branch(t, st, l, l2, stores, bl, nil, "(", id)
            p2 = stores[id]
            stores[id] = p
            p2 = depop(p2)
            if s1 or s2 then
              local v = newtempvar()
              local i
              s1 = s1 or {}
              s2 = s2 or {}
              pi()
              print("var " .. v.name .. ";")
              pi()
              pr("if (")
              print_not(s.cond)
              print(") {")
              for i = 1, #s1 do
                table.insert(resultString, "  " .. s1[i])
              end
              pi()
              pr("  " .. v.name .. " = ")
              print_op(p1)
              print(";")
              pi()
              print("} else {")
              for i = 1, #s2 do
                table.insert(resultString, "  " .. s2[i])
              end
              pi()
              pr("  " .. v.name .. " = ")
              print_op(p2)
              print(";")
              pi()
              print("}")
              stores[id] = v
            else
              stores[id] = {
                ["type"] = "3_1",
                ["op"] = {op = "choice"},
                [1] = cond,
                [2] = p2,
                [3] = p1
              }
            end
            skip = l2 + 1
          elseif s.type == "branch" and s.cond and s.cond.type == "2_1" and (s.cond.op.op == "strictEquals" or s.cond.op.op == "equals") and ns and ns.type == "branch" and ns.cond and ns.cond.type == "2_1" and ns.cond.op.op == s.cond.op.op then
            doswitch()
          else
            pi()
            pr("if (")
            print_not(s.cond)
            pr(") ")
            branch(t, st, i + 1, l - 2, stores, bl, nil, "{", nil, moved)
            pr(" else ")
            branch(t, st, l, l2, stores, bl, nil, "{", nil, moved)
            print()
            skip = l2 + 1
            if moved then
              skip = skip + 1
            end
          end
        else
          local id = lastid(st, i + 1, l)
          if ns.type == "pop" and id then
            local cond = s.cond
            local p = stores[id]
            local p1
            if ns.type == "pop" then
              i = i + 1
            end
            branch(t, st, i + 1, l, stores, bl, nil, nil, id)
            p1 = stores[id]
            stores[id] = p
            p1 = depop(p1)
            if s.cond == p then
              stores[id] = {
                ["type"] = "2_1",
                ["op"] = {op = "or"},
                [1] = p1,
                [2] = cond
              }
            elseif cond.type == "1_1" and cond.op.op == "not" and cond[1] == p then
              stores[id] = {
                ["type"] = "2_1",
                ["op"] = {op = "and"},
                [1] = p1,
                [2] = p
              }
            else
              stores[id] = {
                ["type"] = "3_1",
                ["op"] = {op = "choice"},
                [1] = cond,
                [2] = p,
                [3] = p1
              }
            end
            skip = l
          elseif s.type == "branch" and s.cond and s.cond.type == "2_1" and (s.cond.op.op == "strictEquals" or s.cond.op.op == "equals") and ns and ns.type == "branch" and ns.cond and ns.cond.type == "2_1" and ns.cond.op.op == s.cond.op.op then
            doswitch()
          else
            pi()
            pr("if (")
            print_not(s.cond)
            pr(") ")
            branch(t, st, i + 1, l, stores, bl, nil, "{")
            print()
            skip = l
          end
        end
      else
        print("// branchIfTrue couldn't find label", s.label)
      end
    end
    if skip then
      i = skip
    else
      if s.type == "branch" then
        labels[s.label] = 1
      end
      print_statement(s)
      i = i + 1
    end
  end
  if moved then
    print_statement(moved)
  end
  if debug then
    pi()
    print(" <<< branch")
  end
  if brackets == "(" then
    local res
    while #resultString ~= pos do
      local s = table.remove(resultString, #resultString)
      if s then
        res = res or {}
        table.insert(res, 1, s)
      end
    end
    return res
  elseif brackets == "{" then
    iid(-1)
    pi()
    pr("}")
  end
end
function print_tree(t)
  local i, n
  if t.op then
    print_bop(t)
  end
  local oct = ct
  ct = t
  local otvid = tempVarId
  tempVarId = 0
  if not pre and t.sub then
    if t.op then
      print(" {")
      iid(1)
    end
    n = table.getn(t.sub)
    for i = 1, n do
      if t.sub[i].op ~= "exportAssets" then
        pi()
        print_tree(t.sub[i])
        print()
      end
    end
    n = table.getn(t.statements)
    local pstores = stores
    if debug then
      print("PRE")
      stores = {}
      for i = 1, n do
        pre = 1
        local stat = t.statements[i]
        print_statement(stat)
        pre = nil
      end
      print("RESULT")
    end
    labels = {}
    branch(t, t.statements, 1, n, {})
    stores = pstores
    if t.op then
      iid(-1)
      pi()
      pr("}")
    end
  end
  tempVarId = otvid
  ct = oct
end
function simplifycode(c, res)
  local labels = c.labels
  local endop, endcp
  local ocp = cp
  local function skip(c)
    while cp <= cn do
      local op = c[cp]
      if op.op == "end" then
        break
      end
      if (tf[op.op] == proc_block or tf[op.op] == proc_with) and (op.op ~= "setTarget" or op.par[1]) then
        cp = cp + 1
        skip(c)
      end
      cp = cp + 1
    end
  end
  for pass = 1, 2 do
    local todo = {ocp}
    local covi = format("covered%d", pass)
    while todo[1] do
      repeat
        cp = table.remove(todo, #todo)
      until not cp or not c[cp][covi]
      if not cp then
        break
      end
      while cp <= cn do
        while pass == 2 and cp < cn and not c[cp].covered1 do
          cp = cp + 1
        end
        local op = c[cp]
        op[covi] = (op[covi] or 0) + 1
        if op.op == "end" then
          endop = op
          endcp = cp
          break
        end
        if pass == 2 then
          table.insert(res, op)
        end
        if pass == 2 and op.op == "return" then
          break
        end
        if (tf[op.op] == proc_block or tf[op.op] == proc_with) and (op.op ~= "setTarget" or op.par[1]) then
          cp = cp + 1
          if pass == 1 then
            skip(c)
          else
            simplifycode(c, res)
          end
        end
        if op.op == "branch" or op.op == "branchIfTrue" then
          dbg("looking label %d", op.par[1])
          local found
          for i = 1, cn do
            if c[i].adr == op.par[1] then
              found = i
              dbg("found label %d", op.par[1])
              if pass == 2 and op.op == "branch" and c[i].covered1 == 1 and not c[i].covered2 and labels.used[op.par[1]] == 1 and (not c[i - 1].covered1 or c[i - 1].op == "branch" or c[i - 1].op == "return") then
                cp = i - 1
                table.remove(res, #res)
                break
              end
              table.insert(todo, i)
              break
            end
          end
          if pass == 1 then
            labels.used[op.par[1]] = (labels.used[op.par[1]] or 0) + 1
          end
          if pass == 1 and found and op.op == "branch" then
            break
          end
        end
        cp = cp + 1
      end
    end
  end
  if endop then
    table.insert(res, endop)
    cp = endcp
  end
end
function deflac(c)
  do return end
  code = {
    labels = c.labels
  }
  c.labels.used = {}
  cp = 1
  cn = table.getn(c)
  simplifycode(c, code)
  for cp = 1, #code do
    dbg("%d\t%d\t%s %s %s", code[cp].adr, code[cp].covered1 or 0, code[cp].op, code[cp].par[1] or "", code[cp].par[2] or "")
  end
  do return end
  code = c
  resultString = {}
  cp = 1
  cn = table.getn(code)
  ident = ""
  identn = 0
  transtack = {}
  translat = {}
  ct = {}
  treestack = {}
  local root = {
    sub = {}
  }
  proc_block(root)
  if standalone then
    root = code[1]
  end
  print_tree(root)
  print()
  return resultString
end
if standalone then
  deflac(code)
end
