import { sqliteTable, text, integer, index, uniqueIndex, check } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
export const accounts = sqliteTable('accounts', {
    userId: text('user_id').primaryKey(), trialCopper: integer('trial_copper').notNull().default(1),
    acceptedVersion: text('accepted_version').notNull(), createdAt: integer('created_at').notNull(),
}, t => [check('trial_nonnegative', sql `${t.trialCopper} >= 0 AND ${t.trialCopper} <= 1`)]);
export const research = sqliteTable('research', {
    id: text('id').primaryKey(), userId: text('user_id').notNull().references(() => accounts.userId),
    requestKey: text('request_key').notNull(), question: text('question').notNull(), instrument: text('instrument').notNull(),
    category: text('category').notNull().default('crypto'),
    days: integer('days').notNull(), status: text('status').notNull().default('awaiting_evidence'),
    createdAt: integer('created_at').notNull(), policyVersion: text('policy_version').notNull(),
}, t => [uniqueIndex('research_idempotency').on(t.userId, t.requestKey), index('research_user_created').on(t.userId, t.createdAt), check('valid_horizon', sql `${t.days} = 12 OR (${t.days} >= 14 AND ${t.days} <= 84)`)]);
export const audits = sqliteTable('audits', {
    id: text('id').primaryKey(), userId: text('user_id').notNull(), type: text('type').notNull(),
    subject: text('subject').notNull(), at: integer('at').notNull(),
}, t => [uniqueIndex('audit_once').on(t.userId, t.type, t.subject)]);
export const cache = sqliteTable('feed_cache', {
    key: text('key').primaryKey(), payload: text('payload'), fetchedAt: integer('fetched_at').notNull().default(0),
    leaseUntil: integer('lease_until').notNull().default(0),
});
export const limits = sqliteTable('request_limits', {
    key: text('key').primaryKey(), until: integer('until').notNull(),
});
export const preferences = sqliteTable('preferences', {
    userId: text('user_id').primaryKey().references(() => accounts.userId, { onDelete: 'cascade' }),
    theme: text('theme').notNull().default('system'), interests: text('interests').notNull().default(''),
    locationEnabled: integer('location_enabled').notNull().default(0), region: text('region'),
    emailReminders: integer('email_reminders').notNull().default(0), email: text('email'),
    updatedAt: integer('updated_at').notNull(),
}, t => [check('valid_theme', sql `${t.theme} IN ('system','light','dark')`), check('boolean_preferences', sql `${t.locationEnabled} IN (0,1) AND ${t.emailReminders} IN (0,1)`)]);
export const results = sqliteTable('forecast_results', {
    researchId: text('research_id').primaryKey().references(() => research.id, { onDelete: 'cascade' }),
    issuedAt: integer('issued_at'), maturesAt: integer('matures_at'),
    lowerBound: text('lower_bound'), upperBound: text('upper_bound'), coverage: text('coverage'),
    pointEstimate: text('point_estimate'), observedValue: text('observed_value'), observedAt: integer('observed_at'),
    unit: text('unit'), outcomeSource: text('outcome_source'), metric: text('metric'),
});
export const deletionChallenges = sqliteTable('deletion_challenges', {
    userId: text('user_id').primaryKey().references(() => accounts.userId, { onDelete: 'cascade' }),
    challengeId: text('challenge_id').notNull(), codeHash: text('code_hash').notNull(),
    expiresAt: integer('expires_at').notNull(), attempts: integer('attempts').notNull().default(0), sentAt: integer('sent_at').notNull(),
}, t => [index('deletion_link_hash_expiry').on(t.codeHash, t.expiresAt).where(sql`${t.challengeId} = 'link-v1'`)]);
export const closedAccounts = sqliteTable('closed_accounts', {
    userId: text('user_id').primaryKey(), closedAt: integer('closed_at').notNull(),
});
export const guestTrials = sqliteTable('guest_trials', {
    tokenHash: text('token_hash').primaryKey(), payload: text('payload'),
    leaseUntil: integer('lease_until').notNull().default(0),
    userId: text('user_id').references(() => accounts.userId, { onDelete: 'cascade' }),
    createdAt: integer('created_at').notNull(), expiresAt: integer('expires_at').notNull(),
}, t => [index('trial_expiry').on(t.expiresAt)]);
// A versioned copper for the ENT experiment, distinct from the original statistical trial.
export const entTrials = sqliteTable('ent_trials', {
    tokenHash: text('token_hash').primaryKey().references(() => guestTrials.tokenHash, { onDelete: 'cascade' }),
    payload: text('payload'), leaseUntil: integer('lease_until').notNull().default(0), progress: text('progress'),
    userId: text('user_id').references(() => accounts.userId, { onDelete: 'cascade' }),
});
export const transactionPins = sqliteTable('transaction_pins', {
    userId: text('user_id').primaryKey().references(() => accounts.userId, { onDelete: 'cascade' }),
    salt: text('salt').notNull(), hash: text('hash').notNull(), attempts: integer('attempts').notNull().default(0),
    blockedUntil: integer('blocked_until').notNull().default(0), updatedAt: integer('updated_at').notNull(),
});
// Private reproducibility snapshots are erased with the research account.
export const analysisRuns = sqliteTable('analysis_runs', {
    id:text('id').primaryKey(), researchId:text('research_id').notNull().references(()=>research.id,{onDelete:'cascade'}),
    receiptHash:text('receipt_hash').notNull(), previousHash:text('previous_hash'),
    payload:text('payload').notNull(), createdAt:integer('created_at').notNull(),
}, t=>[uniqueIndex('run_once').on(t.researchId,t.receiptHash), index('runs_research_time').on(t.researchId,t.createdAt)]);
// Future settlement receipts contain no account FK, name, email or free-text question.
// No public writer exists. Ethereum anchoring and settlement are deliberately not active.
export const settlementReceipts = sqliteTable('settlement_receipts', {
    commitmentHash:text('commitment_hash').primaryKey(), walletAddress:text('wallet_address').notNull(),
    chainId:integer('chain_id').notNull(), token:text('token').notNull(), tokenUnits:integer('token_units').notNull(),
    issuedAt:integer('issued_at').notNull(), maturesAt:integer('matures_at').notNull(), resolvedAt:integer('resolved_at').notNull(),
    scoreNumerator:text('score_numerator').notNull(),scoreDenominator:text('score_denominator').notNull(),
    disposition:text('disposition').notNull(),receiptHash:text('receipt_hash').notNull(), transactionHash:text('transaction_hash'),
},t=>[check('receipt_metal',sql`${t.token} IN ('copper','silver','gold')`),check('receipt_positive',sql`${t.tokenUnits}>0 AND ${t.chainId}>0`),check('receipt_order',sql`${t.issuedAt}<${t.maturesAt} AND ${t.maturesAt}<=${t.resolvedAt}`),check('receipt_disposition',sql`${t.disposition} IN ('refund','reserve')`)]);

