CREATE TABLE "Survey" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "question" TEXT NOT NULL,
  "open" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Survey_pkey" PRIMARY KEY ("id")
);
INSERT INTO "Survey" ("id","title","question","updatedAt")
VALUES (translate(encode(substring(uuid_send(gen_random_uuid()) from 1 for 6),'base64'),'+/','-_'),'겨울방학 스터디 모집','주간 디스코드 모임 참여가능시간',CURRENT_TIMESTAMP);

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
  CONSTRAINT "SurveyResponse_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "Survey"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SurveyResponse_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SurveyResponse_valid_choice" CHECK (("unavailable" AND cardinality("slots") = 0) OR (NOT "unavailable" AND cardinality("slots") BETWEEN 1 AND 120))
);
