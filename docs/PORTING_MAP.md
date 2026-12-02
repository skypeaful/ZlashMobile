# Porting map

## Runtime pipeline

1. `ZlashEngine.open()` parses FWS/CWS/ZWS header and tag tree; version is retained as an unsigned SWF header byte (1–255) without a fixed version allow-list; unknown tags are preserved verbatim.
2. `collectScriptBlocks()` walks the root tags and nested `DefineSprite` tags.
3. `ZlashLuaRuntime` loads the original Zlash Lua assembler/compiler sources into Fengari.
4. A selected script is passed to `ActionsDesa` / `ActionsPrint` or `deflac`.
5. Edited source is passed to `ActionsAssemble` or `flac.flac.flac()`.
6. `ScriptBlock.commit()` patches only the owning tag payload, then `buildSWF()` serializes the tag tree and recompresses with the original FWS/CWS/ZWS signature.
7. Capacitor Filesystem writes the result to `Documents/Zlash`; Share opens the Android share sheet.

## Preserved code

- `original_lua/` is a byte-level source copy of all Lua files extracted from the uploaded archive.
- `public/lua/` contains only the three modules actually loaded by the editor plus original helper modules.
- `actions.lua`, `flac.lua`, and `deflac.lua` remain Lua source instead of being rewritten into an approximate TypeScript compiler.

## Compatibility adjustments

- `ActionsDesa`: make opcode metadata local and fix the `GetURL2` flags-only operand plus `GotoFrame2` optional SceneBias when bit 7 is set.
- `flac.lua`: supply Lua 5.1 `getfenv/setfenv` behavior and SWF binary primitive helpers. Replace unused standalone `io.stdout` output with a no-op host handle.
- `deflac.lua`: remove two early-return guards, repair the stack pop fallback variable, isolate global decompiler state for each run, and route `dbg()` messages to the TypeScript bridge instead of `io.stderr`.
- Browser WebView has no general filesystem `io` library; file access is performed in TypeScript/Capacitor.

## SWF parser notes

- Tag records use SWF short/long headers and preserve the original `longHeader` choice where possible. PlaceObject2 and PlaceObject3 ClipActions are enumerated; KeyPress is bit 17 in the 32-bit ClipEventFlags.
- `DefineSprite` retains its four-byte sprite/frame prefix and recursively parses its nested tag list.
- Unedited tag records are copied as-is (including unknown tags and original short/long header form); edited script payloads are committed into their original owning tags.
- `CWS` compression is decompressed/recompressed with zlib. `ZWS` uses LZMA1 raw data after the 17-byte SWF header; the 5-byte properties and compressed-length field are rebuilt on save.


## Deep tag codecs

- `shape-codec.ts`: DefineShape1–4, style arrays, gradients, bitmap fills, ShapeRecords and reusable glyph-shape records.
- `font-codec.ts`: DefineFont1–4, FontInfo1/2, FontName and FontAlignZones/FLOAT16.
- `text-codec.ts`: DefineText/2 and DefineEditText.
- `timeline.ts`: PlaceObject1–3, RemoveObject1/2, ClipActions and per-frame display-list snapshots; nested DefineSprite timelines are recursive.
- `tag-codecs.ts`: typed registry used by `ZlashEngine.decodeTag/updateTag`.
- `main.ts`: Tag Inspector accepts typed JSON payloads and displays root/nested timelines.

This map originally described the first deep tranche. The follow-up implementation now adds MorphShape1/2 geometry codecs, CSMTextSettings, editable FILTERLIST parameters, SVG vector/font/text previews and an ABC/AVM2 reader. See `docs/IMPLEMENTATION_STATUS.md` for the current scope and remaining boundaries.
