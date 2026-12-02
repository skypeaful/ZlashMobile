local isimage = {
  [swfTAGS.defineBitsJpeg] = 1,
  [swfTAGS.defineBitsJpeg2] = 1,
  [swfTAGS.defineBitsJpeg3] = 1,
  [swfTAGS.defineBitsLossless] = 1,
  [swfTAGS.defineBitsLossless2] = 1
}
local isdefiningtag = {
  [swfTAGS.defineShape] = 1,
  [swfTAGS.defineShape2] = 1,
  [swfTAGS.defineShape3] = 1,
  [swfTAGS.defineMorphShape] = 1,
  [swfTAGS.defineFont] = 1,
  [swfTAGS.defineFont2] = 1,
  [swfTAGS.defineText] = 1,
  [swfTAGS.defineText2] = 1,
  [swfTAGS.defineEditText] = 1,
  [swfTAGS.defineBits] = 1,
  [swfTAGS.defineBitsJpeg2] = 1,
  [swfTAGS.defineBitsJpeg3] = 1,
  [swfTAGS.defineBitsLossless] = 1,
  [swfTAGS.defineBitsLossless2] = 1,
  [swfTAGS.defineMovie] = 1,
  [swfTAGS.defineSprite] = 1,
  [swfTAGS.defineButton] = 1,
  [swfTAGS.defineButton2] = 1,
  [swfTAGS.defineSound] = 1,
  [swfTAGS.defineVideoStream] = 1
}
local ispseudodefiningtag = {
  [swfTAGS.defineFontInfo] = 1,
  [swfTAGS.defineFontInfo2] = 1,
  [swfTAGS.defineButtonCXform] = 1,
  [swfTAGS.defineButtonSound] = 1,
  [swfTAGS.nameCharacter] = 1,
  [swfTAGS.doInitAction] = 1,
  [swfTAGS.videoFrame] = 1,
  [swfTAGS.glyphNames] = 1
}
local swfGet8 = function(s, i)
  return string.byte(s, i)
end
local function swfGet16(s, i)
  return swfGet8(s, i) + swfGet8(s, i + 1) * 256
end
local swfGetString = function(s, i)
  local j = string.find(s, "\000", i)
  if not j then
    print("ERROR no end of string")
    j = string.len(s) + 1
    return
  end
  return string.sub(s, i, j - 1)
end
local clipEvents = {
  "KeyUp",
  "KeyDown",
  "MouseUp",
  "MouseDown",
  "MouseMove",
  "Unload",
  "EnterFrame",
  "Load",
  "DragOver",
  "RollOut",
  "RollOver",
  "ReleaseOutside",
  "Release",
  "Press",
  "Initialize",
  "Data",
  "reserved1",
  "reserved2",
  "reserved3",
  "reserved4",
  "reserved5",
  "Construct",
  "KeyPress",
  "DragOut"
}
local function swfGetClipEventFlags(reader)
  local f = {}
  local i, n
  n = table.getn(clipEvents)
  if swf.version < 6 then
    n = 16
  end
  reader:ResetBits()
  for i = 1, n do
    if reader:ReadBit() ~= 0 then
      f[clipEvents[i]] = 1
    end
  end
  reader:ResetBits()
  if swf.version >= 6 then
    reader:ReadU8()
  end
  return f
end
local function swfWriteClipEventFlags(f, writer)
  local i, n
  n = table.getn(clipEvents)
  if swf.version < 6 then
    n = 16
  end
  writer:ResetBits()
  for i = 1, n do
    writer:WriteBit(f[clipEvents[i]])
  end
  writer:ResetBits()
  if swf.version >= 6 then
    writer:WriteU8(0)
  end
end
function swfEventFlags2Str(f)
  local i, n
  n = table.getn(clipEvents)
  local res = ""
  for i = 1, n do
    if f[clipEvents[i]] then
      res = res .. " " .. clipEvents[i]
    end
  end
  return res
