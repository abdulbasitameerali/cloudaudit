-- Live scans for Google Cloud, Azure and Linux servers over SSH. Additive only.
ALTER TYPE "CloudProvider" ADD VALUE 'ssh';
ALTER TYPE "CredentialType" ADD VALUE 'SERVICE_ACCOUNT';
ALTER TYPE "CredentialType" ADD VALUE 'SERVICE_PRINCIPAL';
ALTER TYPE "CredentialType" ADD VALUE 'SSH_KEY';

-- AlterTable
ALTER TABLE "CloudCredential" ADD COLUMN     "hostKeyFingerprint" TEXT,
ADD COLUMN     "label" TEXT;
