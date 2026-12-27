# 首页立体总图引擎（移植自 YHMX）

本目录下的 `.js` 文件移植自 [YHMX](https://github.com/Yhmx6/YHMX)（`src/architecture/diorama.js` 及其传递依赖、`src/section-plane.js`），保留原文件逻辑。

- **许可**：代码采用 [MIT License](./LICENSE)（Copyright (c) 2026 YHMX）。
- **不含 YHMX 的图片素材**：这里没有复制 YHMX 的预渲染 `.webp` 图、摄影图或海报（那些属于 CC BY-NC 4.0）。三座站点（雪线观测站、海岸环线、赤沙阵列）、列车、地形、水面反射与线稿后处理全部由代码实时生成。
- **类型检查**：这些 `.js` 文件带有 `// @ts-nocheck`，并已加入根目录 `tsconfig.json` 的 `exclude`。对上层组件暴露的接口由同目录的 `engine.ts` 提供严格类型。
- **上层封装**：`engine.ts` 包装原项目的 `createDiorama` 与 `composition` / `detailFrame` 取景函数，供 `src/lib/components/DioramaStage.svelte` 在桌面端动态导入。
