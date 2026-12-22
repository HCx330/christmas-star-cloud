# 圣诞星云树网页版

这是原桌面版的纯浏览器版本。照片和摄像头画面只在访问者的设备上处理，不会上传到服务器。

## 本地预览

由于浏览器摄像头权限要求 HTTPS 或 `localhost`，请在项目目录运行：

```bash
python3 -m http.server 8080
```

然后访问 `http://localhost:8080`。

## 部署到网站

将整个目录上传到任意静态网页托管平台，例如 GitHub Pages、Netlify 或 Vercel。

部署完成后，把生成的网址发到微信。点击后通常会由微信或电脑端处理；若微信内置浏览器不能打开摄像头，请使用右上角菜单选择“在浏览器中打开”。

## GitHub Pages 设置

仓库已包含 `.github/workflows/deploy-pages.yml`。在 GitHub 仓库中打开：

1. `Settings`
2. `Pages`
3. `Build and deployment` 下的 `Source` 选择 `GitHub Actions`

保存后访问：`https://hcx330.github.io/christmas-star-cloud/`
