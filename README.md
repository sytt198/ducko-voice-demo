# DUCKO 诺丁鸭语音交互演示

打开首页点「听实验室简介」，或切换 EN 后点「Play lab intro」。导览和问答始终使用同一授权 AI 合成音色。「音色体验」中的三种样音只用于对比试听。

- 在线体验：https://sytt198.github.io/ducko-voice-demo/
- 源码：https://github.com/sytt198/ducko-voice-demo
- 产品需求：[PRD](DUCKO语音交互PRD.html)

## 两种问答模式

GitHub Pages 和双击版根据内置资料匹配答案，播放已审核的双语音频。可以试试「我想打印一个能弯折回弹的保护套，选什么材料？」或 “Why do these samples look different under another light?”

在[配置百炼知识问答](README_API.md#知识问答)的本机网页中，访客还能用自己的说法提问和追问。页面会提示哪些文字发往百炼。固定讲解、标准问法和播放控制仍在本地处理。只有检索得到依据的动态回答才会送去合成讲解语音。音色体验不改变正式讲解。

## 在线直接说话

1. 用正常的 Edge、Chrome 或 Firefox 打开在线网址。
2. 点击“点击说话”。首次使用会加载识别程序和模型，中文约44MB、英文约41MB，请等待“准备”完成。
3. 允许麦克风，说“介绍一下宁波诺丁汉大学”。
4. **说完点击“结束并发送”，随后显示文字并回答。** 这是整段识别，收音时不显示实时字幕。检测到停顿也会自动提交，最长15秒。
5. 再说“它在哪里”“再说一遍”“慢一点”，体验有限追问。

录音在浏览器中识别，不发送至语音云服务，不需要账号、API Key或Python。页面和模型加载完成后可继续本机处理；离线重新打开网页仍受浏览器缓存影响，不是完整PWA。

## 演示前自检

打开设置，选择“浏览器本地识别”，点击“识别示例提问”。它会真实识别一段预录的学校提问，再回答。随后再次打开设置，点击“识别示例追问”，应得到校园位置回答。自检不会打开麦克风，也不会把固定文字伪装成识别结果。

实际麦克风不出字时，在设置中查看可用麦克风并选择正确设备；录完后可回听刚才的提问，判断是否录到声音。回听音频只留在当前页面，刷新清除。

## 在本机运行

下载或克隆完整仓库，保留目录结构。

Windows安装Python 3.9或更新版本后，双击 `start_demo.cmd`，在打开的正常浏览器中演示。它会复用本机服务，默认地址为 `http://127.0.0.1:8770`。

Linux进入项目目录运行：

```bash
sh start.sh
```

打开 `http://127.0.0.1:8765`。未安装Python Vosk时，网页自动使用仓库附带的浏览器模型，不需要额外安装识别依赖。

如需使用Python本机识别：

```bash
sh setup_asr.sh zh
sh start.sh
```

详见 [Windows说明](README_WINDOWS.md)、[Python识别说明](README_ASR.md)、[浏览器识别说明](README_BROWSER_ASR.md)。不需要GPU或CUDA。

## 从问题到语音

1. 访客选择中文或 English。首页支持点击推荐问题、键入文本和麦克风输入。默认网页端使用浏览器 Vosk 识别所选语言。手动选择在线识别会把声音发送给浏览器语音服务。
2. `dialogue-engine.js` 处理常见指令、预设问法、关键词和有限的上下文。命中后从 `dialogue-data.js` 的 30 条双语内容中取答案。无法确定时使用明确的引导提示。
3. `interaction.js` 根据条目和语言读取 `audio[lang].guide`。正式播放与试听选项隔离，访客不需要百炼密钥。正式音频清单见 `audio/guide-v3/manifest.json`。文件名 warm 是兼容旧生成工具的后缀，正式合成语气均为 neutral。
4. 「按区域引导」提供五个网页主题。「导览演示」有实验室、数字制造、材料墙三个手动点位。现阶段未接机器人定位、移动或自动到点事件。
5. 音色体验使用 `samples.js`，本机可选合成服务也仅供体验。旧版 `audio/dialogue` 不参与当前问答。

GitHub Pages 采用审核过的固定答案。增加问法时需验证路由。改动答案必须重新生成对应语言的讲解音频，再一起更新数据与音频清单。不要提交复刻参考录音、音色 ID、工作空间或 API Key。

## 文件与开发

`index.html`为入口；`interaction.js`管理会话；`dialogue-engine.js`是问答规则；`dialogue-data.js`存答案、来源与音频；`browser-asr.js`调用浏览器Worker；`server.py`提供可选本机接口。

```bash
python -m unittest discover
node test_dialogue.cjs
python build_standalone.py
```

Node仅用于开发检查。生成的单文件内嵌图像和回答音频，但浏览器识别仍需要同目录的 `vendor/`、`models-browser/` 等资源；不能把HTML单独搬走后期待麦克风识别工作。

## 第三方文件

- Vosk Browser 0.0.8及Vosk中文、英文模型使用Apache 2.0许可证，原始许可证与来源分别保留在 `vendor/vosk-browser/`、`models-browser/`。
- 音频来源与参数保留在 `audio/` 的清单中。示例自检WAV由预设语音合成生成，不是个人录音。
- 角色图像与项目内容未因公开仓库而另行授予统一的开源许可；第三方文件遵循各自许可证。
