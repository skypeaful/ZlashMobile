release = preload
if not release then
  profile = false
  if profile then
    require("profiler")
    profiler.start()
  end
end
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
  if EXEDIR == "" then
    EXEDIR = "./"
  end
end
print("EXEDIR", EXEDIR)
if not preload and OSX then
  EXEDIR = "/Users/Ziggy/Dev/zlash/"
end
local rename = function(n)
  local res = ""
  local i
  n = string.gsub(n, "[.-]", "_")
  i = string.find(n, "[/\\]")
  while i do
    n = string.sub(n, i + 1)
    i = string.find(n, "[/\\]")
  end
  for i = 1, string.len(n) do
    local c = string.byte(n, i)
    if c >= string.byte("a") and c <= string.byte("z") then
      c = string.byte("z") - (c - string.byte("a"))
    end
    if c >= string.byte("A") and c <= string.byte("Z") then
      c = string.byte("Z") - (c - string.byte("A"))
    end
    res = res .. string.char(c)
  end
  return res
end
if preload then
  function dofile(name)
    local f, err = preload(rename(name))
    if type(f) == "function" then
      f()
      return 1
    else
      print(f, err)
    end
  end
  function loadfile(name)
    local f, err = preload(rename(name))
    return f, err
  end
end
dofile(EXEDIR .. "init.lua")
dofile(EXEDIR .. "release.lua")
progname = "Zlash 1.0"
fullprogname = string.format("%s Build #%d", progname, releasenum)
if not dolib("fox") then
  return
end
if not dolib("swfparse") then
  return
end
if not dolib("swf") then
  return
end
if not dolib("actions") then
  return
end
if not dolib("md5") then
  return
end
if not release and not dolib("vm") then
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
common = {}
flac = loadmodule("flac.lua")
deflac = loadmodule("deflac.lua")
recdump = {}
local function dump(obj, indent)
  local i, v
  if indent > 2 or not obj or recdump[obj] then
    return
  end
  recdump[obj] = 1
  local gets = getmetatable(obj)
  if not gets then
    return
  end
  gets = gets.bind_lua_typeinfo
  if not gets then
    return
  end
  print(string.rep("\t", indent), "TYPE", gets.name)
  gets = getfenv()[gets.name .. "__gets"]
  for i, v in pairs(gets) do
    local p = v(obj)
    if type(p) == "string" then
      if string.len(p) < 40 then
        p = format("%q", p)
      else
        p = format("%q ... <%d more bytes>", string.sub(p, 1, 40), string.len(p) - 40)
      end
    end
    print(string.rep("\t", indent), i, p)
    dump(v(obj), indent + 1)
  end
  recdump[obj] = nil
end
function rgb(r, g, b)
  return r + 256 * (g + 256 * b)
end
function redraw(w, this, sender, event1, event2, ev)
  local dc = fox.FXDCWindow(w, ev)
  dc:setForeground(FXRGB(128, 128, 128))
  dc:fillRectangle(0, 0, w:getWidth(), w:getHeight())
  if curFXImage then
    dc:drawImage(curFXImage, 100, 100)
  end
  dc:delete()
end
keywords = {
  ["if"] = 1,
  ["else"] = 1,
  ["while"] = 1,
  ["for"] = 1,
  ["function"] = 1,
  ["return"] = 1,
  ["var"] = 1,
  ["with"] = 1,
  ["class"] = 1,
  ["in"] = 1,
  ["eval"] = 1,
  ["add"] = 1,
  ["this"] = 1,
  ["root"] = 1,
  ["global"] = 1,
  ["true"] = 1,
  ["false"] = 1,
  ["_this"] = 1,
  ["_root"] = 1,
  ["_global"] = 1,
  ["_level0"] = 1
}
if FOX_1_6 then
  function changeStyle(text, pos, len, style)
    text:changeStyle(pos, string.rep(string.char(style), len))
  end
else
  function changeStyle(text, pos, len, style)
    text:changeStyle(pos, len, style)
  end
end
function Colorify(text)
  local text = text or fxSource:getText()
  local len = string.len(text)
  local i, j
  changeStyle(fxSource, 0, string.len(text), 5)
  i = 1
  while true do
    i = string.find(text, "[\"'%w_%+-/*%%%.:]", i)
    if not i then
      break
    end
    local c = string.sub(text, i, i)
    local nc = string.sub(text, i + 1, i + 1)
    if c == "'" or c == "\"" then
      j = i + 1
      while true do
        j = string.find(text, "[\\" .. c .. "]", j)
        if not j then
          return
        end
        if string.sub(text, j, j) == "\\" then
          j = j + 2
        else
          break
        end
      end
      changeStyle(fxSource, i - 1, j - i + 1, 1)
      i = j + 1
    elseif string.find(c, "[%w_]") then
      j = string.find(text, "[^%w_]", i + 1) or len + 1
      c = string.sub(text, i, j - 1)
      if keywords[c] then
        changeStyle(fxSource, i - 1, j - i, 3)
      end
      i = j
    elseif c == "/" and nc == "/" then
      j = string.find(text, "\n", i + 2) or len - 1
      changeStyle(fxSource, i - 1, j - i + 1, 4)
      i = j + 1
    elseif c == "/" and nc == "*" then
      j = string.find(text, "*/", i + 2) or len - 1
      changeStyle(fxSource, i - 1, j - i + 2, 4)
      i = j + 2
    else
      changeStyle(fxSource, i - 1, 1, 2)
      i = i + 1
    end
  end
end
local colorifyTarget = fox.FXDataTarget()
local postoneColorify
FXAddCb(colorifyTarget, function()
  Colorify()
  postoneColorify = nil
end)
function fxSourceCb()
  curEditor = fxSource
  if not postoneColorify then
    postoneColorify = 1
    fxapp:addTimeout(colorifyTarget, SEL_TIMEOUT, 100)
  end
end
function fxDesaCb()
  curEditor = fxDesa
end
tagsTree = {}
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
  return t[1] or ""
end
local isimage = {
  [swfTAGS.defineBitsJpeg] = 1,
  [swfTAGS.defineBitsJpeg2] = 1,
  [swfTAGS.defineBitsJpeg3] = 1,
  [swfTAGS.defineBitsLossless] = 1,
  [swfTAGS.defineBitsLossless2] = 1
}
function DeselectItem()
  if curSelected then
    n = table.getn(curSelected.gui)
    for i = 1, n do
      curSelected.gui[i].deselect(curSelected, curSelected.gui[i])
    end
    curSelected = nil
  end
end
function SelectItem(t)
  if t == curSelected then
    return
  end
  local i, n
  DeselectItem()
  if t then
    n = table.getn(t.gui)
    for i = 1, n do
      t.gui[i].select(t, t.gui[i])
    end
  end
  curSelected = t
end
function UpdateItem(t)
  if not t then
    return
  end
  local i
  local n = table.getn(t.gui)
  for i = 1, n do
    t.gui[i].update(t, t.gui[i])
  end
end
function treeSelect(item, tree)
  return function()
    local item = item
    if not item then
      return
    end
    tree:makeItemVisible(item)
    tree:selectItem(item)
    item = item:getParent()
    while item do
      tree:expandTree(item)
      item = item:getParent()
    end
  end
end
function treeDeselect(item, tree)
  return function()
    tree:deselectItem(item)
  end
end
function treeUpdate(t, item, tree)
  return function()
    item:setText(t:sInfo())
    tree:updateItem(item)
  end
end
function TagsTreeCB(this, sender, event1, event2, a, b, c, d)
  local item = FXObjectAddress(tree:getCurrentItem())
  if item then
    local ttag = tagsTree[item]
    SelectItem(ttag)
  end
