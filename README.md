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
2. 默认选择「纯文字 PDF」。选择简体、繁体、英文或中英组合，点击「开始识别」。
3. 逐张检查识别结果，直接在文字框中修改。所有图片都有文字后，点击「下载纯文字 PDF」。正文使用嵌入字体，按 A4 或 Letter 自动换行和分页，每张图片从新页开始。文件中不含图片。
4. 如果需要保留照片或表格外观，在开始识别前选择「保留原图」。此模式为原图添加可搜索的文字层，不能直接编辑文字。

多张且关闭合并时，下载包含各份 PDF 的 ZIP。也可以复制全部文字或保存 TXT。图片、校对内容会在清空或刷新后丢失，请先下载。

图片和识别结果仅在浏览器中处理，不发往服务器。引擎和语言包来自同站的 `ocr/` 目录，浏览器可缓存模型。不要将个人图片或导出结果提交到仓库。大图处理时会缩放，受浏览器内存限制，建议长文档分批操作。手写、竖排、复杂表格和模糊照片的识别与选区位置可能有误。

## 验证

运行 `npm run build` 后执行 `npm test`，需要已安装 Chrome、支持中文的字体，或通过环境变量 BROWSER 指定 msedge。测试会创建中英样图，检查 PDF 渲染、文本提取、页序、ZIP 和手机布局，并将截图保存在本机 .test-output/ 下。

## GitHub Pages

访问 [Yidiao 的个人站](https://yidiao.github.io/)。仓库和网站均公开，切勿提交个人资料、密钥或扫描文件。提交代码不会自动更新线上站点。

1. 在本地验证改动并推送到 main 分支。
2. 在 [Publish Pages](https://github.com/yidiao/yidiao.github.io/actions/workflows/pages.yml) 选择 Run workflow，选 main，勾选确认公开并运行。
3. 等待部署完成，打开站点检查新版本。发布源在 Settings → Pages 中配置为 GitHub Actions。

构建只发布 dist。相对路径可兼容个人域名和项目子路径。识别基于 Tesseract.js 和 Tesseract 语言数据，PDF 处理使用 pdf-lib 与 fontkit，压缩包使用 fflate。正文字体使用 Noto Sans SC 和 TC，OFL 授权说明随字体放在 ocr 目录中。
