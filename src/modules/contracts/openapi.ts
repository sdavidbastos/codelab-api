// Public wire contracts, deliberately independent from Prisma/internal models.
// Generated JSON/types are checked against this source and real HTTP responses.
export const CONTRACT_VERSION = '0.4.0';
type Schema = Record<string, unknown>;
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const str = (maxLength?: number): Schema => ({ type: 'string', ...(maxLength === undefined ? {} : { maxLength }) });
const int = (minimum = 0, maximum = 2147483647): Schema => ({ type: 'integer', minimum, maximum });
const enumeration = (...values: string[]): Schema => ({ type: 'string', enum: values });
const nullable = (schema: Schema): Schema => ({ anyOf: [schema, { type: 'null' }] });
const array = (items: Schema, maxItems?: number): Schema => ({ type: 'array', items, ...(maxItems === undefined ? {} : { maxItems }) });
const object = (properties: Record<string, Schema>, required = Object.keys(properties)): Schema => ({ type: 'object', additionalProperties: false, properties, required });
const uuid: Schema = { type: 'string', format: 'uuid' };
const date: Schema = { type: 'string', format: 'date-time' };
const bool: Schema = { type: 'boolean' };
const policy = enumeration('judge0_text_rstrip_v1');
const language = enumeration('python3');
const category = enumeration('OPERATIONAL','NOT_DISPATCHED','PROCESSING','PROGRAM_ERROR','TIME_LIMIT','WRONG_ANSWER','ACCEPTED');
const progressCategory = enumeration('NO_SUBMISSION','NOT_DISPATCHED','OPERATIONAL','PROCESSING','PROGRAM_ERROR','TIME_LIMIT','WRONG_ANSWER','ACCEPTED');
const pageFields = { total: int(), page: int(1,1000000), pageSize: int(1,50) };
const page = (name: string) => object({ items: array(ref(name)), ...pageFields });
const person = object({ id: uuid, name: str(120) });
const content = { title: str(160), statement: str(20000), learningObjective: str(2000), inputDescription: str(5000),
  outputDescription: str(5000), constraints: str(5000), starterCode: str(20000), language, comparisonPolicy: policy,
  cpuTimeLimitSeconds: int(1,2), wallTimeLimitSeconds: int(1,5), memoryLimitKb: int(16384,128000) };
const versionBrief = { id: uuid, questionId: uuid, number: int(1), title: str(160), language, comparisonPolicy: policy, publishedAt: date };
const versionCases = array(ref('VersionCase'),20);
const activity = { id: uuid, title: str(160), description: str(5000), status: enumeration('DRAFT','OPEN','CLOSED'),
  openedAt: nullable(date), closedAt: nullable(date), createdAt: date, updatedAt: date, classroom: person };
const attempt = { id: uuid, activityId: uuid, questionVersionId: uuid, sourceCode: str(20000), createdAt: date };
const run = object({ id: uuid, number: int(1), createdAt: date });
const authoringInput = { comparisonPolicy: policy, cpuTimeLimitSeconds: int(1,2), wallTimeLimitSeconds: int(1,5), memoryLimitKb: int(16384,128000),
  learningObjective: str(2000), inputDescription: str(5000), outputDescription: str(5000), constraints: str(5000), starterCode: str(20000), language,
  testCases: array(object({ visibility: enumeration('PUBLIC','HIDDEN'), stdin: str(10000), expectedOutput: str(10000), explanation: str(2000) }, ['stdin','expectedOutput']),20),
  title: { type: 'string', minLength: 3, maxLength: 160, description: 'Trimmed; control characters forbidden.' },
  statement: { type: 'string', minLength: 10, maxLength: 20000, pattern: '\\S' } };
