# Zlash Mobile — test report

## Core project checks run in the available container

```text
tsc -p tsconfig.core-check.json --pretty false
tsc -p tsconfig.app-check.json --pretty false
npm run test:codecs
```

Result: **37 codec/timeline checks passed**, plus both TypeScript project checks passed. Test fixtures cover:

- DefineShape1/2/3/4, RECT/MATRIX, edge records, fill winding, gradients and LINESTYLE2.
- DefineText/2, DefineEditText, DefineFont1/2/3/4, FontInfo/Info2, FontName and FontAlignZones.
- CSMTextSettings, MorphShape/MorphShape2, editable MorphFillStyle/MorphLineStyle/ShapeRecords and geometry interpolation.
- All eight standard FILTER IDs, field edits, encode/decode round-trips and PlaceObject3 integration.
- SWF bitmap Lossless/Lossless2 RGB15/RGB32/palette alpha, JPEG/JPEG2/JPEG3/JPEG4, embedded PNG/GIF89a, JPEGTables compatibility, alpha-plane merge/mask and legacy JPEG marker cleanup.
- CFF1 Name/CID CharStrings fixtures, Type 2 outlines and flex-family curve generation. This is fixture coverage, not a full commercial CFF font corpus.
- ABC constant pools, S32 signed boundaries, versioned Float/Float4/Decimal opcodes, MethodInfo/defaults, Metadata, Instance/Class/Script info, Traits, MethodBody, exception data, AVM2 decode, bytecode edit, branch/exception remap, pool remap and ABC writer round-trip.
- ActionScript-like source reconstruction, SVG vector/bitmap/gradient paths, font glyph rendering and HarfBuzz positioned-glyph SVG adapter.
- PlaceObject2/3, ClipActions KeyPress, root/nested timelines and sprite labels.

## Not verified end-to-end here

- Actual `harfbuzzjs` WASM execution with font files in Vite and Capacitor WebView. Current automated test verifies the shaped-glyph-to-SVG adapter with a fixture, not full GSUB/GPOS execution on a real font.
- DefineFont4 raw CFF has no Unicode cmap in SWF. CFF glyph-index rendering is implemented; HarfBuzz shaping currently expects a standalone SFNT/OpenType TTF/OTF/TTC file. CFF2 and complete Type 2 operator coverage are not claimed.
- Decompiled ActionScript-like output is conservative pseudocode; no full source-equivalent decompiler or AVM2 verifier/runtime. Unsupported AVM2 opcodes preserve raw MethodBody bytes and prevent reassembling that body until supported.
- Differential testing against a large corpus of SWF files from Adobe Animate/Flex/third-party compilers and exact Flash Player pixel equivalence.
- Actual `lzma1@0.8.0` behavior inside Vite/WebView. Previous ZWS tests used a temporary `xz`-backed raw-LZMA adapter.
- FLAC/DeFLAC execution through Fengari against a real ActionScript 2 corpus.
- Full Vite/Capacitor production build and APK generation. The container has Node 22.16.0 while the project requires Node 24+, and no configured Android SDK/Gradle toolchain. GitHub Actions uses Node 24 and Java 21 but still needs an actual GitHub run.