end
function swfGetClipActions(ttag, tag, reader)
  reader:ReadU16()
  ttag.eventFlags = swfGetClipEventFlags(reader)
  local actions = {}
  ttag.actions = actions
  while true do
    local f = swfGetClipEventFlags(reader)
    if not next(f) then
      break
    end
    local size = reader:ReadU32()
    if size <= 0 then
      break
    end
    local key
    if f.KeyPress then
      key = reader:ReadU8()
      size = size - 1
    end
    local code = reader:Read(size)
    local ac
    ac = {
      type = "clipAction",
      tag = ttag.tag,
      flags = f,
      key = key,
      bytecode = code,
      sInfo = function()
        return format("clipAction (length %d)%s", string.len(ac.bytecode), swfEventFlags2Str(ac.flags))
      end,
      update = function()
        ttag:update()
      end
    }
    table.insert(actions, ac)
  end
end
function swfWriteClipActions(ttag, tag, writer)
  writer:WriteU16(0)
  swfWriteClipEventFlags(ttag.eventFlags, writer)
  local actions = ttag.actions
  local i
  for i = 1, table.getn(actions) do
    local ac = actions[i]
    swfWriteClipEventFlags(ac.flags, writer)
    local size = string.len(ac.bytecode)
    if ac.flags.KeyPress then
      size = size + 1
    end
    writer:WriteU32(size)
    if ac.flags.KeyPress then
      writer:WriteU8(ac.key)
    end
    writer:Write(ac.bytecode)
  end
  swfWriteClipEventFlags({}, writer)
