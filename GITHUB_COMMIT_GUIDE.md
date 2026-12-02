# Đưa toàn bộ dự án Zlash lên GitHub và build APK bằng Actions

## 1) Giải nén ZIP
Giải nén `ZlashMobile_TS_complete.zip`. Mở terminal tại thư mục có `package.json`.

## 2) Tạo repository và commit toàn bộ source
```bash
git init -b main
git add -A
git commit -m "feat: complete SWF editor codecs and Android CI"
git remote add origin https://github.com/<YOUR_USER>/<YOUR_REPO>.git
git push -u origin main
```
Nếu repo GitHub đã có README/license thì clone repo trước rồi chép toàn bộ nội dung dự án vào repo, sau đó `git add -A` và commit; tránh push force.

## 3) GitHub Actions
Workflow `.github/workflows/android.yml` chạy trên push, pull request và workflow_dispatch. Nó dùng Node 24, cài dependency bằng `npm ci`, chạy `npm run test:codecs`, `npm run build`, đồng bộ Capacitor và tạo APK debug.

## 4) Điều kiện Android
Repository phải chứa thư mục `android/` được tạo bởi `npx cap add android` và Gradle wrapper `android/gradlew`. Nếu ZIP chưa có Android project, chạy một lần:
```bash
npm ci
npm run build
npx cap add android
node scripts/apply-arm64.mjs
```
Commit thư mục `android/` và `gradle/wrapper` vào Git. Không commit `node_modules`, `dist`, `.gradle`, `local.properties`, keystore hay mật khẩu.

## 5) Tải APK
GitHub → Actions → chọn workflow run → Artifacts → `zlash-android-arm64-debug`.

## 6) Tạo release
Tạo tag `v1.0.0` rồi push:
```bash
git tag v1.0.0
git push origin v1.0.0
```
Workflow hiện upload artifact trong run. Muốn phát hành GitHub Release tự động, bổ sung bước `softprops/action-gh-release` và quyền `contents: write` sau khi kiểm thử signing/release keystore.
