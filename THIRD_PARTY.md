# 第三方组件与署名

[个人非商业许可](LICENSE)适用于是暄念稿器的原创部分。下列第三方组件、模型和数据各自保留原许可，个人非商业条款不变更这些许可。

| 组件 | 用途 | 许可与说明 |
| --- | --- | --- |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) 2.0.4 | C# 接口与 Win x64 原生库 | [Apache-2.0](licenses/sherpa-onnx.txt) |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | 随原生包提供的推理运行库 | [MIT](licenses/ONNX-Runtime.txt) · [第三方说明](licenses/ONNX-Runtime-ThirdPartyNotices.txt) |
| [Microsoft WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4402.50) 1.0.4402.50 | Windows 桌面界面 | [许可](licenses/WebView2-LICENSE.txt) · [说明](licenses/WebView2-NOTICE.txt) |
| [.NET 8](https://github.com/dotnet/runtime) / [Windows Desktop](https://github.com/dotnet/winforms) | Windows 自包含版随附的运行库 | [运行库许可](licenses/dotnet-LICENSE.txt) · [桌面许可](licenses/dotnet-desktop-LICENSE.txt) · [说明](licenses/dotnet-NOTICES.txt) |
| [Lucide](https://lucide.dev/) 1.8.0 | 内嵌界面图标 | [ISC、MIT 等声明](licenses/Lucide.txt) |
| [pypinyin](https://github.com/mozillazg/python-pinyin) 0.55.0 | 用于跟读对齐的汉字同音索引 | [MIT](licenses/pypinyin.txt) |

## 可选的 AI 降噪

Windows 版可以调用 [DeepFilterNet](https://github.com/Rikorose/DeepFilterNet) 的独立命令行程序。两个发行包均不包含该程序或其模型。用户点击「安装 AI 降噪」后，应用从 [上游 v0.5.6](https://github.com/Rikorose/DeepFilterNet/releases/tag/v0.5.6) 下载 [Windows x64 文件](https://github.com/Rikorose/DeepFilterNet/releases/download/v0.5.6/deep-filter-0.5.6-x86_64-pc-windows-msvc.exe)，校验大小与 SHA-256 后保存。使用该组件请遵循上游许可与说明。

手动安装时，把同一文件保存到程序旁的 `可选组件/DeepFilterNet/deep-filter.exe`，重新打开念稿器。文件大小为 26,912,256 字节，SHA-256 为 `75e11fa16445f560cb6b021521ddb89e89270d13b83089705d98776f58fd7915`。组件缺失或校验不符时可使用快速模式。

## 离线语音模型

Windows 发行包使用 k2-fsa 发布的 [streaming Zipformer 中文模型](https://huggingface.co/k2-fsa/sherpa-onnx-streaming-zipformer-multi-zh-hans-2023-12-12)。上游模型卡标注 [Apache-2.0](licenses/sherpa-onnx.txt)。发行包从[固定版本](https://huggingface.co/k2-fsa/sherpa-onnx-streaming-zipformer-multi-zh-hans-2023-12-12/tree/ac54a23c9d106dfbd178be831329fabe261bac58)选择四个文件，仅重命名，保留原始内容。

| 发行包文件 | 上游文件 |
| --- | --- |
| `encoder.onnx` | `encoder-epoch-20-avg-1-chunk-16-left-128.int8.onnx` |
| `decoder.onnx` | `decoder-epoch-20-avg-1-chunk-16-left-128.onnx` |
| `joiner.onnx` | `joiner-epoch-20-avg-1-chunk-16-left-128.int8.onnx` |
| `tokens.txt` | `tokens.txt` |

[模型清单](scripts/model.json)记录来源、版本和 SHA-256 摘要。模型文件随 Windows 发行包提供，源码仓库不存储模型权重。网页备用版不包含模型。插画使用内置生图工具基于是暄的原创角色设计生成。

构建时使用 [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas) 生成程序图标，使用 [Playwright](https://github.com/microsoft/playwright) 获取文档截图。这两个开发工具不随程序分发。界面调用系统已有字体，未打包字体文件。
