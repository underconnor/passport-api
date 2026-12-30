CREATE TABLE "SurveyResponse" (
  "surveyId" TEXT NOT NULL,
  "subjectId" UUID NOT NULL,
  "membershipStatus" TEXT NOT NULL,
  "slots" INTEGER[] NOT NULL,
  "unavailable" BOOLEAN NOT NULL,
  "consentVersion" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SurveyResponse_pkey" PRIMARY KEY ("surveyId", "subjectId"),
  CONSTRAINT "SurveyResponse_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SurveyResponse_valid_choice" CHECK (("unavailable" AND cardinality("slots") = 0) OR (NOT "unavailable" AND cardinality("slots") BETWEEN 1 AND 120))
);
