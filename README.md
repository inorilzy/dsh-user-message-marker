# dsh-user-message-marker

[DeepSeek Harness](https://github.com/deepseek-ai/dsh) UI 插件：为你发送的消息气泡增强蓝色标注，并在输入框右上方提供「我的上一条」快捷回跳按钮。

## 功能

- **用户消息气泡高亮**：通过主题 token 覆写层（`--dsw-specific-bubble`）为你发送的消息气泡（含 `/goal` 等命令输入与 steering 消息）赋予更醒目的蓝色，同时适配浅色与深色主题。
- **「我的上一条」快捷跳转**：在输入框右上方、「回到底部」按钮正下方显示同色按钮，点击即可跳转到当前阅读位置之前你发送的上一条消息并短暂描边提示；连续点击可逐条回溯。
- **历史分页边界提示**：到达已加载的最早一条消息时自动滚到顶部并提示先点击「加载更早」；没有更早消息时高亮最早一条并提示。
- **无残留停用**：在插件列表中关闭或卸载插件后自动恢复默认气泡颜色并移除按钮与样式。

## 安装

打开 DeepSeek Harness 的 **插件 → 添加插件**，粘贴 [Releases](https://github.com/inorilzy/dsh-user-message-marker/releases) 页面中最新版本的 `.tgz` 安装包链接即可安装（例如 `v0.1.0`）：

```text
https://github.com/inorilzy/dsh-user-message-marker/releases/download/v0.1.0/dsh-user-message-marker-0.1.0.tgz
```

或直接将本仓库目录作为本地插件目录添加到 DeepSeek Harness。

## 兼容性

- DeepSeek Harness：`>=0.2.2-rc.5`
- 平台：Web / Desktop GUI

## 许可

[MIT](./LICENSE)
