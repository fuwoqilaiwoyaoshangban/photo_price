# Photo Price

面向门店员工的微信小程序：拍照录入商品价格，再通过商品照片查询本店历史定价。

## 当前闭环

1. 员工首次进入小程序并设置店铺码；同店员工使用相同店铺码。
2. 在“录入商品”中拍照，填写可选商品名称和必填价格。
3. 后端保存商品图片、图片指纹和每次价格记录。
4. 其他员工在“拍照查价”中上传照片，系统只在当前店铺的商品库中匹配。
5. 命中后展示最新店铺价格和历史定价；未命中则带着照片进入录入表单。

`userId` 只记录操作人，数据隔离和共享均以 `storeId` 为准。当前 MVP 使用本地 JSON 持久化和感知图片指纹，生产环境应切换到 PostgreSQL、对象存储、微信登录及视觉向量检索。

## 技术栈

- 小程序端：微信小程序原生框架
- 后端：Node.js + TypeScript + Express
- MVP 存储：本地图片目录 + `server/data/catalog.json`
- 生产数据模型：PostgreSQL + Prisma
- 图片匹配：Sharp 感知哈希；后续替换为条码/OCR/视觉向量模型

## 快速开始

```powershell
cd server
npm.cmd install
Copy-Item .env.example .env
npm.cmd run dev
```

API 默认运行在 `http://localhost:3000`。使用微信开发者工具打开 `miniapp` 目录，并按真机联调环境修改 `miniapp/utils/config.js` 中的 `API_BASE_URL`。

## 文档

- [产品需求](docs/product-requirements.md)
- [系统架构](docs/architecture.md)
- [接口契约](docs/api-contract.md)
- [数据库模型](docs/database-schema.md)
- [开发路线图](docs/roadmap.md)