end
function swfDecode(tags, res, sub)
  local frameSInfo = function(t)
    return format("Frame #%d%s", t.no, t.label and "")
  end
  local frameUpdate = function(t)
  end
  local frame = {
    type = "frame",
    no = 1,
    sInfo = frameSInfo,
    update = frameUpdate,
    levels = {},
    owner = res
  }
  res = res or {}
  res.dict = {}
  local i
  for i = 1, table.getn(tags) do
    if not sub then
      SetProgress(i, table.getn(tags), "Formating data ...")
    end
    local tag = tags[i]
    local type = swfTAGS[tag.id]
    if type == "end" then
      break
    end
    if type == "showFrame" then
      table.insert(res, frame)
      local of = frame
      frame = {
        type = "frame",
        no = of.no + 1,
        sInfo = frameSInfo,
        update = frameUpdate,
        levels = {}
      }
      local i, n
      for i, n in pairs(of.levels) do
        frame.levels[i] = n
      end
    else
      local reader = swfparse.swfMemoryReader_t(tag.data, string.len(tag.data))
      local ttag = {
        type = type,
        tag = tag,
        owner = frame,
        sInfo = function(t)
          if not t.type then
            return format("? (%d length %d)", t.tag.id, string.len(t.tag.data))
          end
          local s = format("%s (length %d)%s", t.type, string.len(t.tag.data), t.tag.name and "")
          if t.id then
            s = s .. format(" id=%d", t.id)
          end
          if t.image then
            s = s .. format(" %d x %d", t.image.w, t.image.h)
          end
          if t.bbox then
            s = s .. format(" (%d %d) %d x %d", t.bbox.xmin / 20, t.bbox.ymin / 20, (t.bbox.xmax - t.bbox.xmin) / 20, (t.bbox.ymax - t.bbox.ymin) / 20)
          end
          return s
        end,
        update = function(t)
        end
      }
      if type == "defineSprite" then
        ttag.id = reader:ReadU16()
        ttag.frameCount = reader:ReadU16()
        tag.tags = swfTagsRead(reader)
        ttag = swfDecode(tag.tags, ttag, 1)
      end
      if type == "doAction" then
        ttag.bytecode = tag.data
        function ttag.update(t)
          t.tag.data = t.bytecode
        end
      end
      if type == "doInitAction" then
        local data = tag.data
        ttag.bytecode = string.sub(data, 3)
        ttag.spriteId = swfGet16(data, 1)
        function ttag.update(t)
          t.tag.data = swfToShort(t.spriteId) .. t.bytecode
        end
      end
      if type == "setBackgroundColor" then
        ttag.color = swfRGBRead(reader)
      end
      if type == "frameLabel" then
        frame.label = swfStringRead(reader)
      end
      if type == "removeObject" then
        local id = reader:ReadU16()
        ttag.depth = reader:ReadU16()
        frame.levels[ttag.depth] = nil
      end
      if type == "removeObject2" then
        ttag.depth = reader:ReadU16()
        frame.levels[ttag.depth] = nil
      end
      if type == "placeObject" then
        local id = reader:ReadU16()
        ttag.depth = reader:ReadU16()
        ttag.matrix = swfMatrixRead(reader)
        if reader.pos < reader.len then
          ttag.cxform = swfCXformRead(reader)
        end
        frame.levels[ttag.depth] = ttag
      end
      if type == "placeObject2" then
        local HasClipActions = reader:ReadBit() ~= 0
        local HasClipDepth = reader:ReadBit() ~= 0
        local HasName = reader:ReadBit() ~= 0
        local HasRatio = reader:ReadBit() ~= 0
        local HasColorTransform = reader:ReadBit() ~= 0
        local HasMatrix = reader:ReadBit() ~= 0
        local HasCharacter = reader:ReadBit() ~= 0
        ttag.flagMove = reader:ReadBit() ~= 0
        ttag.depth = reader:ReadU16()
        frame.levels[ttag.depth] = ttag
        if HasCharacter then
          ttag.placeId = reader:ReadU16()
        elseif frame.levels[ttag.depth] then
          ttag.ref = frame.levels[ttag.depth].ref or frame.levels[ttag.depth]
        end
        if HasMatrix then
          ttag.matrix = swfMatrixRead(reader)
        end
        if HasColorTransform then
          ttag.cxform = swfCXformRead(reader)
        end
        if HasRatio then
          ttag.ratio = reader:ReadU16()
        end
        if HasName then
          ttag.name = swfStringRead(reader)
        end
        if HasClipDepth then
          ttag.clipDepth = reader:ReadU16()
        end
        if HasClipActions then
          swfGetClipActions(ttag, tag, reader)
        end
        function ttag.update()
          local writer = swfparse.swfMemoryWriter_t()
          writer:WriteBit(ttag.actions and 0)
          writer:WriteBit(ttag.clipDepth and 0)
          writer:WriteBit(ttag.name and 0)
          writer:WriteBit(ttag.ratio and 0)
          writer:WriteBit(ttag.cxform and 0)
          writer:WriteBit(ttag.matrix and 0)
          writer:WriteBit(ttag.placeId and 0)
          writer:WriteBit(ttag.flagMove)
          writer:WriteU16(ttag.depth)
          if ttag.placeId then
            writer:WriteU16(ttag.placeId)
          end
          if ttag.matrix then
            swfMatrixWrite(ttag.matrix, writer)
          end
          if ttag.cxform then
            swfCXformWrite(ttag.cxform, writer)
          end
          if ttag.ratio then
            writer:WriteU16(ttag.ratio)
          end
          if ttag.name then
            swfStringWrite(ttag.name, writer)
          end
          if ttag.clipDepth then
            writer:WriteU16(ttag.clipDepth)
          end
          if ttag.actions then
            swfWriteClipActions(ttag, tag, writer)
          end
          tag.data = writer.data
          writer:delete()
        end
      end
      if type == "defineButton" or type == "defineButton2" then
        local b2 = type == "defineButton2"
        local id = reader:ReadU16()
        local acoffs
        if b2 then
          ttag.trackMenu = reader:ReadU8() ~= 0
          acoffs = 3 + reader:ReadU16()
        end
        local flags
        flags = reader:ReadU8()
        local chars = {}
        while flags ~= 0 and reader:GetError() == 0 do
          local cid = reader:ReadU16()
          local depth = reader:ReadU16()
          local matrix = swfMatrixRead(reader)
          local cxform
          if b2 then
            cxform = swfCXformRead(reader, 1)
          end
          table.insert(chars, {
            type = "character",
            tag = tag,
            placeId = cid,
            depth = depth,
            matrix = matrix,
            cxform = cxform,
            sInfo = ttag.sInfo,
            flags = flags,
            update = function()
              ttag:update()
            end
          })
          flags = reader:ReadU8()
        end
        ttag.characters = chars
        ttag.actions = {}
        if acoffs then
        end
        local size = 0
        local rs
        repeat
          local f, code
          if b2 then
            size = reader:ReadU16()
            f = reader:ReadU16()
          end
          if size == 0 then
            rs = reader.len - reader.pos
          else
            rs = size - 4
          end
          if rs > 0 then
            code = reader:Read(rs)
          end
          table.insert(ttag.actions, {
            type = "buttonAction",
            flags = f,
            bytecode = code,
            tag = tag,
            sInfo = ttag.sInfo,
            update = function()
              ttag:update()
            end
          })
        until size == 0 or reader:GetError() ~= 0
        function ttag.update()
          local writer = swfparse.swfMemoryWriter_t()
          writer:WriteU16(ttag.id)
          local acoffs
          if b2 then
            writer:WriteU8(ttag.trackMenu and 0)
            acoffs = writer:GetPos()
            writer:WriteU16(0)
          end
          local flags
          local chars = ttag.characters
          local i
          for i = 1, table.getn(chars) do
            local char = chars[i]
            writer:WriteU8(char.flags)
            writer:WriteU16(char.placeId)
            writer:WriteU16(char.depth)
            swfMatrixWrite(char.matrix, writer)
            if b2 then
              swfCXformWrite(char.cxform, writer, 1)
            end
          end
          writer:WriteU8(0)
          local actions = ttag.actions
          if acoffs then
            local pos = writer:GetPos()
            writer:Seek(acoffs)
            writer:WriteU16(pos - 3)
            writer:Seek(pos)
          end
          for i = 1, table.getn(actions) do
            local ac = actions[i]
            if b2 then
              if actions[i + 1] then
                writer:WriteU16(string.len(ac.bytecode) + 4)
              else
                writer:WriteU16(0)
              end
              writer:WriteU16(ac.flags)
            end
            writer:Write(ac.bytecode)
          end
          tag.data = writer.data
          writer:delete()
        end
      end
      if isdefiningtag[tag.id] or ispseudodefiningtag[tag] then
        local id = swfGet16(tag.data, 1)
        if id ~= 0 then
          ttag.id = id
          res.dict[id] = ttag
        end
      end
      if isimage[tag.id] then
      end
      table.insert(frame, ttag)
      reader:delete()
    end
  end
  if frame[1] then
    table.insert(res, frame)
  end
  if not sub then
    SetProgress()
  end
  return res
