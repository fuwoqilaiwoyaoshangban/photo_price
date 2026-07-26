# 数据库模型

## 核心表

### users

- `id`
- `openid`
- `nickname`
- `avatar_url`
- `created_at`

### recognitions

- `id`
- `user_id`
- `image_url`
- `thumbnail_url`
- `status`
- `top_product_id`
- `raw_result`
- `created_at`
- `updated_at`

### recognition_candidates

- `id`
- `recognition_id`
- `product_id`
- `name`
- `brand`
- `category`
- `spec`
- `confidence`
- `rank`
- `created_at`

### products

- `id`
- `barcode`
- `name`
- `brand`
- `category`
- `spec`
- `image_url`
- `created_at`
- `updated_at`

### price_sources

- `id`
- `name`
- `type`
- `base_url`
- `enabled`
- `created_at`

### price_snapshots

- `id`
- `product_id`
- `source_id`
- `price`
- `currency`
- `region`
- `url`
- `captured_at`

### recognition_price_results

- `id`
- `recognition_id`
- `product_id`
- `min_price`
- `max_price`
- `median_price`
- `currency`
- `confidence`
- `source_count`
- `created_at`

### feedback

- `id`
- `recognition_id`
- `user_id`
- `type`
- `selected_product_id`
- `comment`
- `created_at`

## 设计要点

- 识别原始结果保存在 `recognitions.raw_result`，方便排查和二次训练。
- 价格结果保存为快照，不只实时查询，方便历史页复现当时价格。
- 用户纠错单独建表，后续可作为商品库校正和模型评估数据。
