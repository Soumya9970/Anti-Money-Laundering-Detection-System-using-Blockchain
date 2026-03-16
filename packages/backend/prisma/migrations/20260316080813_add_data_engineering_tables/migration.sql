-- CreateTable
CREATE TABLE "transaction_summaries" (
    "id" TEXT NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "period_type" TEXT NOT NULL,
    "total_count" INTEGER NOT NULL,
    "total_volume" DECIMAL(18,8) NOT NULL,
    "avg_risk_score" DOUBLE PRECISION NOT NULL,
    "flagged_count" INTEGER NOT NULL,
    "approved_count" INTEGER NOT NULL,
    "rejected_count" INTEGER NOT NULL,
    "unique_senders" INTEGER NOT NULL,
    "unique_receivers" INTEGER NOT NULL,
    "category_breakdown" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transaction_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_snapshots" (
    "id" TEXT NOT NULL,
    "snapshot_at" TIMESTAMP(3) NOT NULL,
    "low_count" INTEGER NOT NULL,
    "medium_count" INTEGER NOT NULL,
    "high_count" INTEGER NOT NULL,
    "critical_count" INTEGER NOT NULL,
    "avg_score" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "risk_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "anomaly_logs" (
    "id" TEXT NOT NULL,
    "transaction_id" TEXT,
    "wallet_address" TEXT NOT NULL,
    "anomaly_type" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "details" JSONB,
    "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "anomaly_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "transaction_summaries_period_start_period_type_key" ON "transaction_summaries"("period_start", "period_type");

-- CreateIndex
CREATE INDEX "anomaly_logs_wallet_address_idx" ON "anomaly_logs"("wallet_address");

-- CreateIndex
CREATE INDEX "anomaly_logs_detected_at_idx" ON "anomaly_logs"("detected_at");