end
function swfRectRead(reader)
  local nb = reader:ReadBits(5)
  if nb > 32 then
    return
  end
  local rect = {
    Xmin = reader:ReadBits(nb),
    Xmax = reader:ReadBits(nb),
    Ymin = reader:ReadBits(nb),
    Ymax = reader:ReadBits(nb)
  }
  reader:ResetBits()
  return rect
end
function swfRectWrite(rect, writer)
  local max = math.abs(rect.Xmin)
  max = math.max(max, math.abs(rect.Xmax))
  max = math.max(max, math.abs(rect.Ymin))
  max = math.max(max, math.abs(rect.Ymax))
  local nb = math.log(max) / math.log(2) + 2
  writer:WriteBits(nb, 5)
  writer:WriteBits(rect.Xmin, nb)
  writer:WriteBits(rect.Xmax, nb)
  writer:WriteBits(rect.Ymin, nb)
  writer:WriteBits(rect.Ymax, nb)
  writer:ResetBits()
end
function swfRGBRead(reader)
  local col = {
    r = reader:ReadU8(),
    g = reader:ReadU8(),
    b = reader:ReadU8()
  }
  if reader:GetError() ~= 0 then
    return
  end
  return col
end
function swfRGBARead(reader)
  local col = {
    r = reader:ReadU8(),
    g = reader:ReadU8(),
    b = reader:ReadU8(),
    a = reader:ReadU8()
  }
  if reader:GetError() ~= 0 then
    return
  end
  return col
end
function swfStringRead(reader)
  local b = reader:ReadU8()
  local res = ""
  while b ~= 0 do
    if reader:GetError() ~= 0 then
      return
    end
    res = res .. string.char(b)
    b = reader:ReadU8()
  end
  return res
end
function swfStringWrite(str, writer)
  writer:Write(str .. "\000")