end
function ScriptsTreeCB(this, sender, event1, event2, a, b, c, d)
  local item = FXObjectAddress(fxScriptsTree:getCurrentItem())
  if item then
    local ttag = tagsTree[item]
    SelectItem(ttag)
  end
end
local lastProgress, msgProgress
function SetProgress(a, b, msg)
  if not a then
    if progress then
      progress:delete()
      progress = nil
      msgProgress = nil
    end
    return
  end
  if not progress then
    progress = fox.FXProgressDialog(mainWindow, msg or "Decompiling ...", msg or "Decompiling ...")
    progress:create()
    progress:show(fox.PLACEMENT_CURSOR)
    progress:repaint()
    fxapp:flush(1)
    lastProgress = 0
  end
  if msg and progress:getMessage() ~= msgProgress then
    progress:setMessage(msg)
  end
  local diff = a / b - lastProgress
  if diff > -0.01 and diff < 0.01 then
    return
  end
  lastProgress = a / b
  progress:setTotal(b)
  progress:setProgress(a)
  fxapp:runWhileEvents()
  fxapp:flush(1)
end
function InsertTag(t, parent)
  local item = tree:appendItem(parent, t:sInfo(), openIcon, openIcon)
  t.gui = {}
  if t.tag then
    tagsTree[t.tag] = t
  end
  tagsTree[FXObjectAddress(item)] = t
  table.insert(t.gui, {
    select = treeSelect(item, tree),
    deselect = treeDeselect(item, tree),
    update = treeUpdate(t, item, tree)
  })
  if nil and t.image then
    if t.image and not t.fxImage then
      t.fxImage = newFXIcon(fxapp, t.image.pixels, IMAGE_KEEP + IMAGE_DITHER + IMAGE_ALPHACOLOR, t.image.w, t.image.h)
      t.fxImage:create()
    end
    local item = fxScriptsTree:appendItem(imagesItem, t:sInfo(), t.fxImage, t.fxImage)
    tagsTree[FXObjectAddress(item)] = t
    table.insert(t.gui, {
      select = function()
        treeSelect(item, fxScriptsTree)()
        if t.image and not t.fxImage then
          t.fxImage = newFXImage(fxapp, t.image.pixels, IMAGE_KEEP + IMAGE_DITHER, t.image.w, t.image.h)
          t.fxImage:create()
        end
        curFXImage = t.fxImage
        fxDrawer:show()
        fxDrawer:update()
        fxDrawer:getParent():layout()
      end,
      deselect = function()
        treeDeselect(item, fxScriptsTree)()
        curFXImage = nil
        fxDrawer:hide()
      end,
      update = treeUpdate(t, item, fxScriptsTree)
    })
  end
  if t.actions then
    local i, n
    n = table.getn(t.actions)
    for i = 1, n do
      InsertTag(t.actions[i], item)
    end
  end
  if t.bytecode then
    local item = fxScriptsTree:appendItem(scriptsItem, t:sInfo(), openIcon, openIcon)
    tagsTree[FXObjectAddress(item)] = t
    table.insert(t.gui, {
      select = function()
        treeSelect(item, fxScriptsTree)()
        fxSourceGroup:show()
        local progress, setprogress
        if not t.source or not t.desa then
          progress = fox.FXProgressDialog(mainWindow, "Decompiling ...", "Decompiling ...")
          progress:create()
          progress:show(fox.PLACEMENT_CURSOR)
          progress:repaint()
          fxapp:flush(1)
          local last = 0
          function setprogress(a, b)
            local diff = a / b - last
            if diff > -0.01 and diff < 0.01 then
              return
            end
            last = a / b
            progress:setTotal(b)
            progress:setProgress(a)
            fxapp:runWhileEvents()
            fxapp:flush(1)
          end
        end
        if not t.actions then
          if string.byte(t.bytecode, -1) ~= 0 then
            print("Missing 'end' opcode, adding it")
            t.bytecode = t.bytecode .. "\000"
          end
          t.actions = ActionsDesa(t.bytecode)
        end
        fxDesa:show()
        if not t.desa then
          progress:setMessage("Desassembling")
          t.desa = Colapse(ActionsPrint(t.actions, nil, nil, setprogress))
          t.odesa = t.desa
        end
        fxSource:show()
        if not t.source then
          progress:setMessage("Decompiling")
          deflac.setprogress = setprogress
          deflac.debug = fxCompileDebug and fxCompileDebug:getCheck() ~= 0
          t.source = Colapse(deflac.deflac(t.actions))
          t.osource = t.source
        end
        fxSource:setStyledText(t.source, string.len(t.source), 0)
        Colorify(t.source)
        if progress then
          progress:delete()
        end
        fxDesa:setText(t.desa, string.len(t.desa))
      end,
      deselect = function()
        treeDeselect(item, fxScriptsTree)()
        if t.source and fxSource:getText() ~= t.source and (1 or FXAsk("Source modified, keep modifications ?", "Yes", "No") == 1) then
          t.source = fxSource:getText()
        end
        if t.desa and fxDesa:getText() ~= t.desa and (1 or FXAsk("Bytecode source modified, keep modifications ?", "Yes", "No") == 1) then
          t.desa = fxDesa:getText()
        end
        fxSourceGroup:hide()
        fxSource:hide()
        fxDesa:hide()
      end,
      update = treeUpdate(t, item, fxScriptsTree)
    })
  end
  local i, n
  n = table.getn(t)
  for i = 1, n do
    InsertTag(t[i], item)
  end
end
function SaveSWF(filename, tag)
  swfFilename = filename
  if not swf then
    return
  end
  swfSave(swf, filename)
end
function LoadSWF(filename)
  SelectItem()
  swfFilename = filename
  swf = swfLoad(filename)
  if not swf then
    return
  end
  local t = swfDecode(swf.tags)
  tree:clearItems()
  fxScriptsTree:clearItems()
  tagsTree = {}
  local tag = swf.firstTag
  local i, n
  n = table.getn(t)
  for i = 1, n do
    SetProgress(i, n, "Updating GUI ...")
    InsertTag(t[i])
  end
  SetProgress()
  SelectItem(t[1])
  return 1
end
function VisitUrl(url)
  if w32ShellExecute then
    w32ShellExecute("open", url, "")
  elseif OSX then
    os.execute(format("open '%s'", url))
  end
end
function VisitButton(flags, url, ico)
  url = url or "http://www.zlash.com"
  FXButton("Visit " .. url, function()
    VisitUrl(url)
  end, ico, nil, flags or LAYOUT_CENTER_X + LAYOUT_CENTER_Y + FRAME_RAISED + FRAME_THICK)