// One pair of non-reversible eligibility tags per demo grant. Account deletion
// erases contacts and forecasts; these tags prevent re-issuing demo credits.
export const demoGrants = sqliteTable('demo_grants', {
    userTag:text('user_tag').primaryKey(), emailTag:text('email_tag').notNull().unique(), ipTag:text('ip_tag').notNull().unique(),
});
export const demoAccounts = sqliteTable('demo_accounts', {
    userId:text('user_id').primaryKey().references(()=>accounts.userId,{onDelete:'cascade'}),
    email:text('email').notNull().unique(), policy:text('policy').notNull(), createdAt:integer('created_at').notNull(),
});
// The wallet's unique email column stores a keyed lookup tag after migration.
export const privateEmailContacts = sqliteTable('private_email_contacts', {
    userId:text('user_id').primaryKey().references(()=>demoAccounts.userId,{onDelete:'cascade'}),
    ciphertext:text('ciphertext').notNull(),
});
export const emailPrivacyKeys = sqliteTable('email_privacy_keys', {
    name:text('name').primaryKey(), verifier:text('verifier').notNull(),
});
export const demoQuotes = sqliteTable('demo_quotes', {
    userId:text('user_id').primaryKey().references(()=>demoAccounts.userId,{onDelete:'cascade'}),
    id:text('id').notNull().unique(), instrument:text('instrument').notNull(), maturesAt:integer('matures_at').notNull(),
    expiresAt:integer('expires_at').notNull(), eligible:integer('eligible').notNull(), policy:text('policy').notNull(), payload:text('payload').notNull(),
});
// Quotes may be reviewed on different devices before reserving any copper.
export const demoPendingQuotes = sqliteTable('demo_pending_quotes', {
    id:text('id').primaryKey(), userId:text('user_id').notNull().references(()=>demoAccounts.userId,{onDelete:'cascade'}),
    instrument:text('instrument').notNull(), maturesAt:integer('matures_at').notNull(), expiresAt:integer('expires_at').notNull(),
    eligible:integer('eligible').notNull(), policy:text('policy').notNull(), payload:text('payload').notNull(),
},t=>[index('demo_quote_expiry').on(t.expiresAt),index('demo_quote_owner').on(t.userId)]);
export const demoForecasts = sqliteTable('demo_forecasts', {
    id:text('id').primaryKey(), userId:text('user_id').notNull().references(()=>demoAccounts.userId,{onDelete:'cascade'}),
    instrument:text('instrument').notNull(), maturesAt:integer('matures_at').notNull(), confirmedAt:integer('confirmed_at').notNull(),
    policy:text('policy').notNull(), payload:text('payload').notNull(), status:text('status').notNull().default('held'),
    observed:text('observed'), sourceUrl:text('source_url'), settledAt:integer('settled_at'), nextCheckAt:integer('next_check_at').notNull().default(0),
},t=>[uniqueIndex('demo_one_target').on(t.userId,t.instrument,t.maturesAt),index('demo_due').on(t.status,t.nextCheckAt,t.maturesAt),
    check('demo_state',sql`${t.status} IN ('held','consumed','refunded')`),
    check('demo_clock',sql`${t.confirmedAt}<${t.maturesAt} AND ((${t.status}='held' AND ${t.settledAt} IS NULL AND ${t.observed} IS NULL AND ${t.sourceUrl} IS NULL) OR (${t.status}!='held' AND ${t.settledAt} IS NOT NULL AND ${t.settledAt}>=${t.maturesAt} AND ${t.observed} IS NOT NULL AND ${t.sourceUrl} IS NOT NULL))`),
]);
export const demoMail = sqliteTable('demo_mail', {
    id:text('id').primaryKey(), forecastId:text('forecast_id').notNull().references(()=>demoForecasts.id,{onDelete:'cascade'}),
    kind:text('kind').notNull(), createdAt:integer('created_at').notNull(), sentAt:integer('sent_at'),
    leaseUntil:integer('lease_until').notNull().default(0), attempts:integer('attempts').notNull().default(0),
    availableAt:integer('available_at').notNull(),
},t=>[uniqueIndex('demo_notice_once').on(t.forecastId,t.kind),index('demo_mail_due').on(t.sentAt,t.availableAt),
    check('demo_mail_kind',sql`${t.kind} IN ('reminder','result')`)]);
