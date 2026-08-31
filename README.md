# dsh-splash · DSH 开机动画插件

给 **DSH（DeepSeek Desktop）** 使用的开机动画插件：默认提供一段 Canvas 粒子汇聚动画作为开屏，同时支持你上传自己的视频作为**个性化开屏**，随时切换、随时删除。

---

## ✨ 功能特性

### 默认 · 代码动画
- 零依赖 Canvas 2D 粒子螺旋汇聚动画（深空渐变背景 → 粒子收拢成光环 → 「DSH」辉光浮现 → 淡出）
- 内置三套配色：**极光 / 落日 / 紫罗兰**
- 动画时长可调（1s ~ 8s，仅对代码动画生效）
- 点击任意位置可**跳过**

### 自定义 · 个人视频
- 在设置面板一键**上传视频**（`mp4 / webm / mov`，≤ 50MB），下次启动自动播放
- 播放时全屏铺满（object-fit: cover），**完整播放一遍后自动淡出**（不循环、不占用动画时长）
- 可随时**删除**，恢复默认动画

### 双模式并存
- **自动**（默认）：有自定义视频就用视频，没有就用代码动画
- **仅动画**：强制使用代码动画，忽略已上传的视频
- **仅视频**：强制播放自定义视频（未上传时回退到代码动画）

---

## 📦 安装（Download & Install）

> 当前通过 GitHub 分发（未发布到 npm）。需要已安装 **DSH Desktop** 并创建了默认 profile。

1. 下载本仓库并解压。
2. 找到你的 DSH profile 目录（Windows 默认）：

   ```
   C:\Users\<你的用户名>\.dsh\profiles\desktop\node_modules
   ```

3. 把整个 `dsh-splash` 文件夹**复制**到上面的 `node_modules` 目录。
4. 编辑 profile 的 `package.json`（同目录 `..\package.json`），在 `dependencies` 中添加：

   ```json
   "dsh-splash": "^1.0.0"
   ```

   并在 `dsh.profile.bundles` 数组中追加一项：

   ```json
   "dsh-splash"
   ```

5. 重启 DSH Desktop，启动后即可看到开屏动画。

> 依赖的 DSH 官方包（`@deepseek-ai/dsh-client-runtime`、`@deepseek-ai/dsh-client-ui-slots`、`@deepseek-ai/dsh-host-webserver`）由 DSH 主程序内置，无需额外安装。

---

## ⚙️ 使用说明

开屏动画只在 DSH 启动（Web 端加载）时显示，不影响正常使用。

### 设置面板
进入 **DSH 设置 → Splash**：

| 设置项 | 说明 |
|---|---|
| 开屏模式 | 自动 / 代码动画 / 自定义视频 |
| 动画时长 | 1s ~ 8s，**仅代码动画**生效；使用视频时该设置隐藏 |
| 点击跳过 | 开启后点击任意处提前结束开屏 |
| 动画配色 | 极光 / 落日 / 紫罗兰（点击即自动保存，下次启动生效） |
| 自定义视频 | 选择并上传本地视频；已上传时显示「删除视频」 |
| 立即预览 | 在设置界面直接预览当前开屏效果 |

> 所有设置（模式、时长、跳过、配色）都会在改动时**自动保存**到本机 `~/.dsh-splash/config.json`，无需手动点击保存。
> 视频模式下不显示「动画时长」：视频完整播放一遍后自动淡出，不受时长限制。

---

## 🔒 隐私与安全

- **无任何密钥**：本插件不涉及 API Key、Token 或账号信息，配置里只有模式、时长等纯本地视觉设置。
- **本地存储**：配置与上传的视频仅保存在本机 `~/.dsh-splash/`，不会上传到任何服务器。
- **上传接口 CSRF 防护**：`POST/DELETE /splash/video`、`POST /splash/config` 均校验请求 Origin，拒绝跨源请求（返回 403）。
- **文件白名单**：仅接受 `mp4 / webm / mov` 扩展名，且 ≤ 50MB，防止任意文件写入。
- **静态资源方法限制**：`/splash/assets/*` 仅允许 `GET/HEAD`，其余方法返回 405。
- **路径穿越防护**：静态资源路由对 `..`、绝对路径等穿越尝试返回 403。
- 开屏动画与视频均通过 DSH 同源 webserver 提供，不产生跨域请求。

---

## 🛠 技术实现

- **host 端**（`lib/index.js`）：Cordis 插件，注册 `/splash/*` 路由 —— 静态资源、配置读写（持久化到 `~/.dsh-splash/config.json`）、视频上传/删除/流式播放。
- **client 端**（`lib/client.js`）：通过 `dsh.client` manifest 注入浏览器，启动时挂载全屏开屏层（最高 z-index），并在设置面板注册 `settings.section` 插槽。
- **动画核心**（`assets/splash/core.js`）：零依赖 Canvas 2D 粒子系统，`requestAnimationFrame` 驱动，随分辨率自适应粒子数量，自动适配 DPR。
- 全部手写、无构建步骤，`React.createElement` 渲染设置面板。

---

## 📁 目录结构

```
dsh-splash/
├── package.json          # 插件元信息 + bundle / client manifest
├── cordis.patch.yml      # 注册 splash bundle
├── lib/
│   ├── index.js          # host 端：路由 / 配置 / 视频管理
│   └── client.js         # client 端：开屏渲染 + 设置面板
├── assets/splash/
│   └── core.js           # Canvas 粒子动画核心
├── LICENSE               # MIT
└── README.md
```

---

## 📄 许可证

本项目以 **MIT License** 开源，详见 [LICENSE](./LICENSE)。