end
function swfMatrixRead(reader)
  local pos = reader:GetPos()
  local HasScale = reader:ReadBit() ~= 0
  local ScaleX, ScaleY = 1, 1
  if HasScale then
    local NScaleBits = reader:ReadBits(5)
    ScaleX = reader:ReadBits(NScaleBits)
    ScaleY = reader:ReadBits(NScaleBits)
  end
  local HasRotate = reader:ReadBit() ~= 0
  local RotateSkew0, RotateSkew1 = 0, 0
  if HasRotate then
    local NRotateBits = reader:ReadBits(5)
    RotateSkew0 = reader:ReadBits(NRotateBits)
    RotateSkew1 = reader:ReadBits(NRotateBits)
  end
  local NTranslateBits = reader:ReadBits(5)
  local TranslateX = reader:ReadBits(NTranslateBits)
  local TranslateY = reader:ReadBits(NTranslateBits)
  reader:ResetBits()
  if reader:GetError() ~= 0 then
    return
  end
  local raw
  local pos2 = reader:GetPos()
  reader:Seek(pos)
  raw = reader:Read(pos2 - pos)
  return {
    sx = ScaleX,
    sy = ScaleY,
    r0 = RotateSkew0,
    r1 = RotateSkew1,
    tx = TranslateX,
    ty = TranslateY,
    raw = raw
  }
end
function swfMatrixWrite(m, writer)
  writer:Write(m.raw)
  do return end
  writer:WriteBit(0)
  if m.sx ~= 1 or m.sy ~= 1 then
    local max = math.abs(m.sx)
    max = math.max(max, math.abs(m.sy))
    local nb = math.log(max) / math.log(2) + 2
    writer:WriteBits(nb, 5)
    writer:WriteBits(m.sx, nb)
    writer:WriteBits(m.sy, nb)
  end
  writer:WriteBit(0)
  if m.r0 ~= 0 or m.r1 ~= 0 then
    local max = math.abs(m.r0)
    max = math.max(max, math.abs(m.r1))
    local nb = math.log(max) / math.log(2) + 2
    writer:WriteBits(nb, 5)
    writer:WriteBits(m.r0, nb)
    writer:WriteBits(m.r1, nb)
  end
  local max = math.abs(m.tx)
  max = math.max(max, math.abs(m.ty))
  local nb = math.log(max) / math.log(2) + 2
  writer:WriteBits(nb, 5)
  writer:WriteBits(m.tx, nb)
  writer:WriteBits(m.ty, nb)
  writer:ResetBits()
end
function swfCXformRead(reader, alpha)
  local HasAddTerms = reader:ReadBit() ~= 0
  local HasMultTerms = reader:ReadBit() ~= 0
  local Nbits = reader:ReadBits(4)
  local res = {}
  if HasMultTerms then
    res.rm = reader:ReadBits(Nbits)
    res.gm = reader:ReadBits(Nbits)
    res.bm = reader:ReadBits(Nbits)
    if alpha then
      res.am = reader:ReadBits(Nbits)
    end
  end
  if HasAddTerms then
    res.ra = reader:ReadBits(Nbits)
    res.ga = reader:ReadBits(Nbits)
    res.ba = reader:ReadBits(Nbits)
    if alpha then
      res.aa = reader:ReadBits(Nbits)
    end
  end
  reader:ResetBits()
  if reader:GetError() ~= 0 then
    return
  end
  return res
end
function swfCXformWrite(res, writer, alpha)
  writer:WriteBit(res.ra and 0)
  writer:WriteBit(res.rm and 0)
  local max = 0
  if res.rm then
    max = math.max(max, math.abs(res.rm))
    max = math.max(max, math.abs(res.gm))
    max = math.max(max, math.abs(res.bm))
    if alpha then
      max = math.max(max, math.abs(res.am))
    end
  end
  if res.ra then
    max = math.max(max, math.abs(res.ra))
    max = math.max(max, math.abs(res.ga))
    max = math.max(max, math.abs(res.ba))
    if alpha then
      max = math.max(max, math.abs(res.aa))
    end
  end
  local Nbits = 10
  if res.rm or res.ra then
    Nbits = math.log(max) / math.log(2) + 2
  end
  writer:WriteBits(Nbits, 4)
  if res.rm then
    writer:WriteBits(res.rm, Nbits)
    writer:WriteBits(res.gm, Nbits)
    writer:WriteBits(res.bm, Nbits)
    if alpha then
      writer:WriteBits(res.am, Nbits)
    end
  end
  if res.ra then
    writer:WriteBits(res.ra, Nbits)
    writer:WriteBits(res.ga, Nbits)
    writer:WriteBits(res.ba, Nbits)
    if alpha then
      writer:WriteBits(res.aa, Nbits)
    end
  end
  writer:ResetBits()