const schemas: Record<string, Schema> = {
  Error: object({ statusCode: int(400,599), message: { anyOf: [str(),array(str())] }, error: str(), attemptId: uuid, executionId: uuid,
    retryAfterSeconds: { ...int(1,86400), description: 'Present on 429: seconds until a retry can succeed (an upper bound for in-progress quotas). Mirrors the Retry-After header.' } }, ['message']),
  Liveness: object({ status: enumeration('ok'), service: enumeration('codelab-api') }),
  Readiness: object({ status: enumeration('ok'), database: enumeration('up') }),
  Unavailable: object({ status: enumeration('unavailable'), database: enumeration('down') }),
  OpenApiDocument: { type: 'object', required: ['openapi','info','paths','components'], properties: { openapi: str(), info: { type:'object' }, paths: { type:'object' }, components: { type:'object' } }, additionalProperties: true },
  SessionUser: object({ id: uuid, name: str(120), email: { type:'string',format:'email' }, role: enumeration('STUDENT','TEACHER') }),
  User: object({ id: uuid, name: str(120), email: { type:'string',format:'email' }, role: enumeration('STUDENT','TEACHER'), createdAt: date }),
  Session: object({ user: nullable(ref('SessionUser')), csrfToken: { type:'string',pattern:'^[a-f0-9]{64}$' }, expiresAt: date }),
  RegisterStudent: object({ name: { type:'string',minLength:2,maxLength:120 }, email: { type:'string',format:'email',maxLength:254 }, password: { type:'string',minLength:12,maxLength:128,writeOnly:true } }),
  Login: object({ email: { type:'string',format:'email',maxLength:254 }, password: { type:'string',minLength:1,maxLength:128,writeOnly:true } }),
  ChangePassword: object({ currentPassword: { type:'string',minLength:1,maxLength:128,writeOnly:true }, newPassword: { type:'string',minLength:12,maxLength:128,writeOnly:true,description:'At least one non-blank character; must differ from currentPassword.' } }),
  EmptyAction: object({}),
  ClassroomInput: object({ name: { type:'string',minLength:3,maxLength:120 }, description: str(2000) }, ['name']),
  ClassroomUpdate: { ...object({ name: { type:'string',minLength:3,maxLength:120 }, description: str(2000) }, []), minProperties: 1 },
  Classroom: object({ id: uuid, name: str(120), description: str(2000), createdAt: date, updatedAt: date, teacher: person }),
  Classrooms: page('Classroom'),
  EnrollmentInput: object({ email: { type:'string',format:'email',maxLength:254 } }),
  Enrollment: object({ id: uuid, createdAt: date, updatedAt: date, student: object({ id: uuid, name: str(120), email: { type:'string',format:'email' } }) }),
  Enrollments: page('Enrollment'),
  QuestionInput: object(authoringInput,['title','statement']),
  QuestionUpdate: { ...object(authoringInput,[]), minProperties: 1 },
  VersionCase: object({ id: uuid, position: int(1), stdin: str(10000), expectedOutput: str(10000), explanation: str(2000), visibility: enumeration('PUBLIC','HIDDEN') }),
  PublicCase: object({ id: uuid, position: int(1), stdin: str(10000), expectedOutput: str(10000), explanation: str(2000) }),
  Question: object({ ...content, id: uuid, status: enumeration('DRAFT','PUBLISHED'), createdAt: date, updatedAt: date, publishedAt: nullable(date), latestVersionNumber: int(), testCases: versionCases }),
  QuestionSummary: object({ id: uuid, title: str(160), language, comparisonPolicy: policy, status: enumeration('DRAFT','PUBLISHED'), createdAt: date, updatedAt: date, publishedAt: nullable(date), latestVersionNumber: int(), testCaseCount: int(0,20) }),
  Questions: page('QuestionSummary'),
  QuestionVersion: object({ ...content, id: uuid, questionId: uuid, number: int(1), publishedAt: date, testCases: versionCases }),
  VersionSummary: object({ ...versionBrief, cpuTimeLimitSeconds: int(1,2), wallTimeLimitSeconds: int(1,5), memoryLimitKb: int(16384,128000), testCaseCount: int(0,20) }),
  Versions: page('VersionSummary'),
  PublicVersion: object({ ...content, id: uuid, questionId: uuid, number: int(1), publishedAt: date, comparisonDescription: str(), testCases: array(ref('PublicCase'),20) }),
  ActivityInput: object({ title: { type:'string',minLength:3,maxLength:160 }, description: str(5000), questionVersionId: uuid },['title','questionVersionId']),
  Activity: object({ ...activity, questionVersion: object(versionBrief) }),
  ActivityDetail: object({ ...activity, questionVersion: ref('PublicVersion') }),
  Activities: page('Activity'),
  AttemptInput: object({ requestId: uuid, sourceCode: { type:'string',minLength:1,maxLength:20000,pattern:'\\S',description:'Lossless UTF-8, no NUL; at most 20000 UTF-16 code units. The server enforces these additional text constraints.' } }),
  Run: run,
  Attempt: object({ ...attempt, currentRun: nullable(ref('Run')), runs: array(ref('Run')) }),
  ExecutionStatus: object({ attemptId: uuid, run: object({ id: uuid, number: int(1) }), state: enumeration('READY','PROCESSING','FINISHED','INCOMPLETE'), canDispatch: bool, pollAfterMs: nullable(int(1)) }),
  Counts: object({ expected: int(0,20), accepted: int(0,20), failed: int(0,20), pending: int(0,20), operational: int(0,20) }),
  Consolidation: object({ state: enumeration('COMPLETE','PENDING','INCOMPLETE'), category, counts: ref('Counts'), percentage: nullable({ type:'number',minimum:0,maximum:100 }), allAccepted: nullable(bool) }),
  CaseFeedback: object({ testCaseId: uuid, position: int(1), visibility: enumeration('PUBLIC','HIDDEN'), stdin: str(10000), expectedOutput: str(10000), explanation: str(2000), category,
    statusId: nullable({ type:'integer',enum:[3,4,5,6,7,8,9,10,11,12,14] }), stdout: nullable(str(65536)), stderr: nullable(str(65536)), compileOutput: nullable(str(65536)),
    time: nullable({ type:'string',pattern:'^\\d+(\\.\\d+)?$',description:'CPU execution time in seconds, not total request latency.' }), memory: nullable(int(0,Number.MAX_SAFE_INTEGER)), outputTruncated: bool }),
  AttemptResults: object({ attempt: object(attempt), questionVersion: object({ id: uuid, number: int(1), title: str(160), language, comparisonPolicy: policy }),
    run: ref('Run'), observedAt: date, summary: ref('Consolidation'), feedback: str(), cases: array(ref('CaseFeedback'),20) }),
  AttemptHistoryItem: object({ id: uuid, activityId: uuid, questionVersionId: uuid, createdAt: date, student: person, currentRun: nullable(ref('Run')), summary: nullable(ref('Consolidation')) }),
  OwnHistory: object({ items: array(ref('AttemptHistoryItem')), ...pageFields, latestAttemptId: nullable(uuid), observedAt: date }),
  TeacherHistory: object({ items: array(ref('AttemptHistoryItem')), ...pageFields, observedAt: date }),
  Ratio: object({ numerator: int(), denominator: int(), percentage: nullable({ type:'number',minimum:0,maximum:100 }) }),
  Indicators: object({ counts: object(Object.fromEntries(['eligible','submitted','noSubmission','notDispatched','complete','pending','operational','allAccepted'].map(key=>[key,int()]))),
    byCategory: object(Object.fromEntries(['NO_SUBMISSION','NOT_DISPATCHED','OPERATIONAL','PROCESSING','PROGRAM_ERROR','TIME_LIMIT','WRONG_ANSWER','ACCEPTED'].map(key=>[key,int()]))),
    participation: ref('Ratio'), evaluationCoverage: ref('Ratio'), approvalAmongEvaluated: ref('Ratio'), approvalAmongParticipants: ref('Ratio') }),
  ProgressItem: object({ student: person, attemptCount: int(), latestAttempt: nullable(ref('AttemptHistoryItem')), category: progressCategory }),
  Progress: object({ activityId: uuid, questionVersionId: uuid, observedAt: date, acceptanceWindow: object({ from: nullable(date), through: nullable(date) }),
    universe: object({ rule: enumeration('ACTIVE_ENROLLMENTS_AT_OBSERVATION'), studentId: nullable(uuid), size: int() }), indicators: ref('Indicators'),
    items: array(ref('ProgressItem')), ...pageFields }),
  PracticeInput: object({ sourceCode: { type:'string',minLength:1,maxLength:20000,pattern:'\\S' }, language, stdin: str(10000), expectedOutput: str(10000) },['sourceCode']),
  PracticeResult: object({ status: object({ id: { type:'integer',enum:[3,4,5,6,7,8,9,10,11,12,14] }, description: str() }),
    stdout: nullable(str(65536)), stderr: nullable(str(65536)), compileOutput: nullable(str(65536)), time: nullable(str()), memory: nullable(int(0,Number.MAX_SAFE_INTEGER)), outputTruncated: bool }),
  Practice: object({ id: uuid, state: enumeration('DISPATCHING','QUEUED','RUNNING','COMPLETED','DISPATCH_UNCERTAIN','REJECTED','ERROR'), language, result: nullable(ref('PracticeResult')), errorCode: nullable(str(40)), createdAt: date }),
};

