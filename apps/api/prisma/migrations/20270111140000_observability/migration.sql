-- Step 1 item 8: the security monitor reads the audit log by action and time.

-- CreateIndex
CREATE INDEX "audit_logs_action_createdAt_idx" ON "audit_logs"("action", "createdAt");
