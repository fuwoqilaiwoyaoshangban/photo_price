<<<<<<< HEAD
# Photo Price

拍照识别商品并展示参考价格的小程序项目骨架。

## 项目定位

用户打开小程序后拍摄商品照片，系统识别商品名称、品牌、规格等信息，再从内部价格库、历史识别记录和外部价格源中聚合出参考价格，最终展示价格区间、置信度和可比商品。

## 推荐技术栈

- 小程序端：微信小程序原生框架
- 后端：Node.js + TypeScript + Express
- 数据库：PostgreSQL + Prisma
- 缓存：Redis
- 图片存储：对象存储，例如腾讯云 COS、阿里云 OSS、S3
- AI 识别：先接第三方视觉/OCR/商品识别服务，后续沉淀自有商品库和向量检索
- 价格源：自建商品价格表 + 电商/商超/供应商接口 + 人工校正后台

## 目录结构

```text
photo_price/
  docs/                 产品、架构、接口、数据模型和路线图
  miniapp/              微信小程序前端骨架
  server/               Node/TypeScript API 服务骨架
```

## 核心流程

1. 用户拍照或从相册选择商品图片。
2. 小程序上传图片到后端。
3. 后端保存图片，调用识别服务提取商品候选信息。
4. 后端根据识别结果查询价格源并计算参考价格。
5. 小程序展示商品候选、价格区间、来源和置信度。
6. 用户确认或修正商品，修正结果进入训练/运营数据池。

## 快速开始

后端骨架：

```bash
cd server
npm install
cp .env.example .env
npm run dev
```

小程序端：

使用微信开发者工具打开 `miniapp` 目录，将 `miniapp/utils/config.js` 中的 `API_BASE_URL` 改成后端地址。

## 文档

- [产品需求](docs/product-requirements.md)
- [系统架构](docs/architecture.md)
- [接口契约](docs/api-contract.md)
- [数据库模型](docs/database-schema.md)
- [开发路线图](docs/roadmap.md)
=======
# photo_price
拍照识别商品价格
>>>>>>> 4451a42b94ace9f42d27193ddd421d4b2f65334f
