# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **No Self-Assigned Privileged Roles**: A non-admin user creating `/users/{userId}` can ONLY assign `role: "student"` and cannot escalate to `teacher`, `parent`, `finance`, or `admin`.
2. **PII Isolation**: Email and phone live strictly in `/users/{userId}/private/{docId}` and are readable/writable ONLY by the owner or verified admin.
3. **Parent-Student Verification**: A parent link `/parent_links/{linkId}` requires `parentId == request.auth.uid`, deterministic ID `parentId + "_" + studentId`, and proof of knowledge of the student's `studentCode` matching `/users/{studentId}.studentCode` (unless created by admin).
4. **Submission Referential Integrity**: Every `/assignment_submissions/{id}` and `/exam_submissions/{id}` MUST reference an existing parent document in `/assignments` or `/exams`, with `studentId == request.auth.uid` on create.
5. **Immutable Ownership & Temporal Integrity**: `createdAt`, `submittedAt`, `teacherId`, `studentId`, and `recordedBy` cannot be altered after creation; all timestamps must match `request.time`.
6. **Terminal State & Action Locking**: Once an `assignment_submission` is `graded` or `exam_submission` is `reviewed` or `student_activity` is `featured`, students cannot mutate it; only teachers/admins can grade or review via explicit `affectedKeys().hasOnly(...)` action branches.
7. **Financial Isolation**: Expenses (`recordType == "expense"`) are accessible ONLY to Finance Officers and Admins. Tuition payments are accessible ONLY to Finance Officers, Admins, the specific student, or a verified linked parent.
8. **Student Fee Plans & Installments Isolation**: `/student_fee_plans/{planId}` can only be created or updated by Finance Officers or Admins, and read ONLY by Finance Officers, Admins, the owning student (`studentId == request.auth.uid`), or a verified linked parent.
9. **Partner Institution White-Label Integrity**: Public branding entries in `/partner_institutions/{institutionId}` expose only active institutional branding metadata (`isActive == true`) with no personal PII; creating, modifying logos/branding, or deleting institutions is restricted strictly to Admins.

## 2. The "Dirty Dozen" Attack Payloads
1. **Privilege Escalation**: Student creates `/users/stu1` with `{ role: "admin" }`. -> Expect `PERMISSION_DENIED`.
2. **Shadow Field Injection**: Teacher creates `/lectures/lec1` with extra ghost field `{ isVerified: true }`. -> Expect `PERMISSION_DENIED`.
3. **Unverified Email Spoofing**: Unverified user with `email_verified: false` attempts write on `/lectures/lec1`. -> Expect `PERMISSION_DENIED`.
4. **PII Scrape**: Authenticated user A reads `/users/userB/private/info`. -> Expect `PERMISSION_DENIED`.
5. **Orphaned Exam Submission**: Student submits `/exam_submissions/sub1` referencing nonexistent `examId: "fake_exam"`. -> Expect `PERMISSION_DENIED`.
6. **Student Self-Grading**: Student updates `/exam_submissions/sub1` to set `finalScore: 100, status: "reviewed"`. -> Expect `PERMISSION_DENIED`.
7. **Unauthorized Parent Link**: User attempts to create `/parent_links/userA_stu1` with wrong `studentCode`. -> Expect `PERMISSION_DENIED`.
8. **Expense Snooping**: Student queries `/finance_records` with `recordType == "expense"`. -> Expect `PERMISSION_DENIED`.
9. **ID Poisoning**: User writes `/student_activities/` with a 300-char invalid ID containing `$` or `/`. -> Expect `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Teacher creates `/lectures/lec1` with backdated `createdAt`. -> Expect `PERMISSION_DENIED`.
11. **Ownership Hijack on Update**: Teacher B updates Teacher A's `/assignments/a1` or changes `teacherId`. -> Expect `PERMISSION_DENIED`.
12. **Blanket List Query**: Student runs unbounded `list` on `/users` or `/student_evaluations` without owner filter. -> Expect `PERMISSION_DENIED`.
13. **Student Forges Staff Attendance**: Student creates `/staff_attendance/att1` or edits attendance status. -> Expect `PERMISSION_DENIED`.
14. **Teacher Self-Inspection**: Teacher writes `/teacher_inspections/insp1` with `totalEffectivenessScore: 100`. -> Expect `PERMISSION_DENIED`.
15. **Non-Supervisor Honor Award Creation**: Student or parent creates `/honor_awards/aw1` directly. -> Expect `PERMISSION_DENIED`.
16. **Student Credential Scrape**: Student queries or reads `/student_accounts` password hashes. -> Expect `PERMISSION_DENIED`.
17. **Student Creates or Hijacks Course Assignment**: Student creates `/courses/crs_hack` or reassigns `teacherId` on an existing course. -> Expect `PERMISSION_DENIED`.
18. **Student Forges Fee Plan or Reads Another Student Plan**: Student creates `/student_fee_plans/plan_hack` or reads another student's fee plan. -> Expect `PERMISSION_DENIED`.
19. **Non-Admin Modifies Partner Institution Logo**: Student or teacher updates `/partner_institutions/inst_1` to alter `logoUrl` or `agreementStatus`. -> Expect `PERMISSION_DENIED`.
