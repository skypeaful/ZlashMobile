function dlist_insert(o, ofirst, olast, i, iprev, inext, iowner)
  local f = o[ofirst]
  i[iprev] = nil
  i[inext] = f
  o[ofirst] = i
  if f then
    f[iprev] = i
  else
    o[olast] = i
  end
  i[iowner] = o
end
function dlist_remove(ofirst, olast, i, iprev, inext, iowner)
  local o = i[iowner]
  if not o then
    return
  end
  local p = i[iprev]
  local n = i[inext]
  if p then
    p[inext] = n
  else
    o[ofirst] = n
  end
  if n then
    n[iprev] = p
  else
    o[olast] = p
  end
  i[iowner] = nil
  i[iprev] = nil
  i[inext] = nil
end
function table_sqrdist(a, b)
  local sum = 0
  local i, v
  for i, v in pairs(a) do
    local d = v - b[i]
    sum = sum + d * d
  end
  return sum
end
function table_add(a, b)
  local r = {}
  local i, v
  if type(b) == "table" then
    a, b = b, a
  end
  if type(b) == "table" then
    for i, v in pairs(a) do
      r[i] = v + b[i]
    end
  else
    for i, v in pairs(a) do
      r[i] = v + b
    end
  end
  return r
end
function table_sub(a, b)
  local r = {}
  local i, v
  if type(a) == "table" then
    if type(b) == "table" then
      for i, v in pairs(a) do
        r[i] = v - b[i]
      end
    else
      for i, v in pairs(a) do
        r[i] = v - b
      end
    end
  else
    for i, v in pairs(b) do
      r[i] = a - v
    end
  end
  return r
end
function table_mul(a, b)
  local r = {}
  local i, v
  if type(b) == "table" then
    a, b = b, a
  end
  if type(b) == "table" then
    for i, v in pairs(a) do
      r[i] = v * b[i]
    end
  else
    for i, v in pairs(a) do
      r[i] = v * b
    end
  end
  return r
end
function table_div(a, b)
  local r = {}
  local i, v
  if type(a) == "table" then
    if type(b) == "table" then
      for i, v in pairs(a) do
        r[i] = v / b[i]
      end
    else
      for i, v in pairs(a) do
        r[i] = v / b
      end
    end
  else
    for i, v in pairs(b) do
      r[i] = a / v
    end
  end
  return r
end
function table_minus(a)
  local r, i, v
  if type(a) == "table" then
    r = {}
    for i, v in pairs(a) do
      r[i] = -v
    end
  end
  return r
end
function table_max(a)
  local imax
  if type(a) == "table" and getn(a) > 0 then
    local i, v, max
    imax = 1
    max = a[1]
    for i, v in pairs(a) do
      if v > max then
        imax = i
        max = v
      end
    end
  end
  return imax
end
function table_min(a)
  local imin
  if type(a) == "table" and getn(a) > 0 then
    local i, v, min
    imin = 1
    min = a[1]
    for i, v in pairs(a) do
      if v < min then
        imin = i
        min = v
      end
    end
  end
  return imin
end
function dup(v)
  local t = type(v)
  if t == "table" then
    local tbl = {}
    local i, w
    for i, w in pairs(v) do
      rawset(tbl, i, dup(w))
    end
    if tag(tbl) ~= tag(v) then
      settag(tbl, tag(v))
    end
    return tbl
  else
    return v
  end
end
function type_dump(v, name, indent)
  indent = indent or 0
  local t = type(v)
  local istr = strrep(" ", indent * 2)
  local s = istr
  if type(name) == "string" then
    s = s .. format("[%q]=", name)
  elseif type(name) == "number" then
    s = s .. format("[%d]=", name)
  end
  if t == "number" then
    s = s .. v
  elseif t == "string" then
    s = s .. format("%q", v)
  elseif t == "table" then
    s = s .. "{\n"
    local i, w
    for i, w in pairs(v) do
      s = s .. type_dump(w, i, indent + 1) .. ",\n"
    end
    s = s .. istr .. "}"
  elseif t == "function" then
    s = s .. "nil,\t-- " .. tostring(nil)
  else
    local a = tostring(v)
    if type(a) == "string" then
      s = s .. "nil,\t-- " .. a
    else
      s = s .. "nil,\t-- ???"
    end
  end
  return s
end
function dump(v, name, indent)
  print(type_dump(v, name, indent))
end
function clip_value(v, min, max)
  if min and v < min then
    v = min
  end
  if max and max < v then
    v = max
  end
  return v
end
function printf(...)
  print(format(...))
end
function clearconsole()
  if type(rawprint) == "function" then
    rawprint("\027E")
  end
end
return 1
