# EchoFeed Web

[![CI](https://github.com/kuebyte/echofeed-web/actions/workflows/ci.yml/badge.svg)](https://github.com/kuebyte/echofeed-web/actions/workflows/ci.yml)
[![React](https://img.shields.io/badge/React-19.1-61DAFB.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6.svg)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.2-646CFF.svg)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-3.4-06B6D4.svg)](https://tailwindcss.com/)
[![License](https://img.shields.io/badge/License-Apache%202.0-orange.svg)](LICENSE)

**EchoFeed Web** 是 EchoFeed 内容社区平台的官方前端 Web 应用，基于 **React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS 3.4 + shadcn/ui + TanStack Query 5 + Zustand 5** 构建，采用现代居中三栏社交时间线设计，覆盖多场景推荐 Feed、动态详情与楼中楼评论、富媒体创作台、月度贡献榜与圈子广场、个人中心与互动提醒等完整 5 屏业务流。

- **配套后端微服务仓**：[kuebyte/echofeed](https://github.com/kuebyte/echofeed)（Java 21 / Spring Cloud Alibaba 2025 五微服务平台 + 一键 Docker 编排）
- **通用后端基础库**：[kuebyte/java-base](https://github.com/kuebyte/java-base)（`io.github.kuebyte:base-bom:0.1.0`）

<p align="center">
  <img src="docs/assets/preview-feed.png" alt="EchoFeed Web 推荐时间流主页" width="100%" />
</p>

---

## 界面预览（5 屏完整交互）

| 精选频道 · 原生视频流 | 动态详情 · 楼中楼评论 |
| :---: | :---: |
| <img src="docs/assets/preview-featured.png" alt="精选频道与视频播放" width="100%" /> | <img src="docs/assets/preview-post-detail.png" alt="动态详情与多级评论流" width="100%" /> |
| **月度贡献榜 · 公开圈子广场** | **富媒体创作台 · 实时预览** |
| <img src="docs/assets/preview-leaderboard.png" alt="社区月度贡献榜与圈子广场" width="100%" /> | <img src="docs/assets/preview-composer.png" alt="图文视频模板创作台" width="100%" /> |

<p align="center">
  <img src="docs/assets/preview-reminders.png" alt="互动消息提醒与个人中心" width="100%" />
  <br/>
  <sub>互动未读提醒、评论一键定位与创作者名片</sub>
</p>

---

## 1. 技术栈与工程亮点

| 维度 | 选型与实现要点 |
| --- | --- |
| 框架与路由 | **React 19.1** + **TypeScript 5.8** + **Vite 6.2** + **React Router 7** + **pnpm 11** |
| 视觉与组件体系 | **Tailwind CSS 3.4** + **Radix UI / shadcn/ui** + **Lucide Icons** + **Sonner**（居中三栏极简布局，桌面端左侧 `210px` 导航 + 中间内容栏 + 右侧轻辅栏，移动端自动切换顶部条与底部 5-Tab） |
| 数据请求与状态 | **TanStack Query v5**（统一 `queryKeys` 工厂、乐观点赞更新与缓存失效）+ **Zustand v5**（登录态 / 空间态持久化 + HTTP 单飞 401 自动刷新 Token） |
| 64 位长整型协议 | 全量业务 ID 保持 `StringID`（`string`），避免 JavaScript `Number` 精度截断 |
| 媒体直传与幂等 | MinIO / S3 预签名 `PUT` 直传（实时进度回调 + 服务端签名 `headers` 透传、视频首帧自动抽帧）；发帖附带 UUID v4 `X-Idempotency-Key`，评论附带 UUID v4 `clientRequestId` |
| 行为埋点反馈闭环 | 批处理上报 + `IntersectionObserver` 曝光追踪（可见 ≥50% 持续 1s 去重上报）+ 有效阅读 / 活跃停留时长统计 + `pagehide` / `visibilitychange` `keepalive` 冲刷 |

---

## 2. 5 屏功能总览

| 屏幕 | 路由 | 核心能力 |
| --- | --- | --- |
| **Feed 社交时间流** | `/`（推荐）、`/featured`（精选） | 居中 `640px` 单列时间流 + 右侧 `290px` 发现栏：推荐/精选切换（新内容红点与换一批）、话题筛选 Chips、内置快捷发帖框 `QuickComposer`、自适应真实媒体网格 `PostMediaGrid`（纯文 / 单图 / 2~9 图灯箱 / 16:9 原生视频播放器）、乐观点赞与曝光点击埋点、右侧实时搜索 / 圈子切换 / 活跃榜 |
| **动态详情与评论流** | `/posts/:id`（支持 `?scene=&commentId=`） | 居中 `660px` 阅读区 + 右侧 `280px` 上下文栏：作者编辑/删除菜单、完整正文与媒体播放（视频 ≥80% 触发完读埋点）、3 秒有效阅读与停留时长上报、全宽评论输入框与楼中楼二级评论流（热度/最新排序、匿名评论、点赞、删评、`?commentId=` 定位高亮） |
| **创作台** | `/compose`、`/compose/:id` | 图文帖（最多 9 图拖拽直传 MinIO 与设封面）、纯文字模板卡（模板组 + 素纸预设 + Canvas 自动合成封面）、视频帖（直传 + 自动读时长与截首帧封面）、话题标签（上限 3 个）、双频道 / 匿名 / 草稿 / 定时发布、右侧实时预览与编辑回填 |
| **月度贡献榜与圈子广场** | `/leaderboard`、`/spaces` | 月度贡献榜（月份切换、空间 Top 3 领奖台、创作者贡献明细、本月精选内容、积分规则弹窗）与公开圈子广场（300ms 防抖搜索、创建圈子、加入/退出与切换当前激活空间 `X-Space-Id`） |
| **个人中心、消息与投稿** | `/profile`、`/reminders`、`/clues` | 居中 `680px` 单栏视图 + 右侧账号卡片：互动消息（全部已读、分类筛选、未读红点、一键定位评论）、个人资料（悬浮头像直传 MinIO、昵称简介编辑）、社区投稿线索（多图直传、关联话题、匿名开关与联系方式） |

---

## 3. 目录结构

```text
echofeed-web/
├── index.html
├── package.json
├── pnpm-workspace.yaml
├── vite.config.ts                # 三域开发代理配置（8080 / 8081 / 8086）
├── tailwind.config.ts
├── tsconfig.json
└── src/
    ├── api/                      # HTTP 封装（单飞 401 刷新）、各业务域接口与埋点上报器
    ├── components/
    │   ├── auth/                 # 纯净登录 / 注册弹窗（AuthModal）
    │   ├── comments/             # 评论列表、楼中楼与互动操作
    │   ├── composer/             # 创作台媒体上传、模板组与实时预览
    │   ├── feed/                 # 时间流卡片、媒体网格、快捷发帖与右侧发现栏
    │   ├── layout/               # 三栏响应式应用骨架（AppShell）
    │   ├── profile/              # 个人资料、互动提醒与投稿线索面板
    │   ├── spaces/               # 圈子广场与月度贡献榜组件
    │   └── ui/                   # 基于 Radix UI 的 shadcn/ui 基础组件
    ├── lib/                      # TanStack Query 客户端与样式工具
    ├── pages/                    # 5 大核心业务页面
    ├── stores/                   # Zustand 认证与当前空间状态管理
    └── types/                    # 对齐后端 OpenAPI 契约的 TypeScript 类型定义
```

---

## 4. 快速开始

### 前置环境
- **Node.js 22 LTS**
- **pnpm 11+**
- 本地或远端运行中的 [kuebyte/echofeed](https://github.com/kuebyte/echofeed) 后端微服务

### 安装依赖并启动开发服务器

```bash
git clone https://github.com/kuebyte/echofeed-web.git
cd echofeed-web
pnpm install
pnpm dev
```

默认监听 `http://127.0.0.1:5173`，`vite.config.ts` 已自动配置三域本地开发代理：

| 路径前缀 | 转发目标 | 对应微服务 |
| --- | --- | --- |
| `/api/v1/auth`、`/api/v1/users`、`/api/v1/user/verifyToken`、`/api/v1/spaces` | `http://127.0.0.1:8081` | `account-service` |
| `/api/v1/community`、`/api/v1/upload` | `http://127.0.0.1:8080` | `community-gateway` |
| `/api/v1/events` | `http://127.0.0.1:8086` | `event-collector` |

### 类型检查与生产构建

```bash
pnpm run typecheck
pnpm run build
pnpm run preview
```

---

## License

本项目基于 [Apache License 2.0](LICENSE) 开源。
