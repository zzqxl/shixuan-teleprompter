# 是暄念稿器

一款给中文口播、配音和播客录制用的 Windows 提词器。按你说话的节奏翻句。念错一句，按 `M` 做个标记，整段录完再单独补那一句。

**[下载 Windows 版](https://github.com/zzqxl/shixuan-teleprompter/releases/download/v1.1.1/shixuan-teleprompter-v1.1.1-win-x64.zip)** · [网页备用版](https://github.com/zzqxl/shixuan-teleprompter/releases/download/v1.1.1/shixuan-teleprompter-v1.1.1-web.zip) · [全部版本与校验值](https://github.com/zzqxl/shixuan-teleprompter/releases) · [使用说明](docs/快速上手.txt)

![是暄念稿器白日模式，左侧按章节定位，中间显示当前句和后续内容](docs/images/day.png)

## 第一次录音

1. 把 Windows 压缩包完整解压到可写目录，双击 **是暄念稿器.exe**。保留旁边的「离线识别」文件夹。可先用内置的《给明天的自己留一段声音》试读。
2. 点左下角的麦克风。Windows 版可直接选择输入设备，也可跟随系统默认或系统通信设备。点「测试麦克风」并允许访问，确认电平后点「完成」，再点「试念」。测试和试念都不保存声音。
3. 选择「语音跟随」，等待就绪后开始录音。蓝色表示已经读过的部分。可以随时停下来想一想，整稿录制由你手动结束。
4. 口误时按 `M` 标记，继续往下念。录完在「录音与选句」里重录、试听各版本。点「听衔接」带上前后句，拖动波形两端微调后「保存并选用」。
5. 核对选中的句数，点「导出配音」。未选句会提示并跳过。原始录音会保留，导出另存新文件。

## 桌面版和网页备用版

| 功能 | Windows x64 | 网页备用版 |
| --- | --- | --- |
| 中文语音跟随 | 本机离线识别 | 手动翻句 |
| 导入或粘贴文稿 | DOCX、TXT、MD、SRT、VTT | 同左 |
| 录音、标记、逐句补录、版本试听 | 支持 | 支持 |
| 提词界面 | 日夜模式、全屏、镜像、置顶小窗 | 日夜模式、全屏、镜像 |
| 保存位置 | 解压目录里的「数据」和「录音」 | 当前浏览器的本地存储 |
| 导出 | 48 kHz 单声道 WAV、SRT、CSV、TXT | WAV，可单独下载 SRT、CSV |

Windows 包含 .NET 运行库与中文语音模型。电脑还需安装 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。网页备用版可用 Edge 或 Chrome 打开包里的 `shixuan-web.html`。网页和桌面使用独立的录音库。

网页端首次看不到设备名称时，点「获取设备名称」并允许访问。首次识别可能短暂连接默认输入，读取后会立即释放。插拔设备会更新列表，也可点「刷新设备」。指定的麦克风断开时，请重新选择，不会自动改用系统默认麦克风。

<details>
<summary>黑夜模式和语音跟随</summary>

![已读文字为浅蓝色，后续文字为白色](docs/images/night.png)

</details>

<details>
<summary>悬浮提词小窗</summary>

![悬浮提词小窗](docs/images/compact.png)

</details>

<details>
<summary>导入文稿和分句</summary>

![导入文稿面板](docs/images/import.png)

可拖入文件、选择程序旁「剧本」目录中的文稿，或直接粘贴正文。用单独一行的 `# 章节名` 划分章节。需要自己定义补录范围时，先把每句话放在一行，再勾选「每行一句」。

字幕导入只取文字，原有时间码会略过。导出的字幕使用本次配音的分句时间，方便之后剪视频。跟读识别用于定位，字幕文字来自文稿。遇到方言、连读或临场改词时，建议回听并检查切点。

</details>

## 快捷键

| 按键 | 作用 |
| --- | --- |
| `Ctrl + O` | 导入文稿 |
| `Ctrl + Enter` | 开始或结束录音 |
| `空格` | 试念，录制中暂停或继续 |
| `↑` / `↓` | 前后翻句，语音跟随录制时先暂停再定位 |
| `M` | 标记或取消标记 |
| `R` | 重录当前句，连续录制时先保存当前这一条 |
| `F11` / `Esc` | 切换全屏 / 退出专注模式或关闭面板 |

## 数据与备份

声音识别在本机运行。应用没有上传文稿和录音的功能。桌面版把原声写到 `录音/原始录音`，成品写到 `录音/导出`，文稿、设置和选句关系保存在 `数据/工作区`。迁移时把「录音」和「数据」一起复制，不要改动原始 WAV 的文件名。清理浏览器数据前请先导出网页录音。

## 从源码构建

使用 Windows x64、Node.js 22 或更高版本、.NET 8 SDK 和 PowerShell 7。仓库包含源码、示例稿和测试，模型由打包脚本从上游的固定版本下载。

```powershell
npm ci
npm test
npm run build
```

第三条命令生成 `dist/shixuan-web.html`，同时准备桌面版内嵌页面和图标。打包两个发行版可运行

```powershell
pwsh -File ./scripts/release.ps1
```

默认输出到 `dist/v1.1.1`。脚本会重新构建页面、运行测试、发布桌面程序，校验四个模型文件并生成两个 ZIP 及 SHA256SUMS.txt。如果已有解压后的「离线识别」目录，可以用 `-ModelDir` 指定这个目录。重复打包可传 `-OutputDir` 选择新目录。

- [模型来源与哈希](scripts/model.json)
- [跟读与定位](src/web/align.js) · [分段与导出](src/web/takes.js) · [补录与选版](src/web/mix.js)
- [Windows 窗口](src/Program.cs) · [流式识别](src/Engine.cs) · [本地存储](src/Workspace.cs)
- 麦克风界面测试使用模拟音频，不会采集真实声音。运行 `npm run build` 和 `npx playwright install chromium` 后，执行 `npm run test:mic`。
- 文档截图来自使用内置示例稿的界面，使用模拟桌面接口。需要重新生成时，先运行 `npx playwright install chromium`，然后运行 `npm run screenshots`。

## 许可

**个人可免费使用、学习、修改、编译和非商业分享。未经另行书面许可不得商用。**

分享时请保留许可和版权声明，标明所做修改。你自己的文稿和录音仍由你持有相应权利。完整条款见 [LICENSE](LICENSE)，第三方组件和模型见 [THIRD_PARTY.md](THIRD_PARTY.md)。

For personal, noncommercial use and modification. Commercial use requires prior written permission. See [LICENSE](LICENSE).
