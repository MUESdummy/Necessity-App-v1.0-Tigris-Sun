"""Exercise production migration constraints with isolated SQLite state."""
import sqlite3, unittest
from pathlib import Path
class Storage(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.db.execute('PRAGMA foreign_keys=ON')
        for migration in sorted(Path('drizzle').glob('*.sql')): self.db.executescript(migration.read_text())
        for uid in ('alice','bob'):
            self.db.execute('INSERT INTO accounts VALUES (?,1,?,?)',(uid,'proposal-2026-09-28',0))
    def tearDown(self): self.db.close()
    def test_grant_once(self):
        for _ in range(5): self.db.execute('INSERT OR IGNORE INTO accounts VALUES (?,1,?,?)',('alice','proposal-2026-09-28',0))
        self.assertEqual(self.db.execute('SELECT SUM(trial_copper) FROM accounts WHERE user_id=?',('alice',)).fetchone()[0],1)
    def test_trial_constraints(self):
        for qty in (-1,2):
            with self.assertRaises(sqlite3.IntegrityError): self.db.execute('UPDATE accounts SET trial_copper=? WHERE user_id=?',(qty,'alice'))
    def add_request(self,rid,user,key,days=28):
        self.db.execute('INSERT INTO research (id,user_id,request_key,question,instrument,days,status,created_at,policy_version) VALUES (?,?,?,?,?,?,?,?,?)',(rid,user,key,'Bitcoin price?','BTC',days,'awaiting_evidence',0,'proposal-2026-09-28'))
    def test_idempotency_and_isolation(self):
        self.add_request('r1','alice','same-key')
        with self.assertRaises(sqlite3.IntegrityError): self.add_request('r2','alice','same-key')
        self.add_request('r3','bob','same-key')
        rows=self.db.execute('SELECT id FROM research WHERE user_id=?',('alice',)).fetchall()
        self.assertEqual(rows,[('r1',)])
    def test_horizon_and_missing_owner(self):
        for days in (0,13,85):
            with self.assertRaises(sqlite3.IntegrityError): self.add_request(str(days),'alice',str(days),days)
        with self.assertRaises(sqlite3.IntegrityError): self.add_request('x','unknown','x')
    def test_atomic_rate_limit(self):
        sql='INSERT INTO request_limits (key,until) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET until=excluded.until WHERE request_limits.until<=? RETURNING key'
        self.assertIsNotNone(self.db.execute(sql,('alice',5000,0)).fetchone())
        self.assertIsNone(self.db.execute(sql,('alice',6000,1000)).fetchone())
        self.assertIsNotNone(self.db.execute(sql,('alice',10000,5000)).fetchone())
    def test_failure_rolls_back_batch(self):
        self.db.commit()
        with self.assertRaises(sqlite3.IntegrityError):
            with self.db:
                self.db.execute('UPDATE accounts SET trial_copper=0 WHERE user_id=?',('alice',))
                self.add_request('bad','unknown','bad')
        self.assertEqual(self.db.execute('SELECT trial_copper FROM accounts WHERE user_id=?',('alice',)).fetchone()[0],1)
    def test_deletion_cascades_private_data_and_prevents_trial_reclaim(self):
        self.add_request('r1','alice','one')
        self.db.execute("INSERT INTO preferences(user_id,updated_at) VALUES ('alice',0)")
        self.db.execute("INSERT INTO transaction_pins VALUES ('alice','salt','hash',0,0,0)")
        self.db.execute("INSERT INTO forecast_results(research_id) VALUES ('r1')")
        self.db.execute("INSERT INTO closed_accounts VALUES ('alice',1)")
        self.db.execute("DELETE FROM research WHERE user_id='alice'")
        self.db.execute("DELETE FROM accounts WHERE user_id='alice'")
        for table in ('preferences','transaction_pins','forecast_results'):
            self.assertEqual(self.db.execute('SELECT count(*) FROM '+table).fetchone()[0],0)
        self.db.execute("INSERT OR IGNORE INTO accounts SELECT 'alice',1,'v1',2 WHERE NOT EXISTS (SELECT 1 FROM closed_accounts WHERE user_id='alice')")
        self.assertIsNone(self.db.execute("SELECT * FROM accounts WHERE user_id='alice'").fetchone())
        self.assertIsNotNone(self.db.execute("SELECT * FROM accounts WHERE user_id='bob'").fetchone())
    def test_email_code_attempts_are_atomic_and_expire(self):
        self.db.execute("INSERT INTO deletion_challenges VALUES ('alice','challenge','hash',100,0,0)")
        sql='UPDATE deletion_challenges SET attempts=attempts+1 WHERE user_id=? AND attempts<5 AND expires_at>? RETURNING challenge_id'
        for _ in range(5): self.assertIsNotNone(self.db.execute(sql,('alice',10)).fetchone())
        self.assertIsNone(self.db.execute(sql,('alice',10)).fetchone())
        self.db.execute("UPDATE deletion_challenges SET attempts=0 WHERE user_id='alice'")
        self.assertIsNone(self.db.execute(sql,('alice',100)).fetchone())
    def test_preferences_default_to_no_location_no_email(self):
        self.db.execute("INSERT INTO preferences(user_id,updated_at) VALUES ('alice',0)")
        row=self.db.execute("SELECT location_enabled,email_reminders,theme FROM preferences WHERE user_id='alice'").fetchone()
        self.assertEqual(row,(0,0,'system'))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE preferences SET location_enabled=2 WHERE user_id='alice'")
    def test_guest_trial_success_is_immutable_and_only_one_lease_wins(self):
        self.db.execute("INSERT INTO guest_trials(token_hash,created_at,expires_at) VALUES ('guest',0,100000)")
        sql='UPDATE guest_trials SET lease_until=? WHERE token_hash=? AND payload IS NULL AND lease_until<=? RETURNING token_hash'
        self.assertIsNotNone(self.db.execute(sql,(45000,'guest',0)).fetchone())
        self.assertIsNone(self.db.execute(sql,(45001,'guest',1)).fetchone())
        self.db.execute("UPDATE guest_trials SET payload='original',lease_until=0 WHERE token_hash='guest' AND lease_until=45000 AND payload IS NULL")
        self.assertIsNone(self.db.execute(sql,(90000,'guest',50000)).fetchone())
        self.assertEqual(self.db.execute("SELECT payload FROM guest_trials WHERE token_hash='guest'").fetchone()[0],'original')
    def test_failed_trial_preserves_credit_and_can_retry(self):
        self.db.execute("INSERT INTO guest_trials(token_hash,lease_until,created_at,expires_at) VALUES ('guest',45000,0,100000)")
        self.db.execute("UPDATE guest_trials SET lease_until=0 WHERE token_hash='guest' AND lease_until=45000")
        self.assertEqual(self.db.execute("SELECT payload,lease_until FROM guest_trials WHERE token_hash='guest'").fetchone(),(None,0))
    def test_guest_claim_is_one_owner_and_cascades_on_account_deletion(self):
        self.db.execute("INSERT INTO guest_trials(token_hash,payload,created_at,expires_at) VALUES ('guest','{}',0,100000)")
        q='UPDATE guest_trials SET user_id=? WHERE token_hash=? AND (user_id IS NULL OR user_id=?)'
        self.db.execute(q,('alice','guest','alice'));self.db.execute(q,('bob','guest','bob'))
        self.assertEqual(self.db.execute("SELECT user_id FROM guest_trials WHERE token_hash='guest'").fetchone()[0],'alice')
        self.db.execute("DELETE FROM accounts WHERE user_id='alice'")
        self.assertIsNone(self.db.execute("SELECT * FROM guest_trials WHERE token_hash='guest'").fetchone())
    def test_ent_release_has_separate_copper_and_preserves_original(self):
        self.db.execute("INSERT INTO guest_trials(token_hash,payload,created_at,expires_at) VALUES ('g','earlier',1,999999)")
        self.db.execute("INSERT INTO ent_trials(token_hash,lease_until,progress) VALUES ('g',90000,'gathering')")
        self.db.execute("UPDATE ent_trials SET lease_until=0,progress=NULL WHERE token_hash='g' AND lease_until=90000 AND payload IS NULL")
        self.assertEqual(self.db.execute("SELECT payload,lease_until,progress FROM ent_trials").fetchone(),(None,0,None))
        self.db.execute("UPDATE ent_trials SET payload='new',user_id='alice' WHERE token_hash='g' AND payload IS NULL")
        self.assertEqual(self.db.execute("SELECT payload FROM guest_trials").fetchone()[0],'earlier')
        self.assertEqual(self.db.execute("SELECT payload FROM ent_trials").fetchone()[0],'new')
        self.db.execute("DELETE FROM accounts WHERE user_id='alice'")
        self.assertIsNone(self.db.execute("SELECT payload FROM ent_trials").fetchone())
        self.assertEqual(self.db.execute("SELECT payload FROM guest_trials").fetchone()[0],'earlier')

class DeletionLinkMigration(unittest.TestCase):
    def test_existing_links_use_index_and_legacy_challenges_are_preserved(self):
        database = sqlite3.connect(':memory:')
        self.addCleanup(database.close)
        database.execute('PRAGMA foreign_keys=ON')
        migration = Path('drizzle/0012_deletion_link_lookup.sql')
        for previous in sorted(migration.parent.glob('*.sql')):
            if previous.name < migration.name:
                database.executescript(previous.read_text())
        rows = [('issue-'+str(i), 'link-v1', 'hash-'+str(i), 200, 0, 1) for i in range(512)]
        rows.extend([('legacy', 'old-code', 'hash-2', 200, 2, 1),
                     ('expired', 'link-v1', 'expired-hash', 100, 0, 1)])
        database.executemany('INSERT INTO accounts VALUES (?,1,?,0)', ((r[0], 'fixture') for r in rows))
        database.executemany('INSERT INTO deletion_challenges VALUES (?,?,?,?,?,?)', rows)
        contents = 'SELECT * FROM deletion_challenges ORDER BY user_id'
        before = database.execute(contents).fetchall()
        lookup = "SELECT user_id FROM deletion_challenges WHERE challenge_id='link-v1' AND code_hash=? AND expires_at>?"
        database.executescript(migration.read_text())
        self.assertEqual(database.execute(contents).fetchall(), before)
        self.assertEqual(database.execute(lookup, ('hash-2', 100)).fetchall(), [('issue-2',)])
        self.assertEqual(database.execute(lookup, ('expired-hash', 100)).fetchall(), [])
        plan = database.execute('EXPLAIN QUERY PLAN '+lookup, ('hash-2', 100)).fetchall()
        self.assertTrue(any('SEARCH' in row[3] and 'deletion_link_hash_expiry' in row[3] for row in plan), plan)
        self.assertEqual(database.execute('PRAGMA foreign_key_check').fetchall(), [])


class ProgressNoticeMigration(unittest.TestCase):
    def test_progress_preferences_and_existing_outbox_survive_upgrade(self):
        database = sqlite3.connect(':memory:')
        self.addCleanup(database.close)
        database.execute('PRAGMA foreign_keys=ON')
        migration = Path('drizzle/0013_copper_progress_notices.sql')
        for previous in sorted(migration.parent.glob('*.sql')):
            if previous.name < migration.name:
                database.executescript(previous.read_text())
        database.execute("INSERT INTO accounts VALUES ('owner',0,'fixture',1)")
        database.execute("INSERT INTO demo_accounts VALUES ('owner','test','fixture',1)")
        database.execute("INSERT INTO demo_research_jobs(id,user_id,instrument,delivery,reference_at,matures_at,started_at) VALUES ('job','owner','BTC','email',1,99999,2)")
        database.execute("INSERT INTO copper_mail_preferences VALUES ('owner',1,0,1,1,22,0)")
        rows = [('mail-'+kind,'job',kind,20,4,45000,'researching',22,100,sent,80,1)
                for kind,sent in [('release',31),('weekly',None)]]
        for index,(attempts,sent) in enumerate([(1,None),(1,37),(0,None)]):
            forecast = 'forecast-'+str(index)
            database.execute("INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload) VALUES (?,'owner','BTC',?,1,'fixture','{}')",(forecast,99+index))
            database.execute("INSERT INTO demo_mail(id,forecast_id,kind,created_at,attempts,sent_at,available_at) VALUES (?,?,'reminder',4,?,?,5)",('notice-'+str(index),forecast,attempts,sent))
            database.execute("INSERT INTO demo_research_mail(id,forecast_id,available_at,attempts,sent_at) VALUES (?,?,5,?,?)",('ready-'+str(index),forecast,attempts,sent))
        database.executemany('INSERT INTO copper_job_mail VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', rows)
        database.executescript(migration.read_text())
        self.assertEqual(database.execute('SELECT * FROM copper_job_mail ORDER BY id').fetchall(), rows)
        self.assertEqual(database.execute('SELECT * FROM copper_mail_preferences').fetchone(),
                         ('owner',1,0,1,1,22,0,0,0,None,None))
        markers = database.execute('SELECT notice_id,user_id,attempted_at,body_hash FROM notice_dispatch_attempts ORDER BY notice_id').fetchall()
        self.assertEqual(markers, [(kind,'owner',0,'legacy-unconfirmed') for kind in ['mail-weekly','notice-0','ready-0']])
        daily = ('mail-daily','job','daily',20,4,45000,'researching',22,100,None,0,0)
        database.execute('INSERT INTO copper_job_mail VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', daily)
        with self.assertRaises(sqlite3.IntegrityError):
            database.execute('INSERT INTO copper_job_mail VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', ('bad','job','other')+daily[3:])
        database.execute("INSERT INTO copper_progress_schedule VALUES ('job',111,222)")
        database.execute("INSERT INTO notice_dispatch_attempts VALUES ('mail-daily','owner',42,'digest')")
        with self.assertRaises(sqlite3.IntegrityError):
            database.execute("INSERT INTO notice_dispatch_attempts VALUES ('mail-daily','owner',43,'other')")
        for column in ['daily_due','weekly_due']:
            count = database.execute(f'SELECT count(*) FROM copper_progress_schedule WHERE {column}<=?', (222,)).fetchone()
            plan = database.execute(f'EXPLAIN QUERY PLAN SELECT job_id FROM copper_progress_schedule WHERE {column}<=?', (222,)).fetchall()
            self.assertEqual(count, (1,))
            self.assertTrue(any('copper_progress_'+column in row[3] for row in plan), plan)
        self.assertEqual(database.execute('PRAGMA foreign_keys').fetchone(),(1,))
        self.assertEqual(database.execute('PRAGMA foreign_key_check').fetchall(),[])
        database.execute("DELETE FROM accounts WHERE user_id='owner'")
        for table in ['copper_progress_schedule','copper_job_mail','copper_mail_preferences','notice_dispatch_attempts']:
            self.assertEqual(database.execute(f'SELECT count(*) FROM {table}').fetchone(),(0,))

if __name__=='__main__': unittest.main()
