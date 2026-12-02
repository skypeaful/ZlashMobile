# Trạng thái triển khai SWF nâng cao

Cập nhật: 2026-12-02. Tài liệu này ghi nhận những gì đã có trong source và các giới hạn đã biết. Đây là bộ codec/editor và SVG preview, **không phải Flash Player hay bộ decompiler ActionScript 3 hoàn chỉnh**.

## 1. Bitmap SWF

Mã nguồn: `src/core/bitmap-codec.ts`, `src/core/shape-renderer.ts`.

- Nhận diện và giải mã tag bitmap `DefineBits` (6), `DefineBitsLossless` (20), `DefineBitsJPEG2` (21), `DefineBitsJPEG3` (35), `DefineBitsLossless2` (36), `DefineBitsJPEG4` (90).
- Lossless/Lossless2: BitmapFormat 3 (colormap, kể cả padding từng scanline), 4 (RGB15 ở Lossless), 5 (RGB32/ARGB ở Lossless2); tạo PNG RGBA. Với Lossless2, ARGB premultiplied được chuyển về straight alpha trước khi xuất PNG, kể cả palette.
- JPEG tags: hỗ trợ JPEGTables/DefineBits ghép bảng, dọn cặp EOI+SOI cũ; JPEG2/3/4 nhận diện JPEG, PNG và GIF89a được nhúng. Alpha plane zlib của JPEG3/JPEG4 chỉ ghép với JPEG, không áp nhầm vào PNG/GIF.
- JPEG3/JPEG4 có hai cách dùng: giữ JPEG cùng `alphaMaskDataUrl` để renderer SVG mask; hoặc truyền `BitmapDecodeOptions.decodeJPEG` (có sẵn `decodeJPEGInBrowser`) để raster hóa thành PNG có alpha gộp.
- `decodeSWFBitmapAssets()` duyệt tag tree và dựng bảng `BitmapAsset`; `shapeToSVGWithSWFBitmaps()` tiện lợi nối dictionary bitmap vào bitmap fill của Shape. Bitmap có ID lỗi được trả về trong `errors`, không âm thầm bỏ qua.

## 2. Font và text

Mã nguồn: `src/core/cff-codec.ts`, `src/core/harfbuzz-shaper.ts`, `src/core/shape-renderer.ts`.

- DefineFont1/2/3: dựng glyph paths từ ShapeRecords; DefineText/DefineText2 hiển thị glyph run với font, vị trí, advance và màu đã có trong tag.
- DefineFont4: đọc CFF1 Name-keyed và CID-keyed, CharStrings INDEX, Private DICT/local Subrs, Global Subrs, FDArray/FDSelect (format 0/3) và diễn giải phần lớn Type 2 path/hint/arithmetic/flex operators thường gặp thành đường Bézier SVG. `defineFont4ToRenderAsset()` chuyển DefineFont4 sang font asset preview.
- HarfBuzz: thêm dependency `harfbuzzjs`; `shapeTextWithHarfBuzz()` và `shapeTextPreviewSVG()` thực hiện shaping GSUB/GPOS, glyph positioning và outline paths cho font SFNT/OpenType TTF/OTF/TTC được cung cấp riêng. Có thể chọn script, language, direction và OpenType features.
- Giới hạn quan trọng: DefineFont4 của SWF chứa CFF program thô, không phải OpenType SFNT đầy đủ và không cung cấp Unicode cmap. Vì vậy CFF outline được preview theo glyph index (caller có thể cung cấp `codes`), còn HarfBuzz API hiện nhận TTF/OTF/TTC có cmap; chưa tự tạo cmap Unicode cho DefineFont4. Type 2 operators hiếm, seac/endchar composite, hinting thực thi và một số CFF biến thể có thể chưa dựng outline đúng. CFF2 không được hỗ trợ.
- Với DefineText, glyph run đã được SWF lưu sẵn nên preview giữ đúng glyph index/advance có trong tag; `textPreviewSVG()` là fallback chữ Unicode theo font engine của WebView, còn HarfBuzz cho shaping lặp lại có kiểm soát khi dùng font SFNT được cấp.

## 3. ABC / AVM2

Mã nguồn: `src/core/abc-reader.ts`, `src/main.ts`.

