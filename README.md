# Zlash Mobile — TypeScript / Android ARM64

Dự án port Zlash 1.0 từ bộ mã Lua được cung cấp sang ứng dụng mobile dùng TypeScript, Vite và Capacitor. Phần lõi AVM1/ActionScript giữ lại thuật toán Lua gốc, chạy trong Fengari (Lua 5.3 VM viết bằng JavaScript); xử lý cấu trúc SWF được viết lại bằng TypeScript để bỏ phụ thuộc `swfparse.so`.

## Chức năng đã port

- Mở SWF `FWS`, `CWS` (zlib) và `ZWS` (raw LZMA1), đọc header, frame, tag và `DefineSprite` lồng nhau; không giới hạn cứng số phiên bản SWF trong byte version 1–255.
- Hiển thị cây cấu trúc SWF và danh sách các khối script.
- Trích xuất/cập nhật mã trong `DoAction` (12), `DoInitAction` (59), `DefineButton` (7), `DefineButton2` (34, từng `BUTTONCONDACTION`) và `PlaceObject2` (26)/`PlaceObject3` (70, `ClipActions`, gồm KeyPress bit 17). Tìm script lồng trong `DefineSprite`.
- Decompile bytecode AVM1 sang mnemonic theo `ActionsDesa` + `ActionsPrint` gốc.
- Compile mnemonic sang bytecode AVM1 bằng `ActionsAssemble` gốc, có tùy chọn tối ưu Constant Pool.
- Compile ActionScript bằng `flac.lua` gốc và gọi phần decompiler `deflac.lua` sau khi mở lại hai early-return guard đang vô hiệu hóa hàm.
- Ghi lại SWF theo đúng định dạng đầu vào FWS/CWS/ZWS; sửa một tag không làm mất byte của tag không chỉnh sửa, kể cả tag chưa nhận diện và dạng header short/long ban đầu.
- Giao diện tối ưu cho màn hình điện thoại, chọn file bằng Android file picker, xuất vào `Documents/Zlash` và mở hộp thoại Share.

## Sơ đồ port

| Mã gốc | Thành phần port | Ghi chú |
|---|---|---|
| `actions.lua` | `src/core/lua-runtime.ts` + `public/lua/actions.lua` | Dùng lại mã gốc; sửa scope `info` trong `ActionsDesa`, sửa operand `GetURL2` và `GotoFrame2` (SceneBias bit 7). |
| `flac.lua` | `src/core/lua-runtime.ts` + `public/lua/flac.lua` | Dùng lại compiler; buộc `arg[0]=nil` để chạy buffer mode, cung cấp `getfenv/setfenv`, VFS, byte helper, host logger và kiểm tra namespace compiler. |
| `deflac.lua` | `src/core/lua-runtime.ts` + `public/lua/deflac.lua` | Bỏ hai `do return end` chặn decompiler; sửa biến local trong `pop()`, buộc buffer mode, cô lập môi trường mỗi lần decompile, kiểm tra hàm `deflac()` và thay IO debug bằng log. |
| `swf.lua` / `swfparse.lua` | `src/core/binary.ts`, `src/core/scripts.ts` | Thay parser/writer native bằng TypeScript; không còn phụ thuộc thư viện `.so`. |
| FOX UI trong `zlash.lua` | `src/main.ts`, `src/style.css`, `index.html` | Tái tạo luồng thao tác trên giao diện mobile. |

Các bản Lua gốc không chỉnh sửa để đối chiếu nằm trong `original_lua/`. Các bản Lua đã điều chỉnh để chạy trong WebView nằm ở `public/lua/`.

## Build APK cho ARM64

Yêu cầu: Node.js 24+, Android Studio phù hợp với Capacitor 9, Android SDK/Build Tools và JDK theo cấu hình Android Studio. TypeScript không tự sinh mã máy ARM64; Capacitor đóng gói phần web vào Android WebView. ABI filter `arm64-v8a` được thêm vào module Android sau khi tạo project.

Trên máy tính đã cài đủ Android toolchain, chạy ở thư mục dự án:

```bash
npm install
npm run build
npx cap add android
node scripts/apply-arm64.mjs
npx cap sync android
cd android
./gradlew assembleDebug
```

APK debug nằm tại:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Có thể mở thư mục `android/` bằng Android Studio để build hoặc ký APK release. Với release, cần cấu hình signing key trước khi chạy `./gradlew assembleRelease`.

## Chạy thử trên trình duyệt

```bash
npm install
npm run dev
```

Để tạo bản web production: `npm run build`.

## Port sâu Shape / Font / Text / Timeline

Dự án có thêm `src/core/swf-bits.ts`, `shape-codec.ts`, `font-codec.ts`, `text-codec.ts` và `timeline.ts`. Các codec được đăng ký trong Tag Inspector và có thể đọc/sửa JSON có kiểu rồi ghi lại vào payload tag.

- Shape: DefineShape/2/3/4; RECT, MATRIX, fills, gradients, bitmap fill, line styles, shape records và glyph outlines.
- Font: DefineFont1/2/3/4; FontInfo/FontInfo2, FontName, FontAlignZones (FLOAT16), glyph offsets/codes, metrics và kerning.
- Text: DefineText/2 và DefineEditText; glyph runs, text styles, layout và variable fields.
- Timeline: PlaceObject/2/3, RemoveObject/2, FrameLabel, ClipActions, ShowFrame và timeline lồng trong DefineSprite.
- Giao diện Tag Inspector cho phép sửa cấu trúc tag dưới dạng JSON; nút Timeline xem root timeline và sprite con.

