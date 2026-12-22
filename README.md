# 圣诞星云树网页版

这是原桌面版的纯浏览器版本。照片和摄像头画面只在访问者的设备上处理，不会上传到服务器。

## 本地预览

由于浏览器摄像头权限要求 HTTPS 或 `localhost`，请在项目目录运行：

```bash
python3 -m http.server 8080
```

然后访问 `http://localhost:8080`。手势识别所需的 MediaPipe 文件会在 GitHub Pages 部署时自动准备；仅本地预览时，其他交互可用，但摄像头手势需要先准备对应的本地模型文件。

## 个性化分享链接

在网站地址后使用查询参数定制主题、称呼、落款和初始场景：

- `?theme=pink|gold|ice`：粉色、金色或冰蓝主题
- `?to=小满&from=阿宁`：在画面和导出的贺卡上添加祝福语与落款
- `?mode=tree|scatter|focus&ornaments=1`：设置初始状态和彩灯

例如：`https://hcx330.github.io/christmas-star-cloud/?theme=pink&to=小满&from=阿宁&mode=tree&ornaments=1`

照片与摄像头画面只在访问者的设备中处理，不会上传到网站。MediaPipe 程序和模型在 Pages 构建时下载并随网站托管，不依赖运行时访问 jsDelivr 或 Google Cloud Storage。分享预览图片、页面描述和 favicon 由 `og-image.png`、页面元信息和 `favicon.svg` 提供。

## 部署到网站

将整个目录上传到任意静态网页托管平台，例如 GitHub Pages、Netlify 或 Vercel。

部署完成后，把生成的网址发到微信。点击后通常会由微信或电脑端处理；若微信内置浏览器不能打开摄像头，请使用右上角菜单选择“在浏览器中打开”。

## GitHub Pages 设置

仓库已包含 `.github/workflows/deploy-pages.yml`。在 GitHub 仓库中打开：

1. `Settings`
2. `Pages`
3. `Build and deployment` 下的 `Source` 选择 `GitHub Actions`

保存后访问：`https://hcx330.github.io/christmas-star-cloud/`
