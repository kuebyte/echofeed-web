import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 本地开发代理：将 C 端接口按服务域分发至对应微服务端口
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      // 用户中心：认证、资料、Token 实时校验与空间圈子管理
      "/api/v1/auth": {
        target: "http://127.0.0.1:8081",
        changeOrigin: true,
      },
      "/api/v1/users": {
        target: "http://127.0.0.1:8081",
        changeOrigin: true,
      },
      "/api/v1/user/verifyToken": {
        target: "http://127.0.0.1:8081",
        changeOrigin: true,
      },
      "/api/v1/spaces": {
        target: "http://127.0.0.1:8081",
        changeOrigin: true,
      },
      // 社区网关：Feed 推荐、帖子、点赞、评论、互动提醒、线索、贡献榜与对象存储直传预签名
      "/api/v1/community": {
        target: "http://127.0.0.1:8080",
        changeOrigin: true,
      },
      "/api/v1/upload": {
        target: "http://127.0.0.1:8080",
        changeOrigin: true,
      },
      // 埋点采集服务：曝光/点击/阅读/停留时长上报
      "/api/v1/events": {
        target: "http://127.0.0.1:8086",
        changeOrigin: true,
      },
    },
  },
});