- Parser đọc ABC header, các pool (int/uint/double/decimal/string/namespace/namespace-set/multiname/float/float4 theo version), MethodInfo và optional defaults, Metadata, InstanceInfo, ClassInfo, ScriptInfo, Traits, MethodBody, exception table và trailing bytes.
- AVM2 decoder/disassembler giải mã operand U30/S32/S8/U8/S24, branch và lookupswitch cho opcode đã khai báo; opcode `0x79/0x7A` được phân biệt theo ABC version. Opcode chưa biết làm MethodBody đó giữ raw bytecode và gắn `decodeError`, không hủy toàn bộ tag.
- Writer `writeABC()` serialize lại ABC. Assembler `assembleAVM2Bytecode()` nhận danh sách instruction, tính lại branch/lookupswitch offsets sau khi thêm/xóa instruction. `replaceABCMethodInstructions()` dựng lại MethodBody và remap exception boundaries.
- `remapABCConstantPool()` hỗ trợ hoán vị old-index → new-index cho các constant pools, cập nhật các tham chiếu pool trong multiname, MethodInfo/optional defaults, Metadata, Traits, exception type/name và các opcode push tương ứng. Mapping phải là phép hoán vị hợp lệ; không tự động tạo hoặc xóa pool entry.
- DoABC Tag Inspector hiển thị ABC model JSON có thể sửa, disassembly từng method, `decompiledMethods` và `decompiledSource`. Khi Apply, editor gọi `writeABC()` để đóng gói lại DoABC. Người dùng có thể chỉnh `methodBodies[].instructions`, sau đó dùng assembler/writer để tạo bytecode mới.
- `decompileABCFile()` dựng ActionScript-like package/class/interface/trait signatures và thân hàm dạng pseudocode. Đây **không phải decompiler AS3 tương đương nguồn gốc**: control flow chưa tái cấu trúc đầy đủ thành if/while/for/switch, closure/scope/exception semantics và dynamic multiname chưa thể hiện đầy đủ; tên local và metadata có thể thiếu. Không nên biên dịch pseudocode thay thế trực tiếp cho bytecode gốc.
- Opcode chưa hỗ trợ vẫn được giữ raw; không thể sửa instruction bên trong MethodBody đó bằng đường assembler hiện tại cho đến khi opcode được khai báo đúng. Chưa có AVM2 verifier/runtime, và chưa bảo đảm mọi opcode vendor/private.

## 4. API chính

```ts
// Bitmap decode + Shape renderer
import { decodeSWFBitmap, decodeJPEGInBrowser } from './core/bitmap-codec';
import { decodeSWFBitmapAssets, shapeToSVGWithSWFBitmaps } from './core/shape-renderer';
const bitmap = await decodeSWFBitmap(35, jpeg3TagPayload, { decodeJPEG: decodeJPEGInBrowser });
const { svg, assets, errors } = await shapeToSVGWithSWFBitmaps(shape, swfTags);

// CFF / DefineFont4
import { parseCFFFont } from './core/cff-codec';
import { defineFont4ToRenderAsset, defineTextToSVG } from './core/shape-renderer';
const cff = parseCFFFont(defineFont4.fontData);
const fontAsset = defineFont4ToRenderAsset(defineFont4, optionalGlyphCodeMap);
const svgText = defineTextToSVG(defineText, { [defineFont4.characterId]: fontAsset });

// OpenType shaping (TTF/OTF/TTC; not raw SWF CFF)
import { shapeTextWithHarfBuzz, shapeTextPreviewSVG } from './core/harfbuzz-shaper';
const shaped = await shapeTextWithHarfBuzz(fontBytes, 'Xin chào', { language: 'vi', features: ['kern', 'liga'] });
const shapedSvg = await shapeTextPreviewSVG(fontBytes, 'Xin chào', { language: 'vi' });

// ABC / AVM2 editing
import { parseABC, decompileABCFile, assembleAVM2Bytecode, replaceABCMethodInstructions,
         remapABCConstantPool, writeABC } from './core/abc-reader';
const abc = parseABC(doABCData);
const sourceLike = decompileABCFile(abc);
const updatedBody = replaceABCMethodInstructions(abc.methodBodies[0], editedInstructions,
  { majorVersion: abc.majorVersion, minorVersion: abc.minorVersion });
abc.methodBodies[0] = updatedBody;
const outputABC = writeABC(abc);
```

## 5. Kiểm thử và phần chưa xác minh

- `tsc -p tsconfig.core-check.json --pretty false` — đạt.
- `tsc -p tsconfig.app-check.json --pretty false` — đạt.
- `npm run test:codecs` — 37 codec/timeline checks đạt (fixture/round-trip module-level).
- Chưa xác minh HarfBuzz WASM/runtime package trong Vite + Capacitor WebView vì dependency chưa được cài và chạy production bundle trong container. Test renderer kiểm tra adapter SVG với shaped glyph fixture, không phải test shaping bằng font thật.
- Chưa chạy corpus SWF quy mô lớn từ Adobe Animate/Flex/FlashDevelop/compiler bên thứ ba; chưa có so sánh hình pixel với Flash Player.
- Chưa build APK trong container: Node hiện tại 22.16.0 trong khi project yêu cầu Node >=24, dependency cài đặt chưa hoàn tất và Android SDK/Gradle toolchain chưa cấu hình. GitHub Actions cần được chạy trên repository thật để xác minh đầu cuối.
