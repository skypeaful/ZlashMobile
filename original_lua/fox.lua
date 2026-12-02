FOX_1_6 = true
if not fox then
  local foxlib
  if FOX_1_6 then
    foxlib = "lua5-fox-1.6.so"
  else
    foxlib = "lua5-fox.so"
  end
  print("FOX LIB", foxlib)
  local module, err = loadlib(EXEDIR .. foxlib, "init_lua_fox_State")
  if err then
    print(err)
    return
  else
    module()
  end
end
local i, n
local globals = getfenv()
local newg = {}
for i, v in pairs(globals) do
  if string.find(i, "FX::FX") == 1 then
    newg[string.sub(i, 5)] = v
  end
end
for i, v in pairs(newg) do
  globals[i] = v
end
for i, v in pairs(FX) do
  fox[i] = v
end
reverse_fox = {}
for i, n in pairs(FX) do
  if not string.find(i, "SDL") and not string.find(i, "BLT") and not string.find(i, "FONT") and not string.find(i, "DEF_") and not string.find(i, "STIPPLE_") and not string.find(i, "PRINT_") and not string.find(i, "_ISOC_") and not string.find(i, "ILU?T?_") and not string.find(i, "GL_") and (type(n) == "string" or type(n) == "number") then
    getfenv()[i] = n
    reverse_fox[n] = i
  end
end
fxHandlers = {}
fxCmdHandlers = {}
local count = 0
function FXDefaultCallback(this, sender, event1, event2, d1, d2, d3, d4)
end
function FXCallback(this, sender, event1, event2, d1, d2, d3, d4)
  this = FXObjectAddress(this)
  local f
  f = fxCmdHandlers[this]
  if f then
    f = f[event2]
    if f and f(this, sender, event1, event2, d1, d2, d3, d4) then
      return 1
    end
  end
  f = fxHandlers[this]
  return f and f(this, sender, event1, event2, d1, d2, d3, d4)
end
function FXRemoveCb(obj)
  local addr = FXObjectAddress(obj)
  fxCmdHandlers[addr] = nil
  fxHandlers[addr] = nil
end
function FXAddCb(obj, handler, command)
  local addr = FXObjectAddress(obj)
  if not addr then
    return
  end
  if command then
    local t = fxCmdHandlers[addr]
    if not t then
      t = {}
      fxCmdHandlers[addr] = t
    end
    t[command] = handler
  else
    fxHandlers[addr] = handler
  end
end
function FXRGB(r, g, b)
  if fox.FOX_BIGENDIAN == 1 then
    return (b + g * 256 + r * 65536) * 256
  else
    return r + g * 256 + b * 65536
  end
end
local fxstack = {}
function FXStart(group)
  if fxcur then
    table.insert(fxstack, fxcur)
  end
  fxcur = group
  return group
end
function FXStop()
  fxcur = table.remove(fxstack)
end
function FXSplitter(vertical, reverse, flags, parent)
  local flags = flags or LAYOUT_SIDE_TOP + LAYOUT_FILL_X + LAYOUT_FILL_Y + SPLITTER_TRACKING
  return FXStart(fox.FXSplitter(parent or fxcur, flags + (vertical and SPLITTER_HORIZONTAL) + (reverse and 0)))
end
function FXVertical(flags, s, parent)
  return FXStart(fox.FXVerticalFrame(parent or fxcur, flags or LAYOUT_FILL_X + LAYOUT_FILL_Y + 0 * LAYOUT_RIGHT + 0 * FRAME_SUNKEN, 0, 0, 0, 0, s, s, s, s))
end
function FXHorizontal(flags, s, parent)
  return FXStart(fox.FXHorizontalFrame(parent or fxcur, flags or LAYOUT_FILL_X + 0 * LAYOUT_FILL_Y + 0 * LAYOUT_RIGHT + 0 * FRAME_SUNKEN, 0, 0, 0, 0, s, s, s, s))
end
function FXButton(label, cb, icon, parent, flags)
  local target = fox.FXDataTarget()
  local button = fox.FXButton(parent or fxcur, label, icon, target, SEL_COMMAND, flags or BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK, 0, 0, 0, 0, 4, 4, 2, 2)
  FXAddCb(target, cb, SEL_COMMAND)
  return button