const parameter = (name: string, schema: Schema, location = 'query', required = false) => ({ name, in: location, required, schema });
const pagination = [parameter('page',{...int(1,1000000),default:1}),parameter('pageSize',{...int(1,50),default:20})];
const search = parameter('search',str(100));
const paths: Record<string, Record<string, unknown>> = {};
function route(method: string, path: string, operationId: string, response: string | null, status = 200,
  options: { input?: string; action?: boolean; public?: boolean; roles?: string[]; parameters?: ReturnType<typeof parameter>[]; description?: string } = {}) {
  const protectedRoute = !options.public;
  const csrf = protectedRoute && !['get','head'].includes(method);
  const responses: Record<string, unknown> = { [status]: { description: status === 204 ? 'No content' : 'Success',
    ...(response ? { content: { 'application/json': { schema: ref(response) } } } : {}) } };
  for (const code of [400,401,403,404,409,413,429,503]) responses[code] = { description: 'Sanitized error; ownership/membership and lifecycle checks apply.', content: { 'application/json': { schema: ref('Error') } } };
  responses[429] = { description: 'Rate limit or quota reached; do not retry before retryAfterSeconds.', headers: { 'Retry-After': { description: 'Seconds; same value as retryAfterSeconds.', schema: int(1,86400) } }, content: { 'application/json': { schema: ref('Error') } } };
  if(path==='/health/ready')responses[503]={description:'Database unavailable',content:{'application/json':{schema:ref('Unavailable')}}};
  const pathParameters = [...path.matchAll(/\{([^}]+)\}/g)].map(match => parameter(match[1], /Number$/.test(match[1]) ? int(1) : uuid, 'path', true));
  paths[path] ??= {};
  paths[path][method] = { operationId, summary: operationId, description: options.description ?? 'The server derives identity and checks resource access. Extra body/query fields are rejected where DTO validation applies.',
    tags: [path.split('/')[1]], security: protectedRoute ? [csrf ? { sessionCookie: [], csrfHeader: [] } : { sessionCookie: [] }] : [],
    'x-roles': options.roles ?? [], parameters: [...pathParameters,...(options.parameters??[])],
    ...((options.input || options.action) ? { requestBody: { required: !options.action, content: { 'application/json': { schema: ref(options.input ?? 'EmptyAction') } } } } : {}), responses };
}
route('get','/openapi.json','getOpenApi','OpenApiDocument',200,{public:true});
route('get','/health','getHealth','Liveness',200,{public:true});
route('get','/health/ready','getReadiness','Readiness',200,{public:true});
route('post','/users','registerStudent','User',201,{public:true,input:'RegisterStudent',description:'Student self-registration. Limited per client address (behind TRUST_PROXY_HOPS proxies).'});
route('get','/auth/csrf','bootstrapSession','Session',200,{public:true,description:'Bootstrap or reuse session; sets HttpOnly SameSite=Lax cookie (Secure configurable), Path=/api. user may be null; use csrfToken for login. Only issuing a new session counts toward the per-address limit.'});
route('post','/auth/login','login','Session',200,{input:'Login',description:'Requires bootstrapped cookie and CSRF. Successful login rotates cookie and CSRF; use new values for subsequent requests.'});
route('get','/auth/me','getSession','Session');
route('post','/auth/password','changePassword','Session',200,{input:'ChangePassword',description:'Signed-in account only. 403 with error CURRENT_PASSWORD_MISMATCH when currentPassword does not match (never 401, which means no session; other 403s are CSRF/origin refusals); 400 when newPassword is invalid or equal to it; 409 when another session changed the password first. 5 attempts per account in 15 minutes, right or wrong. Success ends every session of the account and rotates this one: use the new cookie and csrfToken.'});
route('post','/auth/logout','logout',null,204,{description:'Revokes the session and clears its cookie.'});
route('post','/classrooms','createClassroom','Classroom',201,{roles:['TEACHER'],input:'ClassroomInput'});
route('get','/classrooms','listClassrooms','Classrooms',200,{roles:['TEACHER','STUDENT'],parameters:[...pagination,search]});
route('get','/classrooms/{id}','getClassroom','Classroom',200,{roles:['TEACHER','STUDENT']});
route('patch','/classrooms/{id}','updateClassroom','Classroom',200,{roles:['TEACHER'],input:'ClassroomUpdate'});
route('post','/classrooms/{classroomId}/enrollments','enrollStudent','Enrollment',201,{roles:['TEACHER'],input:'EnrollmentInput'});
route('get','/classrooms/{classroomId}/enrollments','listEnrollments','Enrollments',200,{roles:['TEACHER'],parameters:pagination});
route('delete','/classrooms/{classroomId}/enrollments/{studentId}','revokeEnrollment',null,204,{roles:['TEACHER']});
route('post','/questions','createQuestion','Question',201,{roles:['TEACHER'],input:'QuestionInput'});
route('get','/questions','listQuestions','Questions',200,{roles:['TEACHER'],parameters:[...pagination,search,parameter('status',enumeration('DRAFT','PUBLISHED'))]});
route('get','/questions/{id}','getQuestion','Question',200,{roles:['TEACHER']});
route('patch','/questions/{id}','updateQuestion','Question',200,{roles:['TEACHER'],input:'QuestionUpdate'});
route('delete','/questions/{id}','deleteQuestion',null,204,{roles:['TEACHER']});
route('post','/questions/{id}/publish','publishQuestion','Question',200,{roles:['TEACHER'],action:true});
route('post','/questions/{id}/draft','openQuestionDraft','Question',200,{roles:['TEACHER'],action:true});
route('get','/questions/{id}/versions','listVersions','Versions',200,{roles:['TEACHER'],parameters:pagination});
route('get','/questions/{id}/versions/{versionNumber}','getVersion','QuestionVersion',200,{roles:['TEACHER']});
route('get','/questions/{id}/versions/{versionNumber}/preview','previewVersion','PublicVersion',200,{roles:['TEACHER']});
route('post','/classrooms/{classroomId}/activities','createActivity','Activity',201,{roles:['TEACHER'],input:'ActivityInput'});
route('get','/classrooms/{classroomId}/activities','listActivities','Activities',200,{roles:['TEACHER','STUDENT'],parameters:[...pagination,search,parameter('status',enumeration('DRAFT','OPEN','CLOSED'))]});
route('get','/activities/{id}','getActivity','ActivityDetail',200,{roles:['TEACHER','STUDENT']});
route('post','/activities/{id}/open','openActivity','Activity',200,{roles:['TEACHER'],action:true});
route('post','/activities/{id}/close','closeActivity','Activity',200,{roles:['TEACHER'],action:true});
route('post','/activities/{activityId}/attempts','registerAttempt','Attempt',201,{roles:['STUDENT'],input:'AttemptInput',description:'Requires OPEN and active enrollment for new code. UUID requestId deduplicates identical code per student/activity, including after CLOSED; conflicting code gives 409. Does not dispatch. A new attempt gets 429 while another run of this student in the activity is in progress (up to 120 s after its dispatch) or within 30 s of the previous attempt; replays are exempt.'});
route('get','/activities/{activityId}/attempts','listOwnAttempts','OwnHistory',200,{roles:['STUDENT'],parameters:pagination});
route('post','/attempts/{id}/dispatch','dispatchAttempt','ExecutionStatus',200,{roles:['STUDENT'],action:true,description:'A single durable POST claim per current run; no automatic retry/fallback. Previously accepted code may dispatch after closing. Response FINISHED is technical completion, not scoring. 429 while another run of this student in the same activity is in progress.'});
route('get','/attempts/{id}','getAttempt','Attempt',200,{roles:['STUDENT','TEACHER']});
route('get','/attempts/{id}/evaluation','pollEvaluation','ExecutionStatus',200,{roles:['STUDENT','TEACHER'],description:'May consult known tokens once, under persistent 1-second interval/15-second lease. Uncertain dispatch never authorizes a new POST. Closing the browser pauses educational updates.'});
route('get','/attempts/{id}/results','getAttemptResults','AttemptResults',200,{roles:['STUDENT','TEACHER'],description:'Latest run by default. Student sees only PUBLIC feedback; hidden values require classroom teacher AND question authorship. Tokens are never exposed. COMPLETE is required for a final percentage; otherwise null. No engine HTTP.'});
route('get','/attempts/{id}/runs/{runNumber}/results','getRunResults','AttemptResults',200,{roles:['STUDENT','TEACHER'],description:'Authorized historical run, preserved independently from the current run. Does not create a re-evaluation or call the engine.'});
route('get','/classrooms/{classroomId}/attempts','listTeacherAttempts','TeacherHistory',200,{roles:['TEACHER'],parameters:[...pagination,...['activityId','studentId','attemptId'].map(name=>parameter(name,uuid))]});
route('get','/activities/{activityId}/progress','getActivityProgress','Progress',200,{roles:['TEACHER'],parameters:[...pagination,parameter('studentId',uuid),parameter('category',progressCategory)],description:'Current active enrollment universe, latest eligible attempt/current run. Window capped at closing, outcomes reflect current stored data. Category/page filters do not change denominators; studentId narrows the universe. Zero denominator returns null, never artificial zero/100.'});
route('post','/executions','createPracticeExecution','Practice',202,{input:'PracticeInput',description:'Practice for any signed-in account, independent from educational attempts and hidden cases. Each POST is new; no retry on uncertain acceptance. 429 while another practice execution of the account is in progress (up to 60 s) or after 120 executions in 15 minutes.'});
route('get','/executions/{id}','getPracticeExecution','Practice',200,{description:'Owner only; other identifiers are 404. The executor is consulted at most once per 500 ms per execution.'});

export const openApiDocument = {
  openapi: '3.1.0', jsonSchemaDialect: 'https://json-schema.org/draft/2020-12/schema',
  info: { title: 'CodeLab educational API', version: CONTRACT_VERSION,
    description: 'Local MVP: NestJS HTTP API, cookie/CSRF sessions, versioned activities, explicit dispatch/polling and T05 feedback. No official grade, worker/outbox or public re-evaluation. Private engine tokens and hidden case diagnostics never enter student responses.' },
  servers: [{ url: '/api', description: 'Same-origin API; the browser must use credentials and the current CSRF token.' }],
  paths,
  components: { schemas, securitySchemes: { sessionCookie: { type:'apiKey',in:'cookie',name:'codelab_session',description:'HttpOnly; server identity. Never read/store this cookie in JS/localStorage.' }, csrfHeader: { type:'apiKey',in:'header',name:'X-CSRF-Token',description:'Use current csrfToken from bootstrap/login; required together with the cookie on protected writes.' } } },
};
