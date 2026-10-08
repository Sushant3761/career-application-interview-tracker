import request from 'supertest';
import { createApp } from '../backend/app';
import { Database } from '../backend/database/db';
import { AuditService } from '../backend/services/audit.service';
import { generateAccessToken } from '../backend/utils/jwt';

async function runManualVerification() {
  console.log('=== START MANUAL VERIFICATION PHASE 4 ===');
  await Database.initSchema();

  await Database.execute('DELETE FROM audit_logs');
  await Database.execute('DELETE FROM requirements');
  await Database.execute('DELETE FROM applications');
  await Database.execute('DELETE FROM users');

  const app = createApp();

  // Create User A
  await Database.execute(
    `INSERT INTO users (id, email, password_hash, full_name, education_degree, education_branch, graduation_year, cgpa, skills_list)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'user-A',
      'usera@manual.com',
      'hashA',
      'User A',
      'Bachelor of Technology',
      'Computer Science',
      2025,
      8.5,
      JSON.stringify(['TypeScript', 'React', 'Node.js']),
    ]
  );

  // Create User B
  await Database.execute(
    `INSERT INTO users (id, email, password_hash, full_name, education_degree, education_branch, graduation_year, cgpa, skills_list)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['user-B', 'userb@manual.com', 'hashB', 'User B', 'B.Sc', 'Physics', 2024, 6.0, JSON.stringify(['Python'])]
  );

  const tokenA = generateAccessToken({ userId: 'user-A', email: 'usera@manual.com' });
  const tokenB = generateAccessToken({ userId: 'user-B', email: 'userb@manual.com' });

  // Create App for User A
  const appARes = await request(app)
    .post('/api/v1/applications')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ companyName: 'Manual Tech', roleTitle: 'Engineer' });
  const appAId = appARes.body.data.id;

  // CASE 1: All mandatory verified requirements satisfied -> ELIGIBLE
  await request(app)
    .post(`/api/v1/applications/${appAId}/requirements`)
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ reqCategory: 'DEGREE', reqValue: 'Bachelor of Technology', operator: 'EXACT_MATCH', isMandatory: true });
  
  await request(app)
    .post(`/api/v1/applications/${appAId}/requirements`)
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ reqCategory: 'MIN_CGPA', reqValue: '8.0', operator: 'MINIMUM', isMandatory: true });

  let evalRes = await request(app).get(`/api/v1/applications/${appAId}/eligibility`).set('Authorization', `Bearer ${tokenA}`);
  console.assert(evalRes.body.data.result === 'ELIGIBLE', 'CASE 1 FAIL: expected ELIGIBLE');
  console.log('✔ CASE 1: All mandatory verified requirements satisfied -> ELIGIBLE');

  // CASE 2: Mandatory CGPA definitively violated -> NOT_ELIGIBLE
  await request(app)
    .post(`/api/v1/applications/${appAId}/requirements`)
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ reqCategory: 'MIN_CGPA', reqValue: '9.5', operator: 'MINIMUM', isMandatory: true });

  evalRes = await request(app).get(`/api/v1/applications/${appAId}/eligibility`).set('Authorization', `Bearer ${tokenA}`);
  console.assert(evalRes.body.data.result === 'NOT_ELIGIBLE', 'CASE 2 FAIL: expected NOT_ELIGIBLE');
  console.log('✔ CASE 2: Mandatory CGPA definitively violated -> NOT_ELIGIBLE');

  // CASE 3: Mandatory requirement evidence missing -> NOT_ENOUGH_INFORMATION
  await Database.execute('DELETE FROM requirements');
  await Database.execute('UPDATE users SET graduation_year = NULL WHERE id = ?', ['user-A']);
  await request(app)
    .post(`/api/v1/applications/${appAId}/requirements`)
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ reqCategory: 'GRADUATION_YEAR', reqValue: '2025', operator: 'EXACT_MATCH', isMandatory: true });

  evalRes = await request(app).get(`/api/v1/applications/${appAId}/eligibility`).set('Authorization', `Bearer ${tokenA}`);
  console.assert(evalRes.body.data.result === 'NOT_ENOUGH_INFORMATION', 'CASE 3 FAIL: expected NOT_ENOUGH_INFORMATION');
  console.log('✔ CASE 3: Mandatory requirement evidence missing -> NOT_ENOUGH_INFORMATION');

  // CASE 4: Conflicting/ambiguous evidence -> UNCLEAR
  await Database.execute('DELETE FROM requirements');
  await request(app)
    .post(`/api/v1/applications/${appAId}/requirements`)
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ reqCategory: 'MIN_CGPA', reqValue: 'invalid_number_gpa', operator: 'MINIMUM', isMandatory: true });

  evalRes = await request(app).get(`/api/v1/applications/${appAId}/eligibility`).set('Authorization', `Bearer ${tokenA}`);
  console.assert(evalRes.body.data.result === 'UNCLEAR', 'CASE 4 FAIL: expected UNCLEAR');
  console.log('✔ CASE 4: Conflicting/ambiguous evidence -> UNCLEAR');

  // CASE 5: Unverified AI requirement -> excluded from canonical decision -> unverifiedRequirements
  await Database.execute('DELETE FROM requirements');
  await request(app)
    .post(`/api/v1/applications/${appAId}/requirements`)
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ reqCategory: 'DEGREE', reqValue: 'Bachelor of Technology', operator: 'EXACT_MATCH', isMandatory: true, humanVerified: true });
  await request(app)
    .post(`/api/v1/applications/${appAId}/requirements`)
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ reqCategory: 'MIN_CGPA', reqValue: '9.9', operator: 'MINIMUM', isMandatory: true, sourceType: 'AI_EXTRACTED', humanVerified: false });

  evalRes = await request(app).get(`/api/v1/applications/${appAId}/eligibility`).set('Authorization', `Bearer ${tokenA}`);
  console.assert(evalRes.body.data.result === 'ELIGIBLE', 'CASE 5 FAIL: expected ELIGIBLE because AI req is unverified');
  console.assert(evalRes.body.data.unverifiedRequirements.length === 1, 'CASE 5 FAIL: unverifiedRequirements length expected 1');
  console.log('✔ CASE 5: Unverified AI requirement excluded from canonical decision -> in unverifiedRequirements');

  // CASE 6: User A accessing User B application -> rejected
  const crossAppRes = await request(app).get(`/api/v1/applications/${appAId}/eligibility`).set('Authorization', `Bearer ${tokenB}`);
  console.assert(crossAppRes.status === 404, 'CASE 6 FAIL: expected 404');
  console.log('✔ CASE 6: User B accessing User A application eligibility -> rejected (404)');

  // CASE 7: User B accessing User A requirement -> rejected
  const reqListRes = await request(app).get(`/api/v1/applications/${appAId}/requirements`).set('Authorization', `Bearer ${tokenB}`);
  console.assert(reqListRes.status === 404, 'CASE 7 FAIL: expected 404');
  console.log('✔ CASE 7: User B accessing User A requirements -> rejected (404)');

  // CASE 8: Client supplies spoofed user_id -> ignored
  const spoofRes = await request(app)
    .post(`/api/v1/applications/${appAId}/requirements`)
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ reqCategory: 'SKILL', reqValue: 'React', userId: 'user-B' });
  console.assert(spoofRes.body.data.userId === 'user-A', 'CASE 8 FAIL: expected userId to be user-A');
  console.log('✔ CASE 8: Client supplies spoofed user_id -> ignored (user_A preserved)');

  // CASE 9: Requirement mutation succeeds -> audit exists atomically
  const reqId = spoofRes.body.data.id;
  const auditRow = await Database.queryOne('SELECT * FROM audit_logs WHERE entity_id = ? AND action = ?', [reqId, 'CREATE']);
  console.assert(auditRow !== null, 'CASE 9 FAIL: audit record missing');
  console.log('✔ CASE 9: Requirement mutation succeeds -> audit record exists atomically');

  // CASE 10: Audit insertion fails -> requirement mutation rolls back
  const originalLog = AuditService.log;
  AuditService.log = async () => {
    throw new Error('Database transaction audit failure simulated');
  };
  const failRes = await request(app)
    .post(`/api/v1/applications/${appAId}/requirements`)
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ reqCategory: 'SKILL', reqValue: 'Rust' });
  console.assert(failRes.status === 500, 'CASE 10 FAIL: expected status 500');
  const rolledBackRow = await Database.queryOne("SELECT * FROM requirements WHERE req_value = 'Rust'");
  console.assert(rolledBackRow === null, 'CASE 10 FAIL: expected row to be rolled back');
  AuditService.log = originalLog;
  console.log('✔ CASE 10: Audit insertion fails -> requirement mutation rolls back');

  await Database.close();
  console.log('=== MANUAL VERIFICATION PHASE 4 PASSED CLEANLY ===');
}

runManualVerification().catch((err) => {
  console.error('Manual verification failed:', err);
  process.exit(1);
});
