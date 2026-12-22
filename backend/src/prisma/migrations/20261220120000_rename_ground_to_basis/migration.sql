-- "ground" is called "basis" (legal basis of a decision). Renames keep the data.
ALTER TYPE "DecisionGround" RENAME TO "DecisionBasis";

ALTER TABLE "account" RENAME COLUMN "banGround" TO "banBasis";

ALTER TABLE "report" RENAME COLUMN "decisionGround" TO "decisionBasis";
