-- Step 1 item 9: session lifetime, TOTP replay, rate limits, password policy, IP rules, passkeys, encrypted copies.

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "passwordMinLength" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "passwordHistory" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "passwordBlockCommon" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "ipAllowList" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_password_policy" CHECK ("passwordMinLength" BETWEEN 10 AND 128 AND "passwordHistory" BETWEEN 0 AND 24);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "mfaLastStep" INTEGER;

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "familyStartedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "hr_employees" ADD COLUMN     "addressEnc" TEXT,
ADD COLUMN     "bankAccountEnc" TEXT,
ADD COLUMN     "bankIfscEnc" TEXT,
ADD COLUMN     "personalPhoneEnc" TEXT;

-- CreateTable
CREATE TABLE "rate_limits" (
    "key" TEXT NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "blockedUntil" TIMESTAMPTZ(3),

    CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "webauthn_credentials" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "credentialId" TEXT NOT NULL,
    "publicKey" BYTEA NOT NULL,
    "counter" BIGINT NOT NULL DEFAULT 0,
    "transports" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "deviceType" TEXT,
    "backedUp" BOOLEAN NOT NULL DEFAULT false,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "webauthn_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webauthn_challenges" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "type" TEXT NOT NULL,
    "challenge" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webauthn_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_history" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rate_limits_expiresAt_idx" ON "rate_limits"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "webauthn_credentials_credentialId_key" ON "webauthn_credentials"("credentialId");

-- CreateIndex
CREATE INDEX "webauthn_credentials_userId_idx" ON "webauthn_credentials"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "webauthn_challenges_challenge_key" ON "webauthn_challenges"("challenge");

-- CreateIndex
CREATE INDEX "webauthn_challenges_expiresAt_idx" ON "webauthn_challenges"("expiresAt");

-- CreateIndex
CREATE INDEX "password_history_userId_createdAt_idx" ON "password_history"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "webauthn_credentials" ADD CONSTRAINT "webauthn_credentials_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_history" ADD CONSTRAINT "password_history_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing rotation chains started at their first token
UPDATE "sessions" s SET "familyStartedAt" = f."started"
FROM (SELECT "familyId", min("createdAt") AS "started" FROM "sessions" GROUP BY "familyId") f
WHERE s."familyId" = f."familyId";