// A singleton bounded scheduling lease. It contains no account identity.
export const demoTicks = sqliteTable('demo_ticks', {
    id:integer('id').primaryKey(), ticket:text('ticket').notNull(), expiresAt:integer('expires_at').notNull(), lastRun:integer('last_run').notNull().default(0),
});

// A short-lived email challenge is bound to the browser requesting the code.
export const emailChallenges = sqliteTable('email_challenges', {
    addressKey:text('address_key').primaryKey(), browserKey:text('browser_key').notNull(), proof:text('proof').notNull(),
    sentAt:integer('sent_at').notNull(), expiresAt:integer('expires_at').notNull(), attempts:integer('attempts').notNull().default(0),
}, t=>[index('email_challenge_expiry').on(t.expiresAt)]);
export const emailSessions = sqliteTable('email_sessions', {
    tokenHash:text('token_hash').primaryKey(), userId:text('user_id').notNull(), email:text('email').notNull(),
    expiresAt:integer('expires_at').notNull(),
},t=>[index('email_session_expiry').on(t.expiresAt),index('email_session_user').on(t.userId)]);
export const demoPreviews = sqliteTable('demo_previews', {
    ownerKey:text('owner_key').primaryKey(), userId:text('user_id').unique(), leaseId:text('lease_id').notNull(),
    leaseUntil:integer('lease_until').notNull(), selection:text('selection').notNull(), issuedAt:integer('issued_at'), payload:text('payload'),
});

