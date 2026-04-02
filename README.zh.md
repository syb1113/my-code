# Claude Code 2.1.88 Source Recovery

<p align="center">
  <img src="https://img.shields.io/badge/Bun-1.3.11-black?logo=bun" alt="Bun 1.3.11">
  <img src="https://img.shields.io/badge/Language-TypeScript-blue.svg" alt="Language">
  <img src="https://img.shields.io/badge/UI-Ink%20%2F%20React-orange.svg" alt="UI">
  
</p>

> 基于 Claude Code 2.1.88 版本

## 安装

### 1. 安装依赖

```bash
npm install
# 或使用 Bun
bun install
# 或使用 pnpm
pnpm install
```

### 2. 配置环境变量

复制环境变量示例文件：

```bash
cp .env.example .env
```

编辑 `.env` 文件，填入你的 GLM API Key：

```env
GLM_API_KEY=your-api-key-here
GLM_MODEL=glm-4
```

### 3. 启动应用

```bash
# 交互模式
npm start

# 或使用 Bun
bun --env-file=.env ./src/cli.tsx

# 命令行模式
npm start -- --print "你的问题"
```

---

## 免责声明

**非官方项目：** 本仓库并非 Anthropic 官方仓库，亦不代表其立场。

**研究用途：** 本项目仅供归档、结构分析与源码阅读，不应被视为官方开源项目。

**法律风险：** 如需二次发布或商用，请自行评估相关许可与法律风险。
