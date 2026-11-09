-- CreateEnum
CREATE TYPE "CredentialType" AS ENUM ('ROLE', 'ACCESS_KEY');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "awsExternalId" TEXT;

-- AlterTable
ALTER TABLE "CloudCredential" ADD COLUMN     "roleArn" TEXT,
ADD COLUMN     "type" "CredentialType" NOT NULL DEFAULT 'ACCESS_KEY',
ALTER COLUMN "keyHint" DROP NOT NULL,
ALTER COLUMN "encryptedPayload" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "User_awsExternalId_key" ON "User"("awsExternalId");

