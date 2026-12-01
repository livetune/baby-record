# 宝宝记录（baby-record）

移动端 H5，记录宝宝的 **喂奶（配方奶）**、**大小便**、**吃药**，每条记录都支持备注。全栈部署在 Cloudflare 上。

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | React 18 + TypeScript + Vite + React Router（纯手写移动端样式，无 UI 库） |
| 后端 | Cloudflare Pages Functions + Hono + Zod |
| 数据库 | Cloudflare D1（SQLite） |
| AI | Cloudflare Workers AI（默认 `@cf/openai/gpt-oss-120b`） |
| 鉴权 | Cloudflare Access（Zero Trust 邮箱白名单） |
| CI/CD | GitHub Actions → 执行 D1 迁移 + 部署 Pages |

## 功能

- **首页**：今日奶量、喂奶次数、大小便次数汇总；三个快捷按钮（显示距上次多久）；今日时间线
- **喂奶**：时间 + 奶量（步进器，常用值 60/90/120/150/180，记住上次奶量）+ 备注
- **大小便**：小便 / 大便；大便可选颜色（金黄、黄、黄绿、绿、其他）、性状、量 + 备注
- **吃药**：药名（预置 D3、AD、DHA 可一键选，也可在设置页增删常用药）、剂量与单位 + 备注
- **历史**：按天分组并显示当天汇总，可按类型筛选；点击记录可编辑或删除（删除支持撤销）
- **统计**：近 7/14/30 天的每日奶量、喂奶次数、大小便次数柱状图
- **设置**：宝宝昵称和生日（首页显示月龄）、常用药管理
- **AI 记录**：首页输入一句话（如“9点多拉了黄绿色的，有点稀；刚喝了120”），AI 拆成多条记录卡片，可逐条修改或移除，确认后才保存
- PWA：可“添加到主屏幕”；适配刘海屏安全区

## AI 记录

- 接口：`POST /api/ai/parse`，只做识别、不写库；前端确认后再调 `POST /api/records` 保存
- 模型在 `wrangler.toml` 的 `AI_MODEL` 中配置，改完重新部署即可
- 时间按北京时间理解，支持“刚刚 / 半小时前 / 9点多 / 下午3点”等说法
- 信息不全（如“喝了奶”没说多少）时会追问，不会编造

| 模型 | 套餐要求 | 说明 |
|---|---|---|
| `@cf/openai/gpt-oss-120b`（默认） | 免费套餐可用 | 已实测，单次 2–7 秒 |
| `@cf/deepseek-ai/deepseek-v4.1-flash-1017` | 需 Workers 付费套餐（$5/月） | 免费套餐调用会报错 5035 |

费用：Workers AI 每天免费 10,000 Neurons，每天 100 条记录以内基本用不完；免费套餐超额只会当天不可用，不会扣费。

本地开发时 AI 调用的是线上 Workers AI（需要 `wrangler login`），会消耗免费额度。

## 目录结构

```
├─ src/                    前端（React）
│  ├─ pages/               Home / History / Stats / Settings
│  ├─ components/          RecordForm、RecordList、Sheet、Chips
│  ├─ api.ts  utils.ts  context.tsx  styles.css
├─ server/app.ts           Hono API
├─ server/ai.ts            AI 解析（提示词、结果校验）
├─ functions/api/[[route]].ts  Pages Functions 入口
├─ shared/types.ts         前后端共享的 Zod 校验与类型
├─ migrations/             D1 迁移 SQL
├─ public/                 manifest、图标
├─ wrangler.toml
└─ .github/workflows/deploy.yml
```

## 本地开发

```bash
npm install
npx wrangler login
npm run db:migrate:local      # 初始化本地 D1
npm run build                 # wrangler pages dev 需要 dist 目录

# 终端 1：API（http://127.0.0.1:8788）
npm run dev:api
# 终端 2：前端（http://localhost:5173，/api 会代理到 8788）
npm run dev
```

用手机调试时，让手机和电脑连同一个 Wi-Fi，然后访问终端里显示的 `Network` 地址。

## 部署到 Cloudflare（首次）

### 待办清单

