CREATE TABLE "proj_milestones" (
  "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "projectId" UUID NOT NULL, "name" TEXT NOT NULL, "dueDate" DATE,
  "status" TEXT NOT NULL DEFAULT 'OPEN', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "proj_milestones_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "proj_milestone_status" CHECK ("status" IN ('OPEN','COMPLETED'))
);
CREATE INDEX "proj_milestones_projectId_idx" ON "proj_milestones"("projectId");

ALTER TABLE "proj_tasks" ADD COLUMN "startDate" DATE, ADD COLUMN "parentId" UUID, ADD COLUMN "milestoneId" UUID;
ALTER TABLE "proj_tasks" ADD CONSTRAINT "proj_tasks_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "proj_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "proj_tasks" ADD CONSTRAINT "proj_tasks_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "proj_milestones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "proj_task_dependencies" (
  "taskId" UUID NOT NULL, "dependsOnId" UUID NOT NULL,
  CONSTRAINT "proj_task_dependencies_pkey" PRIMARY KEY ("taskId","dependsOnId"),
  CONSTRAINT "proj_dep_not_self" CHECK ("taskId" <> "dependsOnId"),
  CONSTRAINT "proj_task_dependencies_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "proj_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "proj_task_dependencies_dependsOnId_fkey" FOREIGN KEY ("dependsOnId") REFERENCES "proj_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "proj_timers" (
  "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "userId" UUID NOT NULL, "projectId" UUID NOT NULL, "taskId" UUID, "note" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "proj_timers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "proj_timers_organizationId_userId_key" ON "proj_timers"("organizationId", "userId");
