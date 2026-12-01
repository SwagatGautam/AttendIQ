-- AlterTable
ALTER TABLE "User" ADD COLUMN "allowRemoteCheckout" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Invitation" ADD COLUMN "allowRemoteCheckout" BOOLEAN NOT NULL DEFAULT false;