- [ ] 1. 登录 Cloudflare
- [ ] 2. 创建 D1 数据库，并把 `database_id` 填进 `wrangler.toml`
- [ ] 3. 创建 Pages 项目
- [ ] 4. 创建 Cloudflare API Token
- [ ] 5. 创建 GitHub 仓库，配置 Secrets，推送代码
- [ ] 6. 开启 Cloudflare Access 访问控制
- [ ] 7. 打开页面验证，并添加到手机主屏幕
- [ ] 8. （可选）绑定自定义域名

### 详细步骤

1. **登录 Cloudflare**（会自动打开浏览器授权）
   ```bash
   npx wrangler login
   ```

2. **创建 D1 数据库**
   ```bash
   npx wrangler d1 create baby-record
   ```
   把输出里的 `database_id` 替换掉 `wrangler.toml` 中的 `REPLACE_WITH_YOUR_D1_DATABASE_ID`。
   > ⚠️ 不替换的话 CI 部署会失败。

3. **创建 Pages 项目**
   ```bash
   npx wrangler pages project create baby-record --production-branch=main
   ```
   - 命令输出里会给出访问域名，一般是 `baby-record.pages.dev`。如果这个名字已被别人占用，会带一个随机后缀，请记下实际域名，第 6 步要用。
   - `wrangler.toml` 里的 D1 绑定会随部署自动生效，不需要在控制台手动绑定。
   - ⚠️ **不要**在 Cloudflare 控制台里把 Pages 项目和 GitHub 仓库关联（Connect to Git），否则会和 GitHub Actions 重复部署。本项目统一由 GitHub Actions 部署。

4. **创建 Cloudflare API Token**
   - Cloudflare 控制台 → 右上角头像 → My Profile → API Tokens → Create Token → Create Custom Token
   - 权限添加：**Account / Cloudflare Pages / Edit**、**Account / D1 / Edit**
   - 生成后复制 Token（只显示一次）
   - 另外记下 **Account ID**：在控制台首页 → Workers & Pages 页面的右侧栏可以找到

5. **创建 GitHub 仓库，配置 Secrets，推送代码**
   - 在 GitHub 新建一个空仓库（建议设为 **Private**），不要勾选初始化 README
   - 仓库 Settings → Secrets and variables → Actions → New repository secret，添加：
     - `CLOUDFLARE_API_TOKEN`：第 4 步生成的 Token
     - `CLOUDFLARE_ACCOUNT_ID`：第 4 步记下的 Account ID
   - 推送代码（必须先配好 Secrets，否则第一次 CI 会失败）：
     ```bash
     git init
     git add .
     git commit -m "init"
     git branch -M main
     git remote add origin https://github.com/<你的用户名>/baby-record.git
     git push -u origin main
     ```
   - 到仓库的 **Actions** 页面，确认 Deploy 工作流运行成功（绿色对勾）。之后每次 push 到 `main` 都会自动执行数据库迁移、构建并部署。

6. **开启访问控制（强烈建议）**

   不做这一步的话，任何知道网址的人都能查看和修改记录。

   Cloudflare 控制台 → Zero Trust（首次进入需要创建一个 team 名称，选 Free 套餐）→ Access → Applications → Add an application → Self-hosted：
   - Application domain：填第 3 步的域名 `baby-record.pages.dev`
   - 再加一条 `*.baby-record.pages.dev`，用来保护每次部署生成的预览地址
   - 如果绑定了自定义域名，也一起加上
   - Policy：Action 选 Allow，Include → Emails，填上家人的邮箱
   - 登录方式：One-time PIN（邮箱验证码）

   配置后只有白名单里的邮箱能访问，每条记录会自动带上记录人的邮箱。

7. **验证**
   - 用手机打开域名，输入邮箱收到的验证码后登录
   - 在「设置」页填写宝宝昵称和生日，常用药可以按需添加
   - iPhone：在 Safari 点「分享 → 添加到主屏幕」；安卓：在 Chrome 菜单里选「添加到主屏幕」

8. **（可选）绑定自定义域名**：Workers & Pages → baby-record → Custom domains。绑定后记得把新域名加入第 6 步的 Access 应用。

## 新增表结构变更

在 `migrations/` 下新建 `0002_xxx.sql`，push 后 CI 会自动执行。