end
function swfTagsRead(reader, len)
  local id
  local tags = {}
  repeat
    if SetProgress and len then
      SetProgress(reader:GetPos(), len, "Reading swf file ...")
    end
    local len = reader:ReadU16()
    id = math.floor(len / 64)
    len = math.fmod(len, 64)
    if len == 63 then
      len = reader:ReadU32()
    end
    if reader:GetError() ~= 0 then
      break
    end
    local data = reader:Read(len)
    table.insert(tags, {id = id, data = data})
  until id == 0 or reader:GetError() ~= 0
  if reader:GetError() ~= 0 then
    return
  end
  return tags
end
function swfTagsWrite(tags, writer)
  local id, i
  for i = 1, table.getn(tags) do
    local tag = tags[i]
    if tag.tags then
      local w = swfparse.swfMemoryWriter_t()
      swfTagsWrite(tag.tags, w)
      tag.data = string.sub(tag.data, 1, 4) .. w.data
      w:delete()
    end
    local len = string.len(tag.data)
    if tag.id ~= swfTAGS.defineBitsLossless and tag.id ~= swfTAGS.defineBitsLossless2 and len < 63 then
      writer:WriteU16(tag.id * 64 + len)
    else
      writer:WriteU16(tag.id * 64 + 63)
      writer:WriteU32(len)
    end
    writer:Write(tag.data)
  end
end
function swfLoad(filename)
  local oreader
  local reader = swfparse.swfStdioReader_t(filename)
  if reader:GetError() ~= 0 then
    reader:delete()
    return
  end
  local swf = {
    tags = {}
  }
  local hdr = reader:Read(3)
  if hdr ~= "CWS" and hdr ~= "FWS" then
    print("BAD SWF HEADER")
    return
  end
  print(hdr)
  swf.version = reader:ReadU8()
  print("VERSION", swf.version)
  swf.len = reader:ReadU32()
  print("LEN", swf.len)
  if hdr == "CWS" then
    print("COMPRESSED")
    swf.compressed = 1
    oreader = reader
    reader = swfparse.swfZReader_t(oreader)
    if reader:GetError() ~= 0 then
      reader:delete()
      oreader:delete()
      return
    end
  end
  swf.rect = swfRectRead(reader)
  swf.frameRate = reader:ReadU16()
  swf.frameCount = reader:ReadU16()
  swf.tags = swfTagsRead(reader, swf.len)
  if SetProgress then
    SetProgress()
  end
  local error = reader:GetError() ~= 0
  reader:delete()
  if oreader then
    oreader:delete()
  end
  if error then
    return
  end
  return swf
end
function swfSave(swf, filename)
  local owriter
  local writer = swfparse.swfStdioWriter_t(filename)
  if writer:GetError() ~= 0 then
    writer:delete()
    FXAsk("Cannot open file for writing, check the directory or file isn't 'write protected'", "OK")
    return
  end
  if swf.compressed then
    writer:Write("CWS")
  else
    writer:Write("FWS")
  end
  writer:WriteU8(swf.version)
  writer:WriteU32(0)
  if swf.compressed then
    print("COMPRESSED")
    owriter = writer
    writer = swfparse.swfZWriter_t(owriter)
    if writer:GetError() ~= 0 then
      writer:delete()
      owriter:delete()
      return
    end
  end
  swfRectWrite(swf.rect, writer)
  writer:WriteU16(swf.frameRate)
  writer:WriteU16(swf.frameCount)
  swfTagsWrite(swf.tags, writer)
  local error = writer:GetError() ~= 0
  local len = writer:GetPos()
  if owriter then
    writer:delete()
    writer = owriter
    owriter = nil
    len = len + 8
  else
  end
  print("LEN", len)
  writer:Seek(4)
  writer:WriteU32(len)
  writer:delete()
  if error then
    return
  end
  return swf
end
return 1
