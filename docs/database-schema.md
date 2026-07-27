# 数据库模型

## 核心关系

```mermaid
erDiagram
  MALL_STORE ||--o{ PRODUCT : scopes
  PRODUCT ||--o{ PRODUCT_IMAGE : has
  PRODUCT ||--o{ PRODUCT_PRICE : priced_by
  MALL_STORE ||--o{ RECOGNITION : scopes
  MALL_USER ||--o{ PRODUCT_PRICE : creates
  MALL_USER ||--o{ RECOGNITION : performs
```

## 关键表

- 商城的 `stores`、`store_members`、`users` 由商城 MySQL 维护，本服务通过 `store_id`、`user_id` 引用它们。
- `products`：本服务的识别商品映射，必须关联商城店铺；条码只在店铺内唯一。
- `product_images`：商品样本图片、感知哈希或视觉向量、录入人。
- `product_prices`：每次人工定价，不覆盖旧值；包含价格、币种、录入人和时间。
- `recognitions`：店铺范围内的查询任务、操作人、查询图片和匹配结果。
- `feedback`：误匹配或错误价格反馈。

## 约束

- 所有商品与识别查询必须带 `store_id` 索引。
- 查询商品详情时通过商城后端校验当前会话的店铺成员关系。
- 金额使用数据库 `Decimal`，接口层限制为正数和合理上限。
- 价格采用追加历史记录的方式，最新价格由 `created_at` 最大的一条得出。
