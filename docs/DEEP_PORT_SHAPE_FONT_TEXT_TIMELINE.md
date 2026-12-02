# Port sâu Shape / Font / Text / Timeline

> Tài liệu này mô tả tranche Shape/Font/Text/Timeline ban đầu. Các nội dung từng ghi là chưa có đã được mở rộng trong tranche ngày 2026-12-02: MorphShape/Filter codec, bitmap SWF decode, CFF1 glyph outline, HarfBuzz OpenType API, SVG preview, ABC writer/AVM2 assembler và constant-pool remapper. Xem [`IMPLEMENTATION_STATUS.md`](./IMPLEMENTATION_STATUS.md) để biết trạng thái hiện tại; các giới hạn tại tài liệu lịch sử bên dưới không còn là trạng thái hiện hành.

Bản này bổ sung một lớp dữ liệu TypeScript riêng cho các tag hình học, glyph/font, text và display list. Hướng thiết kế bám theo cách chia `SWF`, `Tags`, `Tag` của `vpmedia/swf-read-write-as3`/`zeroswf`, nhưng codec được viết lại cho trình duyệt TypeScript: đọc payload theo từng record, giữ raw bytes cho tag chưa có decoder, rồi ghi lại thông qua registry.

## 1. Shape engine

Tệp: `src/core/swf-bits.ts`, `src/core/shape-codec.ts`.

Đã có codec cho DefineShape (2), DefineShape2 (22), DefineShape3 (32), DefineShape4 (83):

- RECT signed bit fields và MATRIX (scale, rotate/skew, translation).
- Shape4 edge bounds và flags: winding rule, non-scaling stroke, scaling stroke.
- Solid, linear/radial/focal gradient, bitmap fill.
- LineStyle và LineStyle2, bao gồm cap/join, miter limit, fill paint và stroke flags.
- StyleChange, moveTo, FillStyle0/1, LineStyle, NewStyles; straight/curved edge; EndShapeRecord.
- Cùng bộ SHAPE record được dùng để đọc/ghi glyph trong DefineFont.

Trạng thái cập nhật: DefineMorphShape/2 và SVG vector preview đã được thêm trong `morph-codec.ts` và `shape-renderer.ts`. SVG là preview độc lập, chưa phải Flash display-list renderer; xem tài liệu trạng thái hiện hành để biết các giới hạn.

## 2. Font engine

Tệp: `src/core/font-codec.ts`.

- DefineFont (10): offset table và glyph SHAPE array.
- DefineFont2 (48), DefineFont3 (75): name/language, glyph offsets, code table, glyph outlines, advances, bounds và kerning.
- DefineFont4 (91): flags, font name, raw embedded CFF bytes; CFF không được giải nén/decompile.
- DefineFontInfo (13), DefineFontInfo2 (62): code map và language code.
- DefineFontName (88): font/copyright strings.
- DefineFontAlignZones (73): ZoneRecord, FLOAT16 alignment coordinate/range và X/Y mask.

`DefineFontAlignZones` có số record theo glyph count của DefineFont3. Vì tag không ghi glyph count riêng, codec đọc các ZoneRecord tới hết payload và kiểm tra cấu trúc từng record. `ZlashEngine` cũng kiểm tra liên kết font ID ↔ glyph count khi cập nhật FontInfo/FontAlignZones nếu tìm được font đích trong movie.

## 3. Text engine

Tệp: `src/core/text-codec.ts`.

- DefineText (11) và DefineText2 (33): RECT, MATRIX, glyph bits/advance bits, text records, font/color/offset/height và glyph runs.
- DefineEditText (37): flags, font/font class, color, max length, layout, variable name và initial text.

Trạng thái cập nhật: CSMTextSettings (74) đã có codec; DefineText glyph runs có SVG glyph-outline preview khi caller resolve font. TLF, line breaking/metrics hoàn chỉnh và Flash Player rendering vẫn ngoài phạm vi.

## 4. Timeline / Display List

Tệp: `src/core/timeline.ts`.

- PlaceObject (4), PlaceObject2 (26), PlaceObject3 (70): depth, character, matrix, color transform, ratio, name, clip depth, class name, blend mode, bitmap cache, visibility, opaque background, filters và ClipActions.
- PlaceObject3 đã decode/encode cấu trúc FILTERLIST cho cả 8 filter chuẩn; từng tham số có thể thay đổi qua FilterRecord. Chưa có panel UI riêng cho filter; Tag Inspector dùng JSON model.
- ClipActions parse/write; KeyPress dùng `ClipEventKeyPress` bit 17 và tách KeyCode khỏi action bytes.
- RemoveObject (5), RemoveObject2 (28), FrameLabel (43), DoAction/DoInitAction được đưa vào timeline operations.
- ShowFrame kết thúc frame; display list được snapshot theo depth; DefineSprite (39) được duyệt đệ quy để lấy timeline con.

Timeline hiện là bộ phân tích và dữ liệu điều khiển display list, không phải Flash renderer/player. Những control tags khác chưa có model riêng vẫn được giữ trong `operations[].kind='other'`.

## 5. Registry và giao diện

`src/core/tag-codecs.ts` đăng ký codec bằng tag ID, cho phép `ZlashEngine.decodeTag()` và `updateTag()` dùng chung một đường đọc/ghi có kiểu. Những tag chưa đăng ký vẫn trở về raw payload và không bị tự đoán schema.

Giao diện thêm Tag Inspector: bấm tag trong cây cấu trúc để xem/chỉnh JSON có kiểu, `Apply JSON` ghi ngược payload. Mảng byte được trình bày dưới dạng `{ "$bytes": [...] }`. Nút Timeline xem root frames và nested sprites; chọn DefineSprite hiển thị timeline con ở chế độ chỉ đọc.

## 6. Kiểm thử

Chạy:

```bash
npm run test:codecs
```

Test runner biên dịch test codec độc lập rồi tạo stub module cho `fflate`/`lzma1` vì các bài test Shape/Font/Text/Timeline không gọi chức năng nén. Đây không phải bài kiểm thử CWS/ZWS. Kiểm tra TypeScript core và app có thể chạy bằng:

```bash
tsc -p tsconfig.core-check.json
tsc -p tsconfig.app-check.json
```

Full build Vite/Capacitor và APK cần cài dependencies thật, Node/Android toolchain phù hợp.

## 7. Nguồn đối chiếu

- `https://github.com/vpmedia/swf-read-write-as3/tree/master/zeroswf`
- Adobe SWF File Format Specification: `https://open-flash.github.io/mirrors/swf-spec-19.pdf`
- Open Flash/Ruffle typed tag models: `https://open-flash.github.io/documentation/swf/tags/` và `https://github.com/ruffle-rs/ruffle/tree/master/swf`
