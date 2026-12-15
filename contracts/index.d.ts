/** Generated from CodeLab OpenAPI 0.4.0. Do not edit. */
export interface paths {
    "/openapi.json": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getOpenApi
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["getOpenApi"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getHealth
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["getHealth"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health/ready": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getReadiness
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["getReadiness"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * registerStudent
         * @description Student self-registration. Limited per client address (behind TRUST_PROXY_HOPS proxies).
         */
        post: operations["registerStudent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/csrf": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * bootstrapSession
         * @description Bootstrap or reuse session; sets HttpOnly SameSite=Lax cookie (Secure configurable), Path=/api. user may be null; use csrfToken for login. Only issuing a new session counts toward the per-address limit.
         */
        get: operations["bootstrapSession"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * login
         * @description Requires bootstrapped cookie and CSRF. Successful login rotates cookie and CSRF; use new values for subsequent requests.
         */
        post: operations["login"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getSession
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["getSession"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * changePassword
         * @description Signed-in account only. 403 with error CURRENT_PASSWORD_MISMATCH when currentPassword does not match (never 401, which means no session; other 403s are CSRF/origin refusals); 400 when newPassword is invalid or equal to it; 409 when another session changed the password first. 5 attempts per account in 15 minutes, right or wrong. Success ends every session of the account and rotates this one: use the new cookie and csrfToken.
         */
        post: operations["changePassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * logout
         * @description Revokes the session and clears its cookie.
         */
        post: operations["logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/classrooms": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * listClassrooms
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["listClassrooms"];
        put?: never;
        /**
         * createClassroom
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        post: operations["createClassroom"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/classrooms/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getClassroom
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["getClassroom"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * updateClassroom
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        patch: operations["updateClassroom"];
        trace?: never;
    };
    "/classrooms/{classroomId}/enrollments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * listEnrollments
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["listEnrollments"];
        put?: never;
        /**
         * enrollStudent
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        post: operations["enrollStudent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/classrooms/{classroomId}/enrollments/{studentId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * revokeEnrollment
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        delete: operations["revokeEnrollment"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/questions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * listQuestions
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["listQuestions"];
        put?: never;
        /**
         * createQuestion
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        post: operations["createQuestion"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/questions/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getQuestion
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["getQuestion"];
        put?: never;
        post?: never;
        /**
         * deleteQuestion
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        delete: operations["deleteQuestion"];
        options?: never;
        head?: never;
        /**
         * updateQuestion
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        patch: operations["updateQuestion"];
        trace?: never;
    };
    "/questions/{id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * publishQuestion
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        post: operations["publishQuestion"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/questions/{id}/draft": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * openQuestionDraft
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        post: operations["openQuestionDraft"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/questions/{id}/versions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * listVersions
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["listVersions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/questions/{id}/versions/{versionNumber}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getVersion
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["getVersion"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/questions/{id}/versions/{versionNumber}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * previewVersion
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["previewVersion"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/classrooms/{classroomId}/activities": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * listActivities
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["listActivities"];
        put?: never;
        /**
         * createActivity
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        post: operations["createActivity"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/activities/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getActivity
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["getActivity"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/activities/{id}/open": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * openActivity
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        post: operations["openActivity"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/activities/{id}/close": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * closeActivity
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        post: operations["closeActivity"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/activities/{activityId}/attempts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * listOwnAttempts
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["listOwnAttempts"];
        put?: never;
        /**
         * registerAttempt
         * @description Requires OPEN and active enrollment for new code. UUID requestId deduplicates identical code per student/activity, including after CLOSED; conflicting code gives 409. Does not dispatch. A new attempt gets 429 while another run of this student in the activity is in progress (up to 120 s after its dispatch) or within 30 s of the previous attempt; replays are exempt.
         */
        post: operations["registerAttempt"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/attempts/{id}/dispatch": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * dispatchAttempt
         * @description A single durable POST claim per current run; no automatic retry/fallback. Previously accepted code may dispatch after closing. Response FINISHED is technical completion, not scoring. 429 while another run of this student in the same activity is in progress.
         */
        post: operations["dispatchAttempt"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/attempts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getAttempt
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["getAttempt"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/attempts/{id}/evaluation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * pollEvaluation
         * @description May consult known tokens once, under persistent 1-second interval/15-second lease. Uncertain dispatch never authorizes a new POST. Closing the browser pauses educational updates.
         */
        get: operations["pollEvaluation"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/attempts/{id}/results": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getAttemptResults
         * @description Latest run by default. Student sees only PUBLIC feedback; hidden values require classroom teacher AND question authorship. Tokens are never exposed. COMPLETE is required for a final percentage; otherwise null. No engine HTTP.
         */
        get: operations["getAttemptResults"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/attempts/{id}/runs/{runNumber}/results": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getRunResults
         * @description Authorized historical run, preserved independently from the current run. Does not create a re-evaluation or call the engine.
         */
        get: operations["getRunResults"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/classrooms/{classroomId}/attempts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * listTeacherAttempts
         * @description The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.
         */
        get: operations["listTeacherAttempts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/activities/{activityId}/progress": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getActivityProgress
         * @description Current active enrollment universe, latest eligible attempt/current run. Window capped at closing, outcomes reflect current stored data. Category/page filters do not change denominators; studentId narrows the universe. Zero denominator returns null, never artificial zero/100.
         */
        get: operations["getActivityProgress"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/executions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * createPracticeExecution
         * @description Practice for any signed-in account, independent from educational attempts and hidden cases. Each POST is new; no retry on uncertain acceptance. 429 while another practice execution of the account is in progress (up to 60 s) or after 120 executions in 15 minutes.
         */
        post: operations["createPracticeExecution"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/executions/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * getPracticeExecution
         * @description Owner only; other identifiers are 404. The executor is consulted at most once per 500 ms per execution.
         */
        get: operations["getPracticeExecution"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        Error: {
            statusCode?: number;
            message: string | string[];
            error?: string;
            /** Format: uuid */
            attemptId?: string;
            /** Format: uuid */
            executionId?: string;
            /** @description Present on 429: seconds until a retry can succeed (an upper bound for in-progress quotas). Mirrors the Retry-After header. */
            retryAfterSeconds?: number;
        };
        Liveness: {
            /** @enum {string} */
            status: "ok";
            /** @enum {string} */
            service: "codelab-api";
        };
        Readiness: {
            /** @enum {string} */
            status: "ok";
            /** @enum {string} */
            database: "up";
        };
        Unavailable: {
            /** @enum {string} */
            status: "unavailable";
            /** @enum {string} */
            database: "down";
        };
        OpenApiDocument: {
            openapi: string;
            info: Record<string, never>;
            paths: Record<string, never>;
            components: Record<string, never>;
        } & {
            [key: string]: unknown;
        };
        SessionUser: {
            /** Format: uuid */
            id: string;
            name: string;
            /** Format: email */
            email: string;
            /** @enum {string} */
            role: "STUDENT" | "TEACHER";
        };
        User: {
            /** Format: uuid */
            id: string;
            name: string;
            /** Format: email */
            email: string;
            /** @enum {string} */
            role: "STUDENT" | "TEACHER";
            /** Format: date-time */
            createdAt: string;
        };
        Session: {
            user: components["schemas"]["SessionUser"] | null;
            csrfToken: string;
            /** Format: date-time */
            expiresAt: string;
        };
        RegisterStudent: {
            name: string;
            /** Format: email */
            email: string;
            password: string;
        };
        Login: {
            /** Format: email */
            email: string;
            password: string;
        };
        ChangePassword: {
            currentPassword: string;
            /** @description At least one non-blank character; must differ from currentPassword. */
            newPassword: string;
        };
        EmptyAction: Record<string, never>;
        ClassroomInput: {
            name: string;
            description?: string;
        };
        ClassroomUpdate: {
            name?: string;
            description?: string;
        };
        Classroom: {
            /** Format: uuid */
            id: string;
            name: string;
            description: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            teacher: {
                /** Format: uuid */
                id: string;
                name: string;
            };
        };
        Classrooms: {
            items: components["schemas"]["Classroom"][];
            total: number;
            page: number;
            pageSize: number;
        };
        EnrollmentInput: {
            /** Format: email */
            email: string;
        };
        Enrollment: {
            /** Format: uuid */
            id: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            student: {
                /** Format: uuid */
                id: string;
                name: string;
                /** Format: email */
                email: string;
            };
        };
        Enrollments: {
            items: components["schemas"]["Enrollment"][];
            total: number;
            page: number;
            pageSize: number;
        };
        QuestionInput: {
            /** @enum {string} */
            comparisonPolicy?: "judge0_text_rstrip_v1";
            cpuTimeLimitSeconds?: number;
            wallTimeLimitSeconds?: number;
            memoryLimitKb?: number;
            learningObjective?: string;
            inputDescription?: string;
            outputDescription?: string;
            constraints?: string;
            starterCode?: string;
            /** @enum {string} */
            language?: "python3";
            testCases?: {
                /** @enum {string} */
                visibility?: "PUBLIC" | "HIDDEN";
                stdin: string;
                expectedOutput: string;
                explanation?: string;
            }[];
            /** @description Trimmed; control characters forbidden. */
            title: string;
            statement: string;
        };
        QuestionUpdate: {
            /** @enum {string} */
            comparisonPolicy?: "judge0_text_rstrip_v1";
            cpuTimeLimitSeconds?: number;
            wallTimeLimitSeconds?: number;
            memoryLimitKb?: number;
            learningObjective?: string;
            inputDescription?: string;
            outputDescription?: string;
            constraints?: string;
            starterCode?: string;
            /** @enum {string} */
            language?: "python3";
            testCases?: {
                /** @enum {string} */
                visibility?: "PUBLIC" | "HIDDEN";
                stdin: string;
                expectedOutput: string;
                explanation?: string;
            }[];
            /** @description Trimmed; control characters forbidden. */
            title?: string;
            statement?: string;
        };
        VersionCase: {
            /** Format: uuid */
            id: string;
            position: number;
            stdin: string;
            expectedOutput: string;
            explanation: string;
            /** @enum {string} */
            visibility: "PUBLIC" | "HIDDEN";
        };
        PublicCase: {
            /** Format: uuid */
            id: string;
            position: number;
            stdin: string;
            expectedOutput: string;
            explanation: string;
        };
        Question: {
            title: string;
            statement: string;
            learningObjective: string;
            inputDescription: string;
            outputDescription: string;
            constraints: string;
            starterCode: string;
            /** @enum {string} */
            language: "python3";
            /** @enum {string} */
            comparisonPolicy: "judge0_text_rstrip_v1";
            cpuTimeLimitSeconds: number;
            wallTimeLimitSeconds: number;
            memoryLimitKb: number;
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            status: "DRAFT" | "PUBLISHED";
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            publishedAt: string | null;
            latestVersionNumber: number;
            testCases: components["schemas"]["VersionCase"][];
        };
        QuestionSummary: {
            /** Format: uuid */
            id: string;
            title: string;
            /** @enum {string} */
            language: "python3";
            /** @enum {string} */
            comparisonPolicy: "judge0_text_rstrip_v1";
            /** @enum {string} */
            status: "DRAFT" | "PUBLISHED";
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            publishedAt: string | null;
            latestVersionNumber: number;
            testCaseCount: number;
        };
        Questions: {
            items: components["schemas"]["QuestionSummary"][];
            total: number;
            page: number;
            pageSize: number;
        };
        QuestionVersion: {
            title: string;
            statement: string;
            learningObjective: string;
            inputDescription: string;
            outputDescription: string;
            constraints: string;
            starterCode: string;
            /** @enum {string} */
            language: "python3";
            /** @enum {string} */
            comparisonPolicy: "judge0_text_rstrip_v1";
            cpuTimeLimitSeconds: number;
            wallTimeLimitSeconds: number;
            memoryLimitKb: number;
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            questionId: string;
            number: number;
            /** Format: date-time */
            publishedAt: string;
            testCases: components["schemas"]["VersionCase"][];
        };
        VersionSummary: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            questionId: string;
            number: number;
            title: string;
            /** @enum {string} */
            language: "python3";
            /** @enum {string} */
            comparisonPolicy: "judge0_text_rstrip_v1";
            /** Format: date-time */
            publishedAt: string;
            cpuTimeLimitSeconds: number;
            wallTimeLimitSeconds: number;
            memoryLimitKb: number;
            testCaseCount: number;
        };
        Versions: {
            items: components["schemas"]["VersionSummary"][];
            total: number;
            page: number;
            pageSize: number;
        };
        PublicVersion: {
            title: string;
            statement: string;
            learningObjective: string;
            inputDescription: string;
            outputDescription: string;
            constraints: string;
            starterCode: string;
            /** @enum {string} */
            language: "python3";
            /** @enum {string} */
            comparisonPolicy: "judge0_text_rstrip_v1";
            cpuTimeLimitSeconds: number;
            wallTimeLimitSeconds: number;
            memoryLimitKb: number;
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            questionId: string;
            number: number;
            /** Format: date-time */
            publishedAt: string;
            comparisonDescription: string;
            testCases: components["schemas"]["PublicCase"][];
        };
        ActivityInput: {
            title: string;
            description?: string;
            /** Format: uuid */
            questionVersionId: string;
        };
        Activity: {
            /** Format: uuid */
            id: string;
            title: string;
            description: string;
            /** @enum {string} */
            status: "DRAFT" | "OPEN" | "CLOSED";
            openedAt: string | null;
            closedAt: string | null;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            classroom: {
                /** Format: uuid */
                id: string;
                name: string;
            };
            questionVersion: {
                /** Format: uuid */
                id: string;
                /** Format: uuid */
                questionId: string;
                number: number;
                title: string;
                /** @enum {string} */
                language: "python3";
                /** @enum {string} */
                comparisonPolicy: "judge0_text_rstrip_v1";
                /** Format: date-time */
                publishedAt: string;
            };
        };
        ActivityDetail: {
            /** Format: uuid */
            id: string;
            title: string;
            description: string;
            /** @enum {string} */
            status: "DRAFT" | "OPEN" | "CLOSED";
            openedAt: string | null;
            closedAt: string | null;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            classroom: {
                /** Format: uuid */
                id: string;
                name: string;
            };
            questionVersion: components["schemas"]["PublicVersion"];
        };
        Activities: {
            items: components["schemas"]["Activity"][];
            total: number;
            page: number;
            pageSize: number;
        };
        AttemptInput: {
            /** Format: uuid */
            requestId: string;
            /** @description Lossless UTF-8, no NUL; at most 20000 UTF-16 code units. The server enforces these additional text constraints. */
            sourceCode: string;
        };
        Run: {
            /** Format: uuid */
            id: string;
            number: number;
            /** Format: date-time */
            createdAt: string;
        };
        Attempt: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            activityId: string;
            /** Format: uuid */
            questionVersionId: string;
            sourceCode: string;
            /** Format: date-time */
            createdAt: string;
            currentRun: components["schemas"]["Run"] | null;
            runs: components["schemas"]["Run"][];
        };
        ExecutionStatus: {
            /** Format: uuid */
            attemptId: string;
            run: {
                /** Format: uuid */
                id: string;
                number: number;
            };
            /** @enum {string} */
            state: "READY" | "PROCESSING" | "FINISHED" | "INCOMPLETE";
            canDispatch: boolean;
            pollAfterMs: number | null;
        };
        Counts: {
            expected: number;
            accepted: number;
            failed: number;
            pending: number;
            operational: number;
        };
        Consolidation: {
            /** @enum {string} */
            state: "COMPLETE" | "PENDING" | "INCOMPLETE";
            /** @enum {string} */
            category: "OPERATIONAL" | "NOT_DISPATCHED" | "PROCESSING" | "PROGRAM_ERROR" | "TIME_LIMIT" | "WRONG_ANSWER" | "ACCEPTED";
            counts: components["schemas"]["Counts"];
            percentage: number | null;
            allAccepted: boolean | null;
        };
        CaseFeedback: {
            /** Format: uuid */
            testCaseId: string;
            position: number;
            /** @enum {string} */
            visibility: "PUBLIC" | "HIDDEN";
            stdin: string;
            expectedOutput: string;
            explanation: string;
            /** @enum {string} */
            category: "OPERATIONAL" | "NOT_DISPATCHED" | "PROCESSING" | "PROGRAM_ERROR" | "TIME_LIMIT" | "WRONG_ANSWER" | "ACCEPTED";
            statusId: (3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 14) | null;
            stdout: string | null;
            stderr: string | null;
            compileOutput: string | null;
            time: string | null;
            memory: number | null;
            outputTruncated: boolean;
        };
        AttemptResults: {
            attempt: {
                /** Format: uuid */
                id: string;
                /** Format: uuid */
                activityId: string;
                /** Format: uuid */
                questionVersionId: string;
                sourceCode: string;
                /** Format: date-time */
                createdAt: string;
            };
            questionVersion: {
                /** Format: uuid */
                id: string;
                number: number;
                title: string;
                /** @enum {string} */
                language: "python3";
                /** @enum {string} */
                comparisonPolicy: "judge0_text_rstrip_v1";
            };
            run: components["schemas"]["Run"];
            /** Format: date-time */
            observedAt: string;
            summary: components["schemas"]["Consolidation"];
            feedback: string;
            cases: components["schemas"]["CaseFeedback"][];
        };
        AttemptHistoryItem: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            activityId: string;
            /** Format: uuid */
            questionVersionId: string;
            /** Format: date-time */
            createdAt: string;
            student: {
                /** Format: uuid */
                id: string;
                name: string;
            };
            currentRun: components["schemas"]["Run"] | null;
            summary: components["schemas"]["Consolidation"] | null;
        };
        OwnHistory: {
            items: components["schemas"]["AttemptHistoryItem"][];
            total: number;
            page: number;
            pageSize: number;
            latestAttemptId: string | null;
            /** Format: date-time */
            observedAt: string;
        };
        TeacherHistory: {
            items: components["schemas"]["AttemptHistoryItem"][];
            total: number;
            page: number;
            pageSize: number;
            /** Format: date-time */
            observedAt: string;
        };
        Ratio: {
            numerator: number;
            denominator: number;
            percentage: number | null;
        };
        Indicators: {
            counts: {
                eligible: number;
                submitted: number;
                noSubmission: number;
                notDispatched: number;
                complete: number;
                pending: number;
                operational: number;
                allAccepted: number;
            };
            byCategory: {
                NO_SUBMISSION: number;
                NOT_DISPATCHED: number;
                OPERATIONAL: number;
                PROCESSING: number;
                PROGRAM_ERROR: number;
                TIME_LIMIT: number;
                WRONG_ANSWER: number;
                ACCEPTED: number;
            };
            participation: components["schemas"]["Ratio"];
            evaluationCoverage: components["schemas"]["Ratio"];
            approvalAmongEvaluated: components["schemas"]["Ratio"];
            approvalAmongParticipants: components["schemas"]["Ratio"];
        };
        ProgressItem: {
            student: {
                /** Format: uuid */
                id: string;
                name: string;
            };
            attemptCount: number;
            latestAttempt: components["schemas"]["AttemptHistoryItem"] | null;
            /** @enum {string} */
            category: "NO_SUBMISSION" | "NOT_DISPATCHED" | "OPERATIONAL" | "PROCESSING" | "PROGRAM_ERROR" | "TIME_LIMIT" | "WRONG_ANSWER" | "ACCEPTED";
        };
        Progress: {
            /** Format: uuid */
            activityId: string;
            /** Format: uuid */
            questionVersionId: string;
            /** Format: date-time */
            observedAt: string;
            acceptanceWindow: {
                from: string | null;
                through: string | null;
            };
            universe: {
                /** @enum {string} */
                rule: "ACTIVE_ENROLLMENTS_AT_OBSERVATION";
                studentId: string | null;
                size: number;
            };
            indicators: components["schemas"]["Indicators"];
            items: components["schemas"]["ProgressItem"][];
            total: number;
            page: number;
            pageSize: number;
        };
        PracticeInput: {
            sourceCode: string;
            /** @enum {string} */
            language?: "python3";
            stdin?: string;
            expectedOutput?: string;
        };
        PracticeResult: {
            status: {
                /** @enum {integer} */
                id: 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 14;
                description: string;
            };
            stdout: string | null;
            stderr: string | null;
            compileOutput: string | null;
            time: string | null;
            memory: number | null;
            outputTruncated: boolean;
        };
        Practice: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            state: "DISPATCHING" | "QUEUED" | "RUNNING" | "COMPLETED" | "DISPATCH_UNCERTAIN" | "REJECTED" | "ERROR";
            /** @enum {string} */
            language: "python3";
            result: components["schemas"]["PracticeResult"] | null;
            errorCode: string | null;
            /** Format: date-time */
            createdAt: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    getOpenApi: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OpenApiDocument"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getHealth: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Liveness"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getReadiness: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Readiness"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Database unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Unavailable"];
                };
            };
        };
    };
    registerStudent: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RegisterStudent"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["User"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    bootstrapSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Session"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    login: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Login"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Session"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Session"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    changePassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChangePassword"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Session"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    logout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No content */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listClassrooms: {
        parameters: {
            query?: {
                page?: number;
                pageSize?: number;
                search?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Classrooms"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    createClassroom: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClassroomInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Classroom"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getClassroom: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Classroom"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    updateClassroom: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClassroomUpdate"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Classroom"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listEnrollments: {
        parameters: {
            query?: {
                page?: number;
                pageSize?: number;
            };
            header?: never;
            path: {
                classroomId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Enrollments"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    enrollStudent: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                classroomId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EnrollmentInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Enrollment"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    revokeEnrollment: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                classroomId: string;
                studentId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No content */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listQuestions: {
        parameters: {
            query?: {
                page?: number;
                pageSize?: number;
                search?: string;
                status?: "DRAFT" | "PUBLISHED";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Questions"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    createQuestion: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QuestionInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Question"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getQuestion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Question"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deleteQuestion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No content */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    updateQuestion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QuestionUpdate"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Question"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    publishQuestion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["EmptyAction"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Question"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    openQuestionDraft: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["EmptyAction"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Question"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listVersions: {
        parameters: {
            query?: {
                page?: number;
                pageSize?: number;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Versions"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getVersion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                versionNumber: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuestionVersion"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    previewVersion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                versionNumber: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicVersion"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listActivities: {
        parameters: {
            query?: {
                page?: number;
                pageSize?: number;
                search?: string;
                status?: "DRAFT" | "OPEN" | "CLOSED";
            };
            header?: never;
            path: {
                classroomId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Activities"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    createActivity: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                classroomId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ActivityInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Activity"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getActivity: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ActivityDetail"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    openActivity: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["EmptyAction"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Activity"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    closeActivity: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["EmptyAction"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Activity"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listOwnAttempts: {
        parameters: {
            query?: {
                page?: number;
                pageSize?: number;
            };
            header?: never;
            path: {
                activityId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnHistory"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    registerAttempt: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                activityId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AttemptInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Attempt"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    dispatchAttempt: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["EmptyAction"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExecutionStatus"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAttempt: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Attempt"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    pollEvaluation: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExecutionStatus"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAttemptResults: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AttemptResults"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getRunResults: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                runNumber: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AttemptResults"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listTeacherAttempts: {
        parameters: {
            query?: {
                page?: number;
                pageSize?: number;
                activityId?: string;
                studentId?: string;
                attemptId?: string;
            };
            header?: never;
            path: {
                classroomId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TeacherHistory"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getActivityProgress: {
        parameters: {
            query?: {
                page?: number;
                pageSize?: number;
                studentId?: string;
                category?: "NO_SUBMISSION" | "NOT_DISPATCHED" | "OPERATIONAL" | "PROCESSING" | "PROGRAM_ERROR" | "TIME_LIMIT" | "WRONG_ANSWER" | "ACCEPTED";
            };
            header?: never;
            path: {
                activityId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Progress"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    createPracticeExecution: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PracticeInput"];
            };
        };
        responses: {
            /** @description Success */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Practice"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getPracticeExecution: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Practice"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Rate limit or quota reached; do not retry before retryAfterSeconds. */
            429: {
                headers: {
                    /** @description Seconds; same value as retryAfterSeconds. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description Sanitized error; ownership/membership and lifecycle checks apply. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
}
