if not swfparse then
  local module, err = loadlib(EXEDIR .. "bind/lua5-swfparse.so", "init_lua_swfparse_State")
  if err then
    print(err)
    return
  else
    module()
  end
end
local i, v
local g = getfenv()
for i, v in pairs(swfparse) do
  g[i] = v
end
swfTAGS = {
  ["end"] = 0,
  ["showFrame"] = 1,
  ["defineShape"] = 2,
  ["freeCharacter"] = 3,
  ["placeObject"] = 4,
  ["removeObject"] = 5,
  ["defineBits"] = 6,
  ["defineBitsJpeg"] = 6,
  ["defineButton"] = 7,
  ["jpegTables"] = 8,
  ["setBackgroundColor"] = 9,
  ["defineFont"] = 10,
  ["defineText"] = 11,
  ["doAction"] = 12,
  ["defineFontInfo"] = 13,
  ["defineSound"] = 14,
  ["startSound"] = 15,
  ["defineButtonSound"] = 17,
  ["soundStreamHead"] = 18,
  ["soundStreamBlock"] = 19,
  ["defineBitsLossless"] = 20,
  ["defineBitsJpeg2"] = 21,
  ["defineShape2"] = 22,
  ["defineButtonCXform"] = 23,
  ["protect"] = 24,
  ["placeObject2"] = 26,
  ["removeObject2"] = 28,
  ["freeAll"] = 31,
  ["defineShape3"] = 32,
  ["defineText2"] = 33,
  ["defineButton2"] = 34,
  ["defineBitsJpeg3"] = 35,
  ["defineBitsLossless2"] = 36,
  ["defineEditText"] = 37,
  ["defineMovie"] = 38,
  ["defineSprite"] = 39,
  ["nameCharacter"] = 40,
  ["serialNumber"] = 41,
  ["generatorText"] = 42,
  ["frameLabel"] = 43,
  ["soundStreamHead2"] = 45,
  ["defineMorphShape"] = 46,
  ["defineFont2"] = 48,
  ["templateCommand"] = 49,
  ["generator3"] = 51,
  ["externalFont"] = 52,
  ["exportAssets"] = 56,
  ["importAssets"] = 57,
  ["enableDebugger"] = 58,
  ["doInitAction"] = 59,
  ["defineVideoStream"] = 60,
  ["videoFrame"] = 61,
  ["defineFontInfo2"] = 62,
  ["mx4"] = 63,
  ["scriptLimits"] = 65,
  ["setTabIndex"] = 66,
  ["reflex"] = 777,
  ["glyphNames"] = 778
}
local i, v
local revtags = {}
for i, v in pairs(swfTAGS) do
  revtags[v] = i
end
for i, v in pairs(revtags) do
  swfTAGS[i] = v
end
return 1
