-- CreateTable
CREATE TABLE `Product` (
    `id` VARCHAR(32) NOT NULL,
    `storeId` VARCHAR(64) NOT NULL,
    `createdByUserId` VARCHAR(128) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `barcode` VARCHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `idx_product_store_updated`(`storeId`, `updatedAt`),
    UNIQUE INDEX `uq_product_store_barcode`(`storeId`, `barcode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductImage` (
    `id` VARCHAR(32) NOT NULL,
    `productId` VARCHAR(32) NOT NULL,
    `source` VARCHAR(16) NOT NULL,
    `imageUrl` TEXT NOT NULL,
    `differenceHash` VARCHAR(64) NOT NULL,
    `colorVector` JSON NOT NULL,
    `centerDifferenceHash` VARCHAR(64) NOT NULL,
    `centerColorVector` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_product_image_product_created`(`productId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductPrice` (
    `id` VARCHAR(32) NOT NULL,
    `productId` VARCHAR(32) NOT NULL,
    `createdByUserId` VARCHAR(128) NOT NULL,
    `price` DECIMAL(12, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'CNY',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_product_price_product_created`(`productId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Recognition` (
    `id` VARCHAR(32) NOT NULL,
    `storeId` VARCHAR(64) NOT NULL,
    `userId` VARCHAR(128) NOT NULL,
    `source` VARCHAR(16) NULL,
    `status` VARCHAR(32) NOT NULL,
    `imageUrl` TEXT NOT NULL,
    `matchedImageUrl` TEXT NOT NULL,
    `topProductId` VARCHAR(32) NULL,
    `confidence` DOUBLE NOT NULL,
    `matchType` VARCHAR(32) NULL,
    `result` JSON NOT NULL,
    `queryFingerprint` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `idx_recognition_store_status_created`(`storeId`, `status`, `createdAt`),
    INDEX `idx_recognition_user_created`(`userId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Feedback` (
    `id` VARCHAR(32) NOT NULL,
    `recognitionId` VARCHAR(32) NOT NULL,
    `userId` VARCHAR(128) NULL,
    `type` VARCHAR(32) NOT NULL,
    `selectedProductId` VARCHAR(32) NULL,
    `comment` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_feedback_recognition_created`(`recognitionId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ProductImage` ADD CONSTRAINT `ProductImage_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductPrice` ADD CONSTRAINT `ProductPrice_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Recognition` ADD CONSTRAINT `Recognition_topProductId_fkey` FOREIGN KEY (`topProductId`) REFERENCES `Product`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Feedback` ADD CONSTRAINT `Feedback_recognitionId_fkey` FOREIGN KEY (`recognitionId`) REFERENCES `Recognition`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
