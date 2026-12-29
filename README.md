# DUCKO · UNNC FabLab

[打开诺丁鸭导览](https://sytt198.github.io/ducko-voice-demo/kiosk/) · [English](https://sytt198.github.io/ducko-voice-demo/kiosk/?lang=en)

点击「听欢迎词 → 下一步」进入分区导览，或直接「语音提问」。右上角切换中英文。音色试听和语音设置在「更多」中，正式讲解与回答使用经授权的 AI 合成音色。

## 运行

GitHub Pages 从 main 根目录发布。首页只跳转到 kiosk/，保留语言选项。所有运行文件均在 kiosk/ 内。也可在仓库根目录运行以下命令，再用本机浏览器打开 http://127.0.0.1:8768/ 。

```
python -m http.server 8768 --bind 127.0.0.1 --directory kiosk
```

在平板上通过 HTTPS 打开，允许麦克风并安装到主屏幕。在「更多 → 语音设置」分别准备中英文语音。首次加载两种模型需要网络，缓存就绪后可离线导览。清除站点数据后需重新准备。

网页使用设备上的 Vosk 识别问题，通过内置双语资料匹配答案。访客录音留在当前设备，仅在主动保存时下载。请勿将录音原件、个人口令、密钥或内部项目压缩包放进公开仓库。

## 素材与许可

实验室全景及 CMF 实物墙来自项目资料。校园摄影 [Trent Building, UNNC](https://commons.wikimedia.org/wiki/File%3ATrent_Building_%28TRENT%29_of_the_University_of_Nottingham_Ningbo_China%2C_photographed_outside_the_campus_across_Nottingham_Lake.jpg) 由源義信拍摄，来自 Wikimedia Commons，遵循 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)，按屏幕尺寸裁切显示。

语音识别依赖与许可见 [Vosk 浏览器组件](kiosk/vendor/vosk-browser/PROVENANCE.md) 和[模型许可](kiosk/models-browser/LICENSE-2.0.txt)。