end
local but
function ShowAbout()
  if not aboutDial then
    aboutDial = fox.FXDialogBox(mainWindow, "About Zlash", DECOR_TITLE + DECOR_BORDER)
    fxcur = aboutDial
    FXVertical()
    zlash_logo = zlash_logo or FXLoadPngIcon(EXEDIR .. "zlash.png")
    fox_logo = fox_logo or FXLoadPngIcon(EXEDIR .. "foxlogo_small.png")
    lua_logo = lua_logo or FXLoadGifIcon(EXEDIR .. "powered-by-64.gif")
    local label = fox.FXLabel(fxcur, "", zlash_logo, LAYOUT_CENTER_X + 0 * LAYOUT_RIGHT + 0 * JUSTIFY_RIGHT + LAYOUT_FILL_ROW)
    label:setBackColor(FXRGB(255, 255, 255))
    fox.FXLabel(fxcur, fullprogname .. " (C) 2005-2008 Vincent Penne", NULL, LAYOUT_CENTER_X + 0 * LAYOUT_RIGHT + 0 * JUSTIFY_RIGHT + LAYOUT_FILL_ROW)
    fox.FXSeparator(fxcur)
    FXStart(fox.FXTabBook(fxcur))
    fox.FXTabItem(fxcur, "Zlash")
    FXVertical(LAYOUT_FILL_X + LAYOUT_FILL_Y + FRAME_GROOVE)
    if setFocus(1) and regKey.fname then
      local options = FXStart(fox.FXMatrix(fxcur, 2, MATRIX_BY_COLUMNS + FRAME_NONE))
      fox.FXLabel(fxcur, "Registered to :", nil, LAYOUT_RIGHT)
      fox.FXLabel(fxcur, format("%s %s (%s)", regKey.fname, regKey.lname, regKey.email))
      fox.FXLabel(fxcur, "Company :", nil, LAYOUT_RIGHT)
      fox.FXLabel(fxcur, regKey.company)
      fox.FXLabel(fxcur, "Product Key :", nil, LAYOUT_RIGHT)
      fox.FXLabel(fxcur, regKey.key)
      FXStop()
    else
      fox.FXLabel(fxcur, [[
Unregistered version, go to
http://www.zlash.com to register]], nil, LAYOUT_CENTER_X)
    end
    FXStop()
    fox.FXTabItem(fxcur, "Components")
    FXVertical(LAYOUT_FILL_X + LAYOUT_FILL_Y + FRAME_GROOVE)
    local options = FXStart(fox.FXMatrix(fxcur, 3, MATRIX_BY_COLUMNS + FRAME_NONE))
    fox.FXLabel(fxcur, "FOX toolkit", nil, LAYOUT_CENTER_Y)
    VisitButton(nil, "http://www.fox-toolkit.org")
    fox.FXLabel(fxcur, "", fox_logo, LAYOUT_CENTER_Y)
    fox.FXLabel(fxcur, "LUA programming language", nil, LAYOUT_CENTER_Y)
    VisitButton(nil, "http://www.lua.org")
    fox.FXLabel(fxcur, "", lua_logo, LAYOUT_CENTER_Y)
    FXStop()
    FXStop()
    FXStop()
    fox.FXSeparator(fxcur)
    FXHorizontal()
    but = fox.FXButton(fxcur, "OK", NULL, aboutDial, FXDialogBox.ID_ACCEPT, BUTTON_INITIAL + BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK + LAYOUT_CENTER_X, 0, 0, 0, 0, 16, 16, 2, 2)
    VisitButton(LAYOUT_RIGHT + FRAME_RAISED + FRAME_THICK)
    FXButton("View License", ShowLicense)
    if not setFocus(1) then
      FXButton("Register", ShowRegister)
    end
    FXStop()
    FXStop()
    aboutDial:create()
  end
  but:setFocus()
  local res = aboutDial:execute()
end
local but, text
function ShowRegister()
  if not registerDialog then
    registerDialog = fox.FXDialogBox(mainWindow, "Register Zlash", DECOR_TITLE + DECOR_BORDER)
    fxcur = registerDialog
    FXVertical()
    FXHorizontal()
    VisitButton()
    FXButton("View license", ShowLicense, nil, nil, LAYOUT_CENTER_X + FRAME_RAISED + FRAME_THICK)
    FXStop()
    fox.FXSeparator(fxcur)
    if setFocus(1) then
      local warn = fox.FXLabel(fxcur, [[
You have already a registration key, 
continue only if you are sure you 
want to change the registration key]], nill, LAYOUT_CENTER_X)
      warn:setTextColor(FXRGB(192, 0, 0))
    end
    fox.FXLabel(fxcur, [[
To obtain a registration key, 
please go to http://www.zlash.com
Then copy && paste the key you will 
receive by email in the text field below.]], NULL, LAYOUT_CENTER_X + 0 * JUSTIFY_LEFT + LAYOUT_FILL_ROW)
    text = fox.FXText(fxcur, nil, nil, LAYOUT_FIX_WIDTH + LAYOUT_FIX_HEIGHT, 0, 0, 300, 100)
    fox.FXSeparator(fxcur)
    local buttons = fox.FXHorizontalFrame(fxcur, FRAME_NONE + LAYOUT_FILL_X + PACK_UNIFORM_WIDTH + LAYOUT_CENTER_X)
    but = fox.FXButton(buttons, "Apply", NULL, registerDialog, FXDialogBox.ID_ACCEPT, BUTTON_INITIAL + BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK + LAYOUT_CENTER_X, 0, 0, 0, 0, 32, 32, 2, 2)
    fox.FXButton(buttons, "Cancel", NULL, registerDialog, FXDialogBox.ID_ACCEPT - 1, BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK + LAYOUT_CENTER_X, 0, 0, 0, 0, 32, 32, 2, 2)
    FXStop()
    registerDialog:create()
  end
  but:setFocus()
  local res = registerDialog:execute()
  if res == 1 then
    local k = text:getText()
    k = string.gsub(k, "[^0-9a-z]", "")
    k = fromhex(k)
    local i, j, fname, lname, email, company, key = string.find(k, "([^\001]*)\001([^\001]*)\001([^\001]*)\001([^\001]*)\001(................................)")
    if key then
      regKey.fname = fname
      regKey.lname = lname
      regKey.email = email
      regKey.company = company
      regKey.key = tohex(key)
      for i, j in pairs(regKey) do
        fxapp:reg():writeStringEntry("registration", i, j)
      end
      if aboutDial then
        fxapp:stopModal(aboutDial)
        aboutDial:delete()
        aboutDial = nil
      end
    else
      FXAsk([[
Something went wrong, please try again. 
Make sure you copy all the text beginning by
'---- START CUT HERE----' and ending by 
'---- STOP CUT HERE ----']], "Ok")
    end
  end
end
local but
function ShowLicense()
  print("ShowLicense called")
  if not licenseDialog then
    licenseDialog = fox.FXDialogBox(mainWindow, "Zlash License", DECOR_TITLE + DECOR_BORDER + DECOR_RESIZE)
    fxcur = licenseDialog
    FXVertical()
    fxcur:resize(500, 400)
    local text = fox.FXText(fxcur, nil, nil, 0 * LAYOUT_FIX_WIDTH + 0 * LAYOUT_FIX_HEIGHT + LAYOUT_FILL_X + LAYOUT_FILL_Y + fox.TEXT_READONLY + fox.TEXT_WORDWRAP, 0, 0, 300, 400)
    local license, f
    if preload then
      license = loadfile(EXEDIR .. "LICENSE.txt")
    else
      f = io.open(EXEDIR .. "LICENSE.txt", "r")
      if f then
        license = f:read("*a")
        f:close()
      end
    end
    text:setText(license)
    FXHorizontal()
    but = fox.FXButton(fxcur, "Ok", NULL, licenseDialog, FXDialogBox.ID_ACCEPT, BUTTON_INITIAL + BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK + LAYOUT_CENTER_X, 0, 0, 0, 0, 32, 32, 2, 2)
    FXStop()
    FXStop()
    licenseDialog:resize(500, 500)
    licenseDialog:create()
  end
  but:setFocus()
  local res = licenseDialog:execute()
end
function OnSetFont(fxSource, browser)
  local fontdlg = fox.FXFontDialog(mainWindow, "Change Font", fox.DECOR_BORDER + fox.DECOR_TITLE)
  local fontdesc = FXFontDesc.FXFontDesc()
  fxSource:getFont():getFontDesc(fontdesc)
  fontdlg:setFontSelection(fontdesc)
  if fontdlg:execute() ~= 0 then
    fontdlg:getFontSelection(fontdesc)
    local font = fox.FXFont(fxapp, fontdesc)
    font:create()
    local oldfont = fxSource:getFont()
    oldfont:delete()
    fxSource:setFont(font)
  end
  fontdesc:delete()
  ListGlyphs(browser)
end
unicodeRanges = {
  {
    hexa("0000"),
    hexa("007F"),
    "Basic Latin"
  },
  {
    hexa("0080"),
    hexa("00FF"),
    "Latin-1 Supplement"
  },
  {
    hexa("0100"),
    hexa("017F"),
    "Latin Extended-A"
  },
  {
    hexa("0180"),
    hexa("024F"),
    "Latin Extended-B"
  },
  {
    hexa("0250"),
    hexa("02AF"),
    "IPA Extensions"
  },
  {
    hexa("02B0"),
    hexa("02FF"),
    "Spacing Modifier Letters"
  },
  {
    hexa("0300"),
    hexa("036F"),
    "Combining Diacritical Marks"
  },
  {
    hexa("0370"),
    hexa("03FF"),
    "Greek and Coptic"
  },
  {
    hexa("0400"),
    hexa("04FF"),
    "Cyrillic"
  },
  {
    hexa("0500"),
    hexa("052F"),
    "Cyrillic Supplementary"
  },
  {
    hexa("0530"),
    hexa("058F"),
    "Armenian"
  },
  {
    hexa("0590"),
    hexa("05FF"),
    "Hebrew"
  },
  {
    hexa("0600"),
    hexa("06FF"),
    "Arabic"
  },
  {
    hexa("0700"),
    hexa("074F"),
    "Syriac"
  },
  {
    hexa("0750"),
    hexa("077F"),
    "Arabic Supplement"
  },
  {
    hexa("0780"),
    hexa("07BF"),
    "Thaana"
  },
  {
    hexa("0900"),
    hexa("097F"),
    "Devanagari"
  },
  {
    hexa("0980"),
    hexa("09FF"),
    "Bengali"
  },
  {
    hexa("0A00"),
    hexa("0A7F"),
    "Gurmukhi"
  },
  {
    hexa("0A80"),
    hexa("0AFF"),
    "Gujarati"
  },
  {
    hexa("0B00"),
    hexa("0B7F"),
    "Oriya"
  },
  {
    hexa("0B80"),
    hexa("0BFF"),
    "Tamil"
  },
  {
    hexa("0C00"),
    hexa("0C7F"),
    "Telugu"
  },
  {
    hexa("0C80"),
    hexa("0CFF"),
    "Kannada"
  },
  {
    hexa("0D00"),
    hexa("0D7F"),
    "Malayalam"
  },
  {
    hexa("0D80"),
    hexa("0DFF"),
    "Sinhala"
  },
  {
    hexa("0E00"),
    hexa("0E7F"),
    "Thai"
  },
  {
    hexa("0E80"),
    hexa("0EFF"),
    "Lao"
  },
  {
    hexa("0F00"),
    hexa("0FFF"),
    "Tibetan"
  },
  {
    hexa("1000"),
    hexa("109F"),
    "Myanmar"
  },
  {
    hexa("10A0"),
    hexa("10FF"),
    "Georgian"
  },
  {
    hexa("1100"),
    hexa("11FF"),
    "Hangul Jamo"
  },
  {
    hexa("1200"),
    hexa("137F"),
    "Ethiopic"
  },
  {
    hexa("1380"),
    hexa("139F"),
    "Ethiopic Supplement"
  },
  {
    hexa("13A0"),
    hexa("13FF"),
    "Cherokee"
  },
  {
    hexa("1400"),
    hexa("167F"),
    "Unified Canadian Aboriginal Syllabics"
  },
  {
    hexa("1680"),
    hexa("169F"),
    "Ogham"
  },
  {
    hexa("16A0"),
    hexa("16FF"),
    "Runic"
  },
  {
    hexa("1700"),
    hexa("171F"),
    "Tagalog"
  },
  {
    hexa("1720"),
    hexa("173F"),
    "Hanunoo"
  },
  {
    hexa("1740"),
    hexa("175F"),
    "Buhid"
  },
  {
    hexa("1760"),
    hexa("177F"),
    "Tagbanwa"
  },
  {
    hexa("1780"),
    hexa("17FF"),
    "Khmer"
  },
  {
    hexa("1800"),
    hexa("18AF"),
    "Mongolian"
  },
  {
    hexa("1900"),
    hexa("194F"),
    "Limbu"
  },
  {
    hexa("1950"),
    hexa("197F"),
    "Tai Le"
  },
  {
    hexa("1980"),
    hexa("19DF"),
    "New Tai Lue"
  },
  {
    hexa("19E0"),
    hexa("19FF"),
    "Khmer Symbols"
  },
  {
    hexa("1A00"),
    hexa("1A1F"),
    "Buginese"
  },
  {
    hexa("1D00"),
    hexa("1D7F"),
    "Phonetic Extensions"
  },
  {
    hexa("1D80"),
    hexa("1DBF"),
    "Phonetic Extensions Supplement"
  },
  {
    hexa("1DC0"),
    hexa("1DFF"),
    "Combining Diacritical Marks Supplement"
  },
  {
    hexa("1E00"),
    hexa("1EFF"),
    "Latin Extended Additional"
  },
  {
    hexa("1F00"),
    hexa("1FFF"),
    "Greek Extended"
  },
  {
    hexa("2000"),
    hexa("206F"),
    "General Punctuation"
  },
  {
    hexa("2070"),
    hexa("209F"),
    "Superscripts and Subscripts"
  },
  {
    hexa("20A0"),
    hexa("20CF"),
    "Currency Symbols"
  },
  {
    hexa("20D0"),
    hexa("20FF"),
    "Combining Diacritical Marks for Symbols"
  },
  {
    hexa("2100"),
    hexa("214F"),
    "Letterlike Symbols"
  },
  {
    hexa("2150"),
    hexa("218F"),
    "Number Forms"
  },
  {
    hexa("2190"),
    hexa("21FF"),
    "Arrows"
  },
  {
    hexa("2200"),
    hexa("22FF"),
    "Mathematical Operators"
  },
  {
    hexa("2300"),
    hexa("23FF"),
    "Miscellaneous Technical"
  },
  {
    hexa("2400"),
    hexa("243F"),
    "Control Pictures"
  },
  {
    hexa("2440"),
    hexa("245F"),
    "Optical Character Recognition"
  },
  {
    hexa("2460"),
    hexa("24FF"),
    "Enclosed Alphanumerics"
  },
  {
    hexa("2500"),
    hexa("257F"),
    "Box Drawing"
  },
  {
    hexa("2580"),
    hexa("259F"),
    "Block Elements"
  },
  {
    hexa("25A0"),
    hexa("25FF"),
    "Geometric Shapes"
  },
  {
    hexa("2600"),
    hexa("26FF"),
    "Miscellaneous Symbols"
  },
  {
    hexa("2700"),
    hexa("27BF"),
    "Dingbats"
  },
  {
    hexa("27C0"),
    hexa("27EF"),
    "Miscellaneous Mathematical Symbols-A"
  },
  {
    hexa("27F0"),
    hexa("27FF"),
    "Supplemental Arrows-A"
  },
  {
    hexa("2800"),
    hexa("28FF"),
    "Braille Patterns"
  },
  {
    hexa("2900"),
    hexa("297F"),
    "Supplemental Arrows-B"
  },
  {
    hexa("2980"),
    hexa("29FF"),
    "Miscellaneous Mathematical Symbols-B"
  },
  {
    hexa("2A00"),
    hexa("2AFF"),
    "Supplemental Mathematical Operators"
  },
  {
    hexa("2B00"),
    hexa("2BFF"),
    "Miscellaneous Symbols and Arrows"
  },
  {
    hexa("2C00"),
    hexa("2C5F"),
    "Glagolitic"
  },
  {
    hexa("2C80"),
    hexa("2CFF"),
    "Coptic"
  },
  {
    hexa("2D00"),
    hexa("2D2F"),
    "Georgian Supplement"
  },
  {
    hexa("2D30"),
    hexa("2D7F"),
    "Tifinagh"
  },
  {
    hexa("2D80"),
    hexa("2DDF"),
    "Ethiopic Extended"
  },
  {
    hexa("2E00"),
    hexa("2E7F"),
    "Supplemental Punctuation"
  },
  {
    hexa("2E80"),
    hexa("2EFF"),
    "CJK Radicals Supplement"
  },
  {
    hexa("2F00"),
    hexa("2FDF"),
    "Kangxi Radicals"
  },
  {
    hexa("2FF0"),
    hexa("2FFF"),
    "Ideographic Description Characters"
  },
  {
    hexa("3000"),
    hexa("303F"),
    "CJK Symbols and Punctuation"
  },
  {
    hexa("3040"),
    hexa("309F"),
    "Hiragana"
  },
  {
    hexa("30A0"),
    hexa("30FF"),
    "Katakana"
  },
  {
    hexa("3100"),
    hexa("312F"),
    "Bopomofo"
  },
  {
    hexa("3130"),
    hexa("318F"),
    "Hangul Compatibility Jamo"
  },
  {
    hexa("3190"),
    hexa("319F"),
    "Kanbun"
  },
  {
    hexa("31A0"),
    hexa("31BF"),
    "Bopomofo Extended"
  },
  {
    hexa("31C0"),
    hexa("31EF"),
    "CJK Strokes"
  },
  {
    hexa("31F0"),
    hexa("31FF"),
    "Katakana Phonetic Extensions"
  },
  {
    hexa("3200"),
    hexa("32FF"),
    "Enclosed CJK Letters and Months"
  },
  {
    hexa("3300"),
    hexa("33FF"),
    "CJK Compatibility"
  },
  {
    hexa("3400"),
    hexa("4DBF"),
    "CJK Unified Ideographs Extension A"
  },
  {
    hexa("4DC0"),
    hexa("4DFF"),
    "Yijing Hexagram Symbols"
  },
  {
    hexa("4E00"),
    hexa("9FFF"),
    "CJK Unified Ideographs"
  },
  {
    hexa("A000"),
    hexa("A48F"),
    "Yi Syllables"
  },
  {
    hexa("A490"),
    hexa("A4CF"),
    "Yi Radicals"
  },
  {
    hexa("A700"),
    hexa("A71F"),
    "Modifier Tone Letters"
  },
  {
    hexa("A800"),
    hexa("A82F"),
    "Syloti Nagri"
  },
  {
    hexa("AC00"),
    hexa("D7AF"),
    "Hangul Syllables"
  },
  {
    hexa("D800"),
    hexa("DB7F"),
    "High Surrogates"
  },
  {
    hexa("DB80"),
    hexa("DBFF"),
    "High Private Use Surrogates"
  },
  {
    hexa("DC00"),
    hexa("DFFF"),
    "Low Surrogates"
  },
  {
    hexa("E000"),
    hexa("F8FF"),
    "Private Use Area"
  },
  {
    hexa("F900"),
    hexa("FAFF"),
    "CJK Compatibility Ideographs"
  },
  {
    hexa("FB00"),
    hexa("FB4F"),
    "Alphabetic Presentation Forms"
  },
  {
    hexa("FB50"),
    hexa("FDFF"),
    "Arabic Presentation Forms-A"
  },
  {
    hexa("FE00"),
    hexa("FE0F"),
    "Variation Selectors"
  },
  {
    hexa("FE10"),
    hexa("FE1F"),
    "Vertical Forms"
  },
  {
    hexa("FE20"),
    hexa("FE2F"),
    "Combining Half Marks"
  },
  {
    hexa("FE30"),
    hexa("FE4F"),
    "CJK Compatibility Forms"
  },
  {
    hexa("FE50"),
    hexa("FE6F"),
    "Small Form Variants"
  },
  {
    hexa("FE70"),
    hexa("FEFF"),
    "Arabic Presentation Forms-B"
  },
  {
    hexa("FF00"),
    hexa("FFEF"),
    "Halfwidth and Fullwidth Forms"
  },
  {
    hexa("FFF0"),
    hexa("FFFF"),
    "Specials"
  },
  {
    hexa("10000"),
    hexa("1007F"),
    "Linear B Syllabary"
  },
  {
    hexa("10080"),
    hexa("100FF"),
    "Linear B Ideograms"
  },
  {
    hexa("10100"),
    hexa("1013F"),
    "Aegean Numbers"
  },
  {
    hexa("10140"),
    hexa("1018F"),
    "Ancient Greek Numbers"
  },
  {
    hexa("10300"),
    hexa("1032F"),
    "Old Italic"
  },
  {
    hexa("10330"),
    hexa("1034F"),
    "Gothic"
  },
  {
    hexa("10380"),
    hexa("1039F"),
    "Ugaritic"
  },
  {
    hexa("103A0"),
    hexa("103DF"),
    "Old Persian"
  },
  {
    hexa("10400"),
    hexa("1044F"),
    "Deseret"
  },
  {
    hexa("10450"),
    hexa("1047F"),
    "Shavian"
  },
  {
    hexa("10480"),
    hexa("104AF"),
    "Osmanya"
  },
  {
    hexa("10800"),
    hexa("1083F"),
    "Cypriot Syllabary"
  },
  {
    hexa("10A00"),
    hexa("10A5F"),
    "Kharoshthi"
  },
  {
    hexa("1D000"),
    hexa("1D0FF"),
    "Byzantine Musical Symbols"
  },
  {
    hexa("1D100"),
    hexa("1D1FF"),
    "Musical Symbols"
  },
  {
    hexa("1D200"),
    hexa("1D24F"),
    "Ancient Greek Musical Notation"
  },
  {
    hexa("1D300"),
    hexa("1D35F"),
    "Tai Xuan Jing Symbols"
  },
  {
    hexa("1D400"),
    hexa("1D7FF"),
    "Mathematical Alphanumeric Symbols"
  },
  {
    hexa("20000"),
    hexa("2A6DF"),
    "CJK Unified Ideographs Extension B"
  },
  {
    hexa("2F800"),
    hexa("2FA1F"),
    "CJK Compatibility Ideographs Supplement"
  },
  {
    hexa("E0000"),
    hexa("E007F"),
    "Tags"
  },
  {
    hexa("E0100"),
    hexa("E01EF"),
    "Variation Selectors Supplement"
  },
  {
    hexa("F0000"),
    hexa("FFFFF"),
    "Supplementary Private Use Area-A"
  },
  {
    hexa("100000"),
    hexa("10FFFF"),
    "Supplementary Private Use Area-B"
  }
}
function ListGlyphs(browser)
  local fxSource = browser.source
  fxcur = browser.container
  while fxcur:getLast() do
    local cur = fxcur:getLast()
    if cur:getClassName() == "FXButton" then
      cur:setTarget(nil)
    elseif cur:getClassName() == "FXMatrix" then
      while cur:getFirst() do
        FXRemoveCb(cur:getFirst():getTarget())
        cur:getFirst():getTarget():delete()
        cur:getFirst():delete()
      end
    else
      break
    end
    cur:delete()
  end
  local font = fxSource:getFont()
  local i, j = font:getMinChar(), font:getMaxChar()
  local k
  local rangei = 0
  if not OSX then
    j = 65535
  end
  local total = 0
  for k = i, j do
    if font:hasChar(k) ~= 0 then
      total = total + 1
      if total > 1024 then
        break
      end
      if rangei == 0 or unicodeRanges[rangei] and k > unicodeRanges[rangei][2] then
        if rangei > 0 then
          FXStop()
        end
        rangei = rangei + 1
        while unicodeRanges[rangei] and k > unicodeRanges[rangei][2] do
          rangei = rangei + 1
        end
        if not unicodeRanges[rangei] then
          print("glyph out of any range !")
          break
        end
        local but = fox.FXButton(fxcur, unicodeRanges[rangei][3], nil, nil, FXWindow.ID_TOGGLESHOWN, BUTTON_NORMAL + LAYOUT_FILL_X)
        local group = FXStart(FXMatrix.FXMatrix(fxcur, 4, fox.MATRIX_BY_COLUMNS))
        group:hide()
        but:setTarget(group)
        fxcur:create()
        but:create()
      end
      local s = to_utf8(k)
      local but = FXButton(s, function()
        fxSource:insertText(fxSource:getCursorPos(), s, string.len(s), 1)
        fxSource:setFocus()
      end, nil, nil, BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK + LAYOUT_FILL_X + LAYOUT_FILL_Y)
      but:setFont(font)
      but:create()
    end
  end
  if rangei > 0 then
    FXStop()
  end
  fxcur:layout()
end
FXApp.ID_OPEN = FXNewId()
FXApp.ID_SAVE = FXNewId()
FXApp.ID_UNFOLDALL = FXNewId()
FXApp.ID_FOLDALL = FXNewId()
FXApp.ID_PLAYMOVIE = FXNewId()
FXApp.ID_ABOUT = FXNewId()
FXApp.ID_REGISTER = FXNewId()
FXApp.ID_LICENSE = FXNewId()
FXApp.ID_COMPILE_VERSION = FXNewId()
FXNewId()
FXNewId()
FXNewId()
FXNewId()
FXNewId()
FXNewId()
FXNewId()
fxappCommands = {
  [FXApp.ID_QUIT] = function()
    print("APPLICATION EXIT")
    if profile then
      profiler.stop()
    end
  end,
  [FXApp.ID_UNFOLDALL] = function()
    local item = tree:getFirstItem()
    while item do
      tree:expandTree(item)
      item = item:getNext()
    end
  end,
  [FXApp.ID_FOLDALL] = function()
    local item = tree:getFirstItem()
    while item do
      tree:collapseTree(item)
      item = item:getNext()
    end
  end,
  [FXApp.ID_OPEN] = function()
    local fn = FXChooseFile("Pick an SWF file", {"*.swf"}, FX.SELECTFILE_EXISTING, swfFilename)
    if fn and fn ~= "" then
      fxapp:reg():writeStringEntry("state", "swfFilename", fn)
      LoadSWF(fn)
    end
  end,
  [FXApp.ID_SAVE] = function()
    if not setFocus() then
      return
    end
    local fn = FXChooseFile("Choose an SWF filename", {"*.swf"}, 0 * FX.SELECTFILE_EXISTING, swfFilename)
    if fn and fn ~= "" then
      local f = io.open(fn, "rb")
      if f then
        f:close()
        if FXAsk("File exists, do you want to overwrite it ?", "Yes", "No") ~= 1 then
          return
        end
      end
      fxapp:reg():writeStringEntry("state", "swfFilename", fn)
      SaveSWF(fn)
    end
  end,
  [FXApp.ID_PLAYMOVIE] = function()
    if not setFocus() then
      return
    end
    local o = swfFilename
    local fn = EXEDIR .. "test.swf"
    SaveSWF(fn)
    swfFilename = o
    if w32ShellExecute then
      w32ShellExecute("open", fn, "")
    elseif OSX then
      os.execute(format("open -a iSwiff %s", fn))
    else
      os.execute(format("konqueror %s &", fn))
    end
  end,
  [FXApp.ID_ABOUT] = ShowAbout,
  [FXApp.ID_REGISTER] = ShowRegister,
  [FXApp.ID_LICENSE] = ShowLicense
}
function FxappCb(this, sender, event1, event2, d1, d2, d3, d4)
  local f = fxappCommands[event1]
  if f then
    return f(this, sender, event1, event2, d1, d2, d3, d4)
  end
end
fxapp = FXApp.FXApp("Zlash", "Vincent Penne")
fxapp:init()
regKey = {
  fname = fxapp:reg():readStringEntry("registration", "fname"),
  lname = fxapp:reg():readStringEntry("registration", "lname"),
  company = fxapp:reg():readStringEntry("registration", "company"),
  email = fxapp:reg():readStringEntry("registration", "email"),
  key = fxapp:reg():readStringEntry("registration", "key")
}
swfFilename = fxapp:reg():readStringEntry("state", "swfFilename") or (os.getenv("HOME") or "") .. "/"
FXAddCb(fxapp, FxappCb, SEL_COMMAND)
local title = progname
zlashic16 = FXLoadIcoIcon(EXEDIR .. "zlash16.ico")
zlashic32 = FXLoadIcoIcon(EXEDIR .. "zlash32.ico")
mainWindow = FXStart(FXMainWindow.FXMainWindow(fxapp, title, zlashic16, zlashic32, fox.DECOR_ALL, 0, 0, 800, 600))
mainWindow:setIcon(zlashic32)
mainWindow:setMiniIcon(zlashic16)
local docksite = fox.FXDockSite(fxcur, LAYOUT_SIDE_TOP + LAYOUT_FILL_X)
local dragshell = fox.FXToolBarShell(fxcur, FRAME_RAISED)
local menubar = fox.FXMenuBar(docksite, dragshell, LAYOUT_SIDE_TOP + LAYOUT_FILL_X)
fox.FXToolBarGrip(menubar, menubar, FXMenuBar.ID_TOOLBARGRIP, TOOLBARGRIP_DOUBLE)
local filemenu = fox.FXMenuPane(menubar)
fox.FXMenuTitle(menubar, "&File", NULL, filemenu)
fox.FXMenuCommand(filemenu, "&Open SWF", NULL, fxapp, FXApp.ID_OPEN)
fox.FXMenuCommand(filemenu, "&Save SWF", NULL, fxapp, FXApp.ID_SAVE)
fox.FXMenuCommand(filemenu, "&Test Movie", NULL, fxapp, FXApp.ID_PLAYMOVIE)
fox.FXMenuCommand(filemenu, "Quit", NULL, fxapp, FXApp.ID_QUIT)
local helpmenu = fox.FXMenuPane(menubar)
fox.FXMenuTitle(menubar, "&Help", NULL, helpmenu, 0 * LAYOUT_RIGHT)
fox.FXMenuCommand(helpmenu, "About", NULL, fxapp, FXApp.ID_ABOUT)
fox.FXMenuCommand(helpmenu, "Register", NULL, fxapp, FXApp.ID_REGISTER)
fox.FXMenuCommand(helpmenu, "License", NULL, fxapp, FXApp.ID_LICENSE)
fox.FXSeparator(fxcur)
do return end
FXHorizontal()
do return end
FXSplitter()
FXHorizontal(LAYOUT_FILL_Y)
fxcur:resize(250, 0)
FXSplitter(1)
FXVertical()
fxcur:resize(0, 250)
fox.FXLabel(fxcur, "SWF structure :")
local target = fox.FXDataTarget()
tree = fox.FXTreeList(fxcur, target, SEL_COMMAND, 0 * LAYOUT_FIX_WIDTH + 0 * LAYOUT_FIX_HEIGHT + LAYOUT_FILL_X + LAYOUT_FILL_Y + FX.TREELIST_BROWSESELECT + FX.TREELIST_SHOWS_LINES + FX.TREELIST_SHOWS_BOXES + FX.TREELIST_ROOT_BOXES, 0, 0, 360, 600)
FXAddCb(target, TagsTreeCB, SEL_COMMAND)
fox.FXSeparator(fxcur, LAYOUT_FILL_X + SEPARATOR_RIDGE)
FXStop()
FXVertical()
fox.FXSeparator(fxcur, LAYOUT_FILL_X + SEPARATOR_RIDGE)
fox.FXLabel(fxcur, "Scripts :")
local target = fox.FXDataTarget()
fxScriptsTree = fox.FXTreeList(fxcur, target, SEL_COMMAND, 0 * LAYOUT_FIX_WIDTH + 0 * LAYOUT_FIX_HEIGHT + LAYOUT_FILL_X + LAYOUT_FILL_Y + FX.TREELIST_BROWSESELECT + FX.TREELIST_SHOWS_LINES + FX.TREELIST_SHOWS_BOXES + FX.TREELIST_ROOT_BOXES, 0, 0, 360, 600)
FXAddCb(target, ScriptsTreeCB, SEL_COMMAND)
FXStop()
FXStop()
fox.FXSeparator(fxcur, LAYOUT_FILL_Y + SEPARATOR_RIDGE)
FXStop()
FXVertical(LAYOUT_FILL_X + LAYOUT_FILL_Y)
FXHorizontal(LAYOUT_FILL_Y + LAYOUT_FILL_X)
fox.FXSeparator(fxcur, LAYOUT_FILL_Y + SEPARATOR_RIDGE)
fxSourceGroup = FXVertical()
FXHorizontal()
local checkChanged = function(t, a)
  if not t then
    return
  end
  if a and t.source and fxSource:getText() ~= t.osource and FXAsk("ActionScript source modified, if you continue you will lose these changes. Are you sure you want to decompile ?", "Yes", "No") ~= 1 then
    return
  end
  if t.desa and fxDesa:getText() ~= t.odesa and FXAsk("Bytecode source modified, if you continue you will lose these changes. Are you sure you want to decompile ?", "Yes", "No") ~= 1 then
    return
  end
  return 1
end
FXButton("Decompile Bytecode", function()
  if not checkChanged(curSelected) then
    return
  end
  local t = curSelected
  DeselectItem()
  t.desa = nil
  SelectItem(t)
end)
FXButton("Decompile", function()
  if not checkChanged(curSelected, 1) then
    return
  end
  local t = curSelected
  DeselectItem()
  t.source = nil
  t.desa = nil
  SelectItem(t)
end)
function flac.flac.message(msg)
  fxErrorWindow:show(PLACEMENT_SCREEN)
  fxErrorConsole:appendText(msg .. "\n", string.len(msg) + 1)
  fxErrorConsole:setBottomLine(fxErrorConsole:getLength() - 1)
  fxapp:runWhileEvents()
  fxapp:flush(1)
end
local assemble = function()
  flac.flac.message("Assembling ...")
  local res = ActionsAssemble(fxDesa:getText(), fxCompileOptimize:getCheck() ~= 0)
  if not res then
    return
  end
  res = Colapse2(res) .. "\000"
  if curSelected and curSelected.bytecode then
    local ttag = curSelected
    ttag.bytecode = res
    ttag:update()
    curSelected.actions = nil
    UpdateItem(ttag)
  end
  flac.flac.message("done")
end
FXButton("Compile", function()
  if not curSelected then
    return
  end
  fxErrorConsole:setText("", 0)
  errorPos = nil
  flac.flac.version = compileVersion
  flac.flac.debug = fxCompileDebug and fxCompileDebug:getCheck() ~= 0
  flac.flac.gBuffer = fxSource:getText()
  local res = Colapse(flac.flac.flac())
  fxDesa:setText(res, string.len(res))
  curSelected.desa = res
  curSelected.odesa = res
  assemble()
end)
FXButton("Compile bytecode", function()
  if not curSelected then
    return
  end
  fxErrorConsole:setText("", 0)
  errorPos = nil
  assemble()
end)
FXStop()
FXHorizontal()
local but = fox.FXButton(fxcur, "Options", nil, nil, FXWindow.ID_TOGGLESHOWN)
local options = FXStart(fox.FXMatrix(fxcur, 1, MATRIX_BY_COLUMNS + FRAME_SUNKEN))
compileVersion = 6
local menuButton = fox.FXMenuButton(fxcur, "Compile for version 6")
local versionMenu = fox.FXMenuPane(menuButton)
menuButton:setMenu(versionMenu)
local cb = FXCb(function(a, b, c, d)
  compileVersion = c
  menuButton:setText(format("Compile for version %d", c))
end)
fox.FXMenuCommand(versionMenu, "6", NULL, cb, 6)
fox.FXMenuCommand(versionMenu, "7", NULL, cb, 7)
if not release then
  fxCompileDebug = fox.FXCheckButton(fxcur, "Debug mode")
end
fxCompileOptimize = fox.FXCheckButton(fxcur, "Optimize")
fxCompileOptimize:setCheck(1)
FXStop()
but:setTarget(options)
options:hide()
local target = fox.FXDataTarget()
local search = fox.FXTextField(fxcur, 20, target)
local function SearchAction()
  if not curEditor then
    return
  end
  local i, j = string.find(curEditor:getText(), search:getText(), curEditor:getCursorPos() + 2, true)
  if i then
    print(i)
    curEditor:setSelection(i - 1, j - i + 1)
    curEditor:setCursorPos(i - 1)
    curEditor:setCenterLine(i - 1)
  end
end
FXAddCb(target, SearchAction, SEL_COMMAND)
fox.FXButton(fxcur, "Search", nil, target)
if not release then
  FXButton("Execute", function()
    local t = curSelected
    if not t.actions then
      t.actions = ActionsDesa(t.bytecode)
    end
    ActionsExecute(t.actions)
  end)
end
FXStop()
FXSplitter(1, 1)
FXHorizontal()
FXVertical()
fox.FXSeparator(fxcur)
FXHorizontal()
fox.FXLabel(fxcur, "ActionScript source :")
local glyphBut = fox.FXButton(fxcur, "Glyphs ->", nil, nil, FXWindow.ID_TOGGLESHOWN, LAYOUT_RIGHT + BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK)
FXButton("Font", function()
  OnSetFont(fxSource, sourceGlyphBrowser)
end, nil, nil, LAYOUT_RIGHT + BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK)
FXButton("Save script", function()
  if not setFocus() then
    return
  end
  scriptFilename = FXChooseFile("Choose a file name to save to", {
    "*.as",
    "*.txt",
    "*"
  }, 0 * FX.SELECTFILE_EXISTING, scriptFilename)
  if scriptFilename and scriptFilename ~= "" then
    local f = io.open(scriptFilename, "r")
    if not f or FXAsk("File exists, overwrite ?", "Yes", "No") == 1 then
      if f then
        f:close()
      end
      f = io.open(scriptFilename, "w")
      f:write(fxSource:getText())
    end
    if f then
      f:close()
    end
  end
end, nil, nil, LAYOUT_RIGHT + BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK)
FXButton("Load script", function()
  if not setFocus() then
    return
  end
  scriptFilename = FXChooseFile("Choose a file to load", {
    "*.as",
    "*.txt",
    "*"
  }, FX.SELECTFILE_EXISTING, scriptFilename)
  if scriptFilename and scriptFilename ~= "" then
    local f = io.open(scriptFilename, "r")
    if f then
      fxSource:setText(f:read("*a"))
      f:close()
      Colorify()
    end
  end
end, nil, nil, LAYOUT_RIGHT + BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK)
FXStop()
local target = fox.FXDataTarget()
fxSource = fox.FXText(fxcur, target, SEL_COMMAND, LAYOUT_FILL_X + LAYOUT_FILL_Y + TEXT_SHOWACTIVE, nil)
fox.FONTHINT_SYSTEM = fox.FONTHINT_SYSTEM or 0
fox.FONTPITCH_FIXED = fox.FONTPITCH_FIXED or 0
if WIN32 then
  defaultFont = "Courier New"
elseif OSX then
  defaultFont = "fixed [misc]"
else
  defaultFont = "courier"
end
fxSource:setFont(fox.FXFont(fxapp, defaultFont, 12, fox.FONTWEIGHT_NORMAL, fox.FONTSLANT_REGULAR, fox.FONTENCODING_DEFAULT, fox.FONTSETWIDTH_DONTCARE, fox.FONTPITCH_FIXED + 0 * fox.FONTHINT_SYSTEM))
fxSource:setStyled()
FXTextSetStyle(fxSource, FXRGB(0, 160, 0), FXRGB(255, 255, 255), FXRGB(0, 0, 192), FXRGB(255, 255, 255), FXRGB(192, 0, 0), FXRGB(255, 255, 255), FXRGB(0, 0, 0), FXRGB(255, 255, 255))
FXAddCb(fxSource, function(a, b, d, c)
  if c == SEL_FOCUSIN then
    fxSourceCb()
  end
  if (c == SEL_UPDATE or c == SEL_COMMAND) and (d == FXText.ID_COPY_SEL or d == FXText.ID_CUT_SEL) and not setFocus() then
    return 1
  end
end)
FXAddCb(target, fxSourceCb, SEL_INSERTED)
FXAddCb(target, fxSourceCb, SEL_REPLACED)
FXAddCb(target, fxSourceCb, SEL_DELETED)
fox.FXSeparator(fxcur, LAYOUT_FILL_X + SEPARATOR_RIDGE)
FXStop()
FXVertical(LAYOUT_FILL_Y + FRAME_SUNKEN)
local group = FXStart(FXScrollWindow.FXScrollWindow(fxcur, LAYOUT_FILL_Y + HSCROLLING_OFF))
glyphBut:setTarget(group)
group:hide()
FXVertical()
sourceGlyphBrowser = {source = fxSource, container = fxcur}
FXStop()
FXStop()
FXStop()
FXStop()
FXHorizontal(0)
fxcur:resize(0, 150)
FXVertical()
fox.FXSeparator(fxcur, LAYOUT_FILL_X + SEPARATOR_RIDGE)
FXHorizontal()
fox.FXLabel(fxcur, "ByteCode source :")
local glyphBut = fox.FXButton(fxcur, "Glyphs ->", nil, nil, FXWindow.ID_TOGGLESHOWN, LAYOUT_RIGHT + BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK)
FXButton("Font", function()
  OnSetFont(fxDesa, desaGlyphBrowser)
end, nil, nil, LAYOUT_RIGHT + BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK)
FXButton("Save script", function()
  if not setFocus() then
    return
  end
  desaFilename = FXChooseFile("Choose a file name to save to", {
    "*.ac",
    "*.txt",
    "*"
  }, 0 * FX.SELECTFILE_EXISTING, desaFilename)
  if desaFilename and desaFilename ~= "" then
    local f = io.open(desaFilename, "r")
    if not f or FXAsk("File exists, overwrite ?", "Yes", "No") == 1 then
      if f then
        f:close()
      end
      f = io.open(desaFilename, "w")
      f:write(fxDesa:getText())
    end
    if f then
      f:close()
    end
  end
end, nil, nil, LAYOUT_RIGHT + BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK)
FXButton("Load script", function()
  if not setFocus() then
    return
  end
  desaFilename = FXChooseFile("Choose a file to load", {
    "*.ac",
    "*.txt",
    "*"
  }, FX.SELECTFILE_EXISTING, desaFilename)
  if desaFilename and desaFilename ~= "" then
    local f = io.open(desaFilename, "r")
    if f then
      fxDesa:setText(f:read("*a"))
      f:close()
      Colorify()
    end
  end
end, nil, nil, LAYOUT_RIGHT + BUTTON_DEFAULT + FRAME_RAISED + FRAME_THICK)
FXStop()
local target = fox.FXDataTarget()
fxDesa = fox.FXText(fxcur, target, SEL_COMMAND, LAYOUT_FILL_X + LAYOUT_FILL_Y + TEXT_SHOWACTIVE, nil)
fxDesa:setFont(fox.FXFont(fxapp, defaultFont, 12, fox.FONTWEIGHT_NORMAL, fox.FONTSLANT_REGULAR, fox.FONTENCODING_DEFAULT, fox.FONTSETWIDTH_DONTCARE, fox.FONTPITCH_FIXED + 0 * fox.FONTHINT_SYSTEM))
fxDesa:setStyled()
FXTextSetStyle(fxDesa, FXRGB(0, 160, 0), FXRGB(255, 255, 255), FXRGB(0, 0, 162), FXRGB(255, 255, 255), FXRGB(192, 0, 0), FXRGB(255, 255, 255), FXRGB(0, 0, 192), FXRGB(255, 255, 255))
FXAddCb(fxDesa, fxDesaCb, SEL_FOCUSIN)
FXAddCb(target, fxDesaCb, SEL_INSERTED)
FXAddCb(target, fxDesaCb, SEL_REPLACED)
FXAddCb(target, fxDesaCb, SEL_DELETED)
fox.FXSeparator(fxcur, LAYOUT_FILL_X + SEPARATOR_RIDGE)
FXStop()
FXVertical(LAYOUT_FILL_Y + FRAME_SUNKEN)
local group = FXStart(FXScrollWindow.FXScrollWindow(fxcur, LAYOUT_FILL_Y + HSCROLLING_OFF))
glyphBut:setTarget(group)
group:hide()
FXVertical()
desaGlyphBrowser = {source = fxDesa, container = fxcur}
FXStop()
FXStop()
FXStop()
FXStop()
fxErrorWindow = FXVertical()
fox.FXSeparator(fxcur, LAYOUT_FILL_X + SEPARATOR_RIDGE)
fox.FXLabel(fxcur, "Errors :")
FXVertical()
fxErrorConsole = fox.FXText(fxcur, nil, nil, LAYOUT_FILL_X + LAYOUT_FILL_Y + fox.TEXT_READONLY + fox.TEXT_WORDWRAP)
FXHorizontal(nil, 5)
FXButton("Clear text", function()
  fxErrorConsole:setText("", 0)
end)
fxErrorWindow:hide()
fxErrorWindow:getParent():layout()
FXButton("Close", function()
  fxErrorWindow:hide()
  fxErrorWindow:getParent():layout()
end)
FXButton("Next error", function()
  local text = fxErrorConsole:getText()
  local j, line
  j, errorPos, line = string.find(text, "stdin %((%d+)%) ", errorPos)
  if line then
    local ass = string.find(text, "Assembling ...")
    local ed = fxSource
    if ass and j > ass then
      ed = fxDesa
    end
    local k = fxErrorConsole:nextLine(j, 1)
    fxErrorConsole:setSelection(j - 1, k - j + 1)
    fxErrorConsole:setCenterLine(j)
    j = ed:nextLine(0, line - 1)
    ed:setCursorPos(j)
    ed:setCenterLine(j)
    ed:setFocus()
  end
end)
FXStop()
FXStop()
FXStop()
FXStop()
FXStop()
FXStop()
FXStop()
FXStop()
FXStop()
fxapp:create()
mainWindow:show(fox.PLACEMENT_SCREEN)
fxSourceGroup:hide()
if arg[1] then
  LoadSWF(arg[1])
end
ListGlyphs(sourceGlyphBrowser)
ListGlyphs(desaGlyphBrowser)
local res = fxapp:run()