end
function FXCb(cb)
  local target = fox.FXDataTarget()
  FXAddCb(target, cb, SEL_COMMAND)
  return target
end
function FXLoadIcon(fn, type)
  local stream
  if preload then
    stream = fox.FXMemoryStream()
    fn = loadfile(fn)
    if not fn or not stream:open(fox.FXStreamLoad, string.len(fn), fn) then
      stream:delete()
      return
    end
  else
    stream = fox.FXFileStream()
    if not stream:open(fn, fox.FXStreamLoad) then
      stream:delete()
      return
    end
  end
  local icon = fox["FX" .. string.upper(type) .. "Icon"](fxapp)
  icon:loadPixels(stream)
  stream:delete()
  return icon
end
function FXLoadGifIcon(fn)
  return FXLoadIcon(fn, "gif")
end
function FXLoadPngIcon(fn)
  return FXLoadIcon(fn, "png")
end
function FXLoadIcoIcon(fn)
  return FXLoadIcon(fn, "ico")
end
function FXNewId()
  local id = FXApp.ID_LAST
  FXApp.ID_LAST = FXApp.ID_LAST + 1
  return id
end
do return end
function FXChooseFile(question, patterns, mode, init)
  local dialog = fox.FXDialogBox(mainWindow, question or "Pick a file", DECOR_TITLE + DECOR_BORDER + DECOR_RESIZE, 0, 0, 400, 400)
  local fs = fox.FXFileSelector(dialog, nil, nil, LAYOUT_FILL_X + LAYOUT_FILL_Y + mode)
  fs:acceptButton():setTarget(dialog)
  fs:acceptButton():setSelector(FXDialogBox.ID_ACCEPT)
  fs:cancelButton():setTarget(dialog)
  fs:cancelButton():setSelector(FXDialogBox.ID_CANCEL)
  if patterns then
    local i, n
    n = table.getn(patterns)
    for i = 1, n do
      fs:setPatternText(i - 1, patterns[i])
    end
  end
  if init then
    fs:setFilename(init)
  end
  dialog:create()
  local res = dialog:execute()
  local fn
  if res and res ~= 0 then
    fn = fs:getFilename()
  end
  dialog:delete()
  return fn
end
function FXChooseFile(question, patterns, mode, init)
  local pat = ""
  if patterns then
    local i, n
    n = table.getn(patterns)
    for i = 1, n do
      if i > 1 then
        pat = pat .. "\n"
      end
      pat = pat .. patterns[i]
    end
  end
  if mode == FX.SELECTFILE_EXISTING then
    return FXFileDialog.getOpenFilename(mainWindow, fox.FXString(question or "Pick a file"), fox.FXString(init or "./"), fox.FXString(pat), 0)
  else
    return FXFileDialog.getSaveFilename(mainWindow, question or "Pick a file", init or "./", pat, 0)
  end
end
function FXAsk(question, ...)
  local answers = arg
  local dialog = fox.FXDialogBox(mainWindow, "", DECOR_TITLE + DECOR_BORDER)
  local vframe = fox.FXVerticalFrame(dialog, LAYOUT_FILL_Y + LAYOUT_LEFT)
  fox.FXLabel(vframe, question, NULL, LAYOUT_CENTER_X + 0 * LAYOUT_RIGHT + 0 * JUSTIFY_RIGHT + LAYOUT_FILL_ROW)
  local buttons = fox.FXHorizontalFrame(vframe, FRAME_NONE + LAYOUT_FILL_X + PACK_UNIFORM_WIDTH)
  local i
  print(getn(answers))
  for i = 1, getn(answers) do
    local but = fox.FXButton(buttons, answers[i], NULL, dialog, FXDialogBox.ID_ACCEPT + 1 - i, 0 + BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK + LAYOUT_CENTER_X, 0, 0, 0, 0, 32, 32, 2, 2)
    if i == 1 then
      but:setFocus()
    end
  end
  dialog:create()
  local res = dialog:execute()
  dialog:delete()
  return res
end
return 1