// A paid job keeps its authenticated owner's reservation until it issues or releases it.
// Checkpointed inputs and accumulated research are private and cascade on account deletion.
export const demoResearchJobs = sqliteTable('demo_research_jobs', {
    id:text('id').primaryKey(), userId:text('user_id').notNull().references(()=>demoAccounts.userId,{onDelete:'cascade'}),
    instrument:text('instrument').notNull(), delivery:text('delivery').notNull(), referenceAt:integer('reference_at').notNull(),
    maturesAt:integer('matures_at').notNull(), startedAt:integer('started_at').notNull(), state:text('state').notNull().default('researching'),
    nextAt:integer('next_at').notNull().default(0), leaseId:text('lease_id'), leaseUntil:integer('lease_until').notNull().default(0),
    activeMs:integer('active_ms').notNull().default(0), checks:integer('checks').notNull().default(0),
    retries:integer('retries').notNull().default(0), inputs:text('inputs'), progress:text('progress'), reason:text('reason'), releasedAt:integer('released_at'),
},t=>[index('demo_research_due').on(t.state,t.nextAt,t.leaseUntil),index('demo_research_owner').on(t.userId,t.startedAt),
    check('research_state',sql`${t.state} IN ('researching','ready','released','ineligible')`),check('research_delivery',sql`${t.delivery} IN ('email','wallet')`)]);

// Separate ready notices allow an additive migration of existing wallet installations.
export const demoResearchMail = sqliteTable('demo_research_mail', {
    id:text('id').primaryKey(), forecastId:text('forecast_id').notNull().unique().references(()=>demoForecasts.id,{onDelete:'cascade'}),
    availableAt:integer('available_at').notNull(), sentAt:integer('sent_at'), leaseUntil:integer('lease_until').notNull().default(0),
    attempts:integer('attempts').notNull().default(0),
},t=>[index('demo_research_mail_due').on(t.sentAt,t.availableAt)]);

export const copperMailPreferences = sqliteTable('copper_mail_preferences', {
    userId:text('user_id').primaryKey().references(()=>demoAccounts.userId,{onDelete:'cascade'}),
    ready:integer('ready').notNull().default(0), result:integer('result').notNull().default(0),
    refund:integer('refund').notNull().default(0), weekly:integer('weekly').notNull().default(0),
    weeklySince:integer('weekly_since').notNull().default(0), legacy:integer('legacy').notNull().default(1),
    daily:integer('daily').notNull().default(0), dailySince:integer('daily_since').notNull().default(0),
    progressTime:text('progress_time'), progressZone:text('progress_zone'),
});
export const copperJobMail = sqliteTable('copper_job_mail', {
    id:text('id').primaryKey(), jobId:text('job_id').notNull().references(()=>demoResearchJobs.id,{onDelete:'cascade'}),
    kind:text('kind').notNull(), reportAt:integer('report_at').notNull(), checks:integer('checks').notNull(),
    activeMs:integer('active_ms').notNull(), jobState:text('job_state').notNull(), availableAt:integer('available_at').notNull(), expiresAt:integer('expires_at'),
    sentAt:integer('sent_at'), leaseUntil:integer('lease_until').notNull().default(0), attempts:integer('attempts').notNull().default(0),
},t=>[index('copper_job_mail_due').on(t.sentAt,t.availableAt),check('copper_job_mail_kind',sql`${t.kind} IN ('release','weekly','daily')`)]);

export const noticeDispatchAttempts = sqliteTable('notice_dispatch_attempts', {
    noticeId:text('notice_id').primaryKey().notNull(),
    userId:text('user_id').notNull().references(()=>demoAccounts.userId,{onDelete:'cascade'}),
    attemptedAt:integer('attempted_at').notNull(), bodyHash:text('body_hash').notNull(),
});
export const copperProgressSchedule = sqliteTable('copper_progress_schedule', {
    jobId:text('job_id').primaryKey().notNull().references(()=>demoResearchJobs.id,{onDelete:'cascade'}),
    dailyDue:integer('daily_due'), weeklyDue:integer('weekly_due'),
},t=>[index('copper_progress_daily_due').on(t.dailyDue),index('copper_progress_weekly_due').on(t.weeklyDue)]);
