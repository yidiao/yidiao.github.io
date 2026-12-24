# Yidiao 的个人站

首页、项目、工具箱和关于我共用一个静态站点。默认显示图片转文字 PDF，个人信息与项目文案可在 `main.js` 的 `sections` 和 `route()` 中维护。

## 本地使用

需要 Node.js 24 和现代浏览器。Windows 可双击 `启动个人站.cmd`，浏览器打开后保持命令行窗口运行。第一次从仓库克隆后启动需要联网安装依赖。也可以在项目目录运行以下命令。

```sh
npm ci
npm run build
npm run preview
```

打开终端打印的本机地址。请勿双击 dist/index.html，浏览器需要通过 HTTP 加载识别引擎。修改源文件时使用 `npm run dev`。改好后重新运行 `npm run build` 更新 dist。

## 扫描与导出

1. 拖入、粘贴或选择 JPG、PNG、WebP、BMP 图片。添加多张后可以调整顺序、旋转或删除。
2. 选择简体、繁体、英文或中英组合。跟随原图会保留图片比例。A4 和 Letter 自动适配横向或纵向。
3. 点击「开始转换」，核对提取出的文本，然后下载带隐藏文字层的 PDF。多张且关闭合并时，下载包含逐页 PDF 的 ZIP。也可以复制文字或保存 TXT。

图片和识别结果仅在浏览器中处理，不发往服务器。引擎和语言包来自同站的 `ocr/` 目录，浏览器可缓存模型。不要将个人图片或导出结果提交到仓库。大图处理时会缩放，受浏览器内存限制，建议长文档分批操作。手写、竖排、复杂表格和模糊照片的识别与选区位置可能有误。

## 验证

运行 `npm run build` 后执行 `npm test`，需要已安装 Chrome、支持中文的字体，或通过环境变量 BROWSER 指定 msedge。测试会创建中英样图，检查 PDF 渲染、文本提取、页序、ZIP 和手机布局，并将截图保存在本机 .test-output/ 下。

## GitHub Pages

仓库初始保持私有，提交代码不会触发发布。个人账户的 Pages 站点对互联网公开，即使源码仓库私有。GitHub Free 只能从公开仓库发布。请在决定公开网站后再执行下面的步骤。

1. 确认账号和仓库符合 [GitHub Pages 使用条件](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。
2. 在仓库 Settings → Pages 中将 Source 设为 GitHub Actions。
3. 在 Actions → Publish Pages → Run workflow 中选 main，勾选确认公开并运行。每次更新站点都需手动触发。

构建只发布 dist。相对路径可兼容个人域名和项目子路径。识别基于 Tesseract.js 和 Tesseract 语言数据，PDF 处理使用 pdf-lib，压缩包使用 fflate。
