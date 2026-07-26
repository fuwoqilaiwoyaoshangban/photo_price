# 数据库模型

## 核心关系

```mermaid
erDiagram
  STORE ||--o{ STORE_MEMBER : has
  USER ||--o{ STORE_MEMBER : joins
  STORE ||--o{ PRODUCT : owns
  PRODUCT ||--o{ PRODUCT_IMAGE : has
  PRODUCT ||--o{ MANUAL_PRICE : priced_by
  STORE ||--o{ RECOGNITION : scopes
  USER ||--o{ MANUAL_PRICE : creates
  USER ||--o{ RECOGNITION : performs
```

## 关键表

- `stores`：店铺 ID、唯一店铺码、名称。
- `store_members`：店铺与用户关系、角色；`store_id + user_id` 唯一。
- `users`：微信 `openid`、昵称和头像。
- `products`：必须关联店铺，可包含名称、条码、品牌和规格；条码只在店铺内唯一。
- `product_images`：商品样本图片、感知哈希或视觉向量、录入人。
- `manual_prices`：每次人工定价，不覆盖旧值；包含价格、币种、录入人和时间。
- `recognitions`：店铺范围内的查询任务、操作人、查询图片和匹配结果。
- `feedback`：误匹配或错误价格反馈。

## 约束

- 所有商品与识别查询必须带 `store_id` 索引。
- 查询商品详情时同时校验当前会话的店铺成员关系。
- 金额使用数据库 `Decimal`，接口层限制为正数和合理上限。
- 价格采用追加历史记录的方式，最新价格由 `created_at` 最大的一条得出。