Đây là bộ codec biên tập SWF và SVG preview, không phải Flash Player. Đã có MorphShape 46/84 có thể giải mã/chỉnh sửa/ghi lại, 8 loại FILTER có encoder tham số, bitmap decoder cho JPEG/JPEG3/JPEG4/PNG/GIF89a và Lossless/Lossless2, renderer SVG nối bitmap tự động, CFF1 outline parser cho DefineFont4, HarfBuzz shaping API cho font TTF/OTF/TTC và ABC/AVM2 reader-writer/assembler/remapper. DoABC Tag Inspector cho phép sửa ABC model và ghi lại. `decompileABCFile()` dựng ActionScript-like pseudocode, không phải decompiler tương đương mã nguồn gốc; xem `docs/IMPLEMENTATION_STATUS.md` để biết rõ ranh giới CFF/Unicode cmap, opcode chưa hỗ trợ và Flash runtime semantics.

Chi tiết API và ranh giới tương thích ở `docs/IMPLEMENTATION_STATUS.md` và `docs/DEEP_PORT_SHAPE_FONT_TEXT_TIMELINE.md`.

## Phạm vi tương thích và giới hạn

- Parser nhận ba signature chuẩn `FWS`, `CWS`, `ZWS`. Byte version được giữ nguyên và không bị chặn theo danh sách phiên bản cố định (1–255); `CWS` trước SWF 6 hoặc `ZWS` trước SWF 13 vẫn được thử giải mã nếu cấu trúc thực tế hợp lệ, kèm cảnh báo về phiên bản nén không chuẩn. Các tag chưa biết được bảo toàn nhị phân; schema tag mới của phiên bản tương lai không được tự suy đoán.
- `ZWS` dùng LZMA1 raw stream theo header SWF: compressed length, 5-byte properties và data stream. Khi lưu, dữ liệu được nén lại thành ZWS; `CompressedLength` chỉ đếm LZMA data sau header 17 byte. Dùng package `lzma1` (TypeScript, chạy browser) với giới hạn dictionary/output để tránh LZMA decompression bomb.
- Tag không nhận diện được giữ dưới dạng payload nhị phân nguyên gốc. Giới hạn an toàn mặc định cho mobile là 512 MiB uncompressed SWF và 256 MiB LZMA dictionary; có thể đổi qua `parseSWF(bytes, options)`. Parser từ chối giá trị giới hạn sai, kiểm tra output sau giải nén và chặn `FileLength` vượt giới hạn UI32 khi lưu.
- `ClipActions` được đọc từ PlaceObject2 và PlaceObject3. Bản ghi `KeyPress` dùng đúng `ClipEventKeyPress` bit 17. Kích thước `FileLength` được so với kích thước uncompressed chứ không so với byte count của file nén.
- Bộ AVM1 dùng lại mã Lua gốc. Đã sửa `GetURL2` để chỉ đọc/ghi byte flags; `GotoFrame2` chỉ đọc/ghi `SceneBias UI16` khi bit 7 bật. FLAC được nạp lại trong môi trường sạch cho từng lần compile; DeFLAC có hai early-return blocker được gỡ và `pop()` được sửa.
- Đây là công cụ chỉnh sửa SWF, không có Flash player/runtime. `DoABC` có thể sửa ABC structure/instruction đã giải mã, assembler cập nhật branch/lookupswitch và exception offsets, writer ghi lại ABC; remapper cập nhật tham chiếu constant-pool. Opcode chưa hỗ trợ sẽ giữ raw MethodBody và chưa thể sửa body đó qua assembler. ActionScript-like decompiler chỉ tạo pseudocode, không tái tạo nguyên vẹn control flow/semantics. Tag tương lai chưa có codec riêng vẫn được giữ nguyên. Cần kiểm thử thêm với SWF thực tế có opcode hiếm, `function2`, `try`, tag tương tác phức tạp và biến thể do công cụ bên thứ ba tạo.
- Kiểm tra đã chạy: type-check lõi/app TypeScript và 37 codec/timeline checks; FWS với version byte 1–255; CWS và ZWS round-trip; tag không biết/header long; sprite lồng nhau; ClipActions PlaceObject2/3 và giới hạn kích thước. Bài thử ZWS dùng adapter tạm dựa trên `xz`, chưa phải chạy trực tiếp package `lzma1` trong WebView. Fengari chưa được cài để chạy FLAC/DeFLAC end-to-end trên tập SWF thực tế; Android SDK/Gradle cũng không có và Node hiện tại thấp hơn yêu cầu Capacitor 9. Xem `docs/TEST_REPORT.md` để biết phạm vi xác minh.

## GitHub Actions / ARM64 APK

See [`GITHUB_COMMIT_GUIDE.md`](./GITHUB_COMMIT_GUIDE.md). The workflow at `.github/workflows/android.yml` runs codec tests and the web build, creates the Capacitor Android project when absent, applies the ARM64 ABI setting, and uploads the debug APK as an Actions artifact. The Android project is generated in CI; for local Android Studio use, run `npx cap add android` once and commit the generated `android/` project and Gradle wrapper.

## Advanced codec status

See [`docs/IMPLEMENTATION_STATUS.md`](./docs/IMPLEMENTATION_STATUS.md) for implemented codecs, APIs, test results and remaining limitations. MorphShape geometry and all eight filter parameter encoders are available; bitmap decoding, CFF1 glyph outlines, HarfBuzz shaping for standalone OpenType fonts, ABC writer/AVM2 assembler and constant-pool remapping are implemented with documented limits. ActionScript output remains conservative pseudocode, not a source-equivalent AS3 decompiler.
