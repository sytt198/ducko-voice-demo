# DUCKO · UNNC FabLab

[打开诺丁鸭导览](https://sytt198.github.io/ducko-voice-demo/kiosk/) · [English](https://sytt198.github.io/ducko-voice-demo/kiosk/?lang=en)

点击「听欢迎词 → 下一步」进入分区导览，或直接「语音提问」。右上角切换中英文。音色试听和语音设置在「更多」中，正式讲解与回答使用经授权的 AI 合成音色。

讲解和问答只使用孙老师授权的合成音色。理工学院中文资料保留全文检索、来源和语音提问。没有配套音频时显示文字，不调用设备普通话或试听音色。公开站默认不接入付费模型。维护人员可通过独立受控服务按需合成，在听校后再补充静态音频。不要将密钥、口令、原声或内部缓存提交到本仓库。

## 运行

GitHub Pages 从 main 根目录发布。首页只跳转到 kiosk/，保留语言选项。所有运行文件均在 kiosk/ 内。也可在仓库根目录运行以下命令，再用本机浏览器打开 http://127.0.0.1:8768/ 。

```
python -m http.server 8768 --bind 127.0.0.1 --directory kiosk
```

在平板上通过 HTTPS 打开，允许麦克风并安装到主屏幕。在「更多 → 语音设置」分别准备中英文语音。首次加载两种模型需要网络，缓存就绪后可离线导览。清除站点数据后需重新准备。

网页使用设备上的 Vosk 识别问题，通过内置双语资料匹配答案。访客录音留在当前设备，仅在主动保存时下载。请勿将录音原件、个人口令、密钥或内部项目压缩包放进公开仓库。

## 未收录问题及数据

本地知识库优先。未命中会先提示，只有点「同意联网搜索」才将本题关键词发给对应语言的维基百科。请求会暴露联网访问所需的 IP 等网络信息。网页显示「基于互联网搜索」、词条链接和查询时间。摘录来自维基百科贡献者，按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 标明出处，未经实验室审核。不能凭百科确认开放时间、收费和校内安排。搜索失败或断网时可继续本地导览。公网版不调用付费问答服务。

为发现内容缺口，应用在本机浏览器保留最近 30 天内最多 500 条未收录问答及处理状态，读写时清理。请避免提供个人信息。录音、已命中的对话和搜索历史不会自动汇总到服务器。设备负责人可手动导出或清除本机的未收录问答。清除站点数据也会移除记录和离线资源。

## 维护

从 main 新建分支，修改后用 Pull Request 提交审核。更新静态文件要同步修改 `kiosk/sw.js` 中的 RELEASE 和资源清单。先测试双语已知问题、未收录提示、拒绝联网、真实搜索和断网重开。主分支变更会发布。只提交经审核的网页成品，勿在这里直接维护原始知识库。

## 素材与许可

实验室全景及 CMF 实物墙来自项目资料。校园摄影 [Trent Building, UNNC](https://commons.wikimedia.org/wiki/File%3ATrent_Building_%28TRENT%29_of_the_University_of_Nottingham_Ningbo_China%2C_photographed_outside_the_campus_across_Nottingham_Lake.jpg) 由源義信拍摄，来自 Wikimedia Commons，遵循 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)，按屏幕尺寸裁切显示。

语音识别依赖与许可见 [Vosk 浏览器组件](kiosk/vendor/vosk-browser/PROVENANCE.md) 和[模型许可](kiosk/models-browser/LICENSE-2.0.txt)。
