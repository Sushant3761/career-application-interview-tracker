process.env.NODE_ENV = 'test';
import request from 'supertest';
import { createApp } from '../backend/app';
import { Database } from '../backend/database/db';

async function runManualVerification() {
  console.log('=== STARTING MANUAL VERIFICATION FOR PHASE 2 ===\n');
  
  await Database.initSchema();
  const app = createApp();

  // 1. Register User A
  console.log('Step 1: Register User A...');
  const userARes = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'usera_manual@example.com', password: 'Password123!', fullName: 'User A' });
  if (userARes.status !== 201) throw new Error(`User A registration failed: ${userARes.status}`);
  const userAToken = userARes.body.data.accessToken;
  const userARefreshToken = userARes.body.data.refreshToken;
  const userAId = userARes.body.data.userId;
  console.log('✓ User A registered:', userAId);

  // 2. Register User B
  console.log('\nStep 2: Register User B...');
  const userBRes = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'userb_manual@example.com', password: 'Password123!', fullName: 'User B' });
  if (userBRes.status !== 201) throw new Error(`User B registration failed: ${userBRes.status}`);
  const userBToken = userBRes.body.data.accessToken;
  const userBId = userBRes.body.data.userId;
  console.log('✓ User B registered:', userBId);

  // 3. Create an application as User A
  console.log('\nStep 3: Create application as User A...');
  const createRes = await request(app)
    .post('/api/v1/applications')
    .set('Authorization', `Bearer ${userAToken}`)
    .send({
      companyName: 'Acme Manual Corp',
      roleTitle: 'Software Engineer',
      location: 'San Francisco, CA',
      workMode: 'REMOTE',
      employmentType: 'FULL_TIME',
      jobUrl: 'https://acme.com/jobs/123',
      sourceType: 'USER_PROVIDED',
      status: 'SAVED',
    });
  if (createRes.status !== 201) throw new Error(`App creation failed: ${createRes.status}`);
  const appId = createRes.body.data.id;
  console.log('✓ Application created with ID:', appId);

  // 4. Confirm User A can retrieve it
  console.log('\nStep 4: User A retrieves application...');
  const getARes = await request(app)
    .get(`/api/v1/applications/${appId}`)
    .set('Authorization', `Bearer ${userAToken}`);
  if (getARes.status !== 200 || getARes.body.data.id !== appId) {
    throw new Error(`User A retrieval failed: ${getARes.status}`);
  }
  console.log('✓ User A retrieved application successfully.');

  // 5. Confirm User B cannot retrieve it
  console.log('\nStep 5: User B attempts to retrieve User A application...');
  const getBRes = await request(app)
    .get(`/api/v1/applications/${appId}`)
    .set('Authorization', `Bearer ${userBToken}`);
  if (getBRes.status !== 404) {
    throw new Error(`User B was able to retrieve or discover User A app! Status: ${getBRes.status}`);
  }
  console.log('✓ User B received 404 NOT_FOUND as expected.');

  // 6. Update User A's application
  console.log("\nStep 6: Update User A's application...");
  const updateRes = await request(app)
    .put(`/api/v1/applications/${appId}`)
    .set('Authorization', `Bearer ${userAToken}`)
    .send({ roleTitle: 'Senior Software Engineer' });
  if (updateRes.status !== 200 || updateRes.body.data.roleTitle !== 'Senior Software Engineer') {
    throw new Error(`Update failed: ${updateRes.status}`);
  }
  console.log("✓ User A application updated.");

  // 7. Change its status through a valid transition
  console.log('\nStep 7: Valid status transition SAVED -> APPLYING -> APPLIED...');
  const statusRes1 = await request(app)
    .patch(`/api/v1/applications/${appId}/status`)
    .set('Authorization', `Bearer ${userAToken}`)
    .send({ status: 'APPLYING' });
  if (statusRes1.status !== 200 || statusRes1.body.data.status !== 'APPLYING') {
    throw new Error(`Status change SAVED->APPLYING failed: ${statusRes1.status}`);
  }
  const statusRes2 = await request(app)
    .patch(`/api/v1/applications/${appId}/status`)
    .set('Authorization', `Bearer ${userAToken}`)
    .send({ status: 'APPLIED' });
  if (statusRes2.status !== 200 || statusRes2.body.data.status !== 'APPLIED') {
    throw new Error(`Status change APPLYING->APPLIED failed: ${statusRes2.status}`);
  }
  console.log('✓ Valid status transitions succeeded.');

  // 8. Attempt an invalid transition
  console.log('\nStep 8: Attempt invalid transition APPLIED -> SAVED...');
  const invalidStatusRes = await request(app)
    .patch(`/api/v1/applications/${appId}/status`)
    .set('Authorization', `Bearer ${userAToken}`)
    .send({ status: 'SAVED' });
  if (invalidStatusRes.status !== 400) {
    throw new Error(`Invalid status transition was not rejected! Status: ${invalidStatusRes.status}`);
  }
  console.log('✓ Invalid status transition rejected with HTTP 400.');

  // 9. Attempt User B -> User A access (PUT and PATCH)
  console.log('\nStep 9: Attempt User B update & status change on User A app...');
  const putBRes = await request(app)
    .put(`/api/v1/applications/${appId}`)
    .set('Authorization', `Bearer ${userBToken}`)
    .send({ companyName: 'Hacked Corp' });
  if (putBRes.status !== 404) throw new Error(`User B PUT was not blocked! Status: ${putBRes.status}`);

  const patchBRes = await request(app)
    .patch(`/api/v1/applications/${appId}/status`)
    .set('Authorization', `Bearer ${userBToken}`)
    .send({ status: 'REJECTED' });
  if (patchBRes.status !== 404) throw new Error(`User B PATCH was not blocked! Status: ${patchBRes.status}`);
  console.log('✓ User B cross-user access attempts blocked with 404.');

  // 10. Verify audit records
  console.log('\nStep 10: Verify audit records in database...');
  const auditLogs = await Database.query(
    'SELECT * FROM audit_logs WHERE user_id = ? AND entity_id = ? ORDER BY created_at ASC',
    [userAId, appId]
  );
  if (auditLogs.length !== 4) { // CREATE, UPDATE, STATUS_CHANGE (SAVED->APPLYING), STATUS_CHANGE (APPLYING->APPLIED)
    throw new Error(`Expected 4 audit records, found ${auditLogs.length}`);
  }
  console.log(`✓ Verified ${auditLogs.length} audit records generated in database.`);

  // 11. Verify no fake applications exist
  console.log('\nStep 11: Verify no fake applications exist...');
  const allApps = await Database.query('SELECT * FROM applications');
  if (allApps.length !== 1) {
    throw new Error(`Unexpected application count: ${allApps.length}`);
  }
  console.log('✓ Verified only genuine user applications exist in database.');

  // 12. Verify Phase 1 authentication still works (login)
  console.log('\nStep 12: Verify Phase 1 login...');
  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'usera_manual@example.com', password: 'Password123!' });
  if (loginRes.status !== 200 || !loginRes.body.data.accessToken) {
    throw new Error(`Phase 1 login failed: ${loginRes.status}`);
  }
  console.log('✓ Phase 1 authentication verified.');

  // 13. Verify logout / refresh behavior
  console.log('\nStep 13: Verify Phase 1 refresh & logout...');
  const refreshRes = await request(app)
    .post('/api/v1/auth/refresh')
    .send({ refreshToken: userARefreshToken });
  if (refreshRes.status !== 200 || !refreshRes.body.data.accessToken) {
    throw new Error(`Phase 1 refresh failed: ${refreshRes.status}`);
  }

  const logoutRes = await request(app)
    .post('/api/v1/auth/logout')
    .set('Authorization', `Bearer ${refreshRes.body.data.accessToken}`)
    .send({ refreshToken: refreshRes.body.data.refreshToken });
  if (logoutRes.status !== 200) {
    throw new Error(`Phase 1 logout failed: ${logoutRes.status}`);
  }
  console.log('✓ Phase 1 refresh and logout verified.');

  await Database.close();
  console.log('\n=== MANUAL VERIFICATION SUCCESSFUL: ALL 13 CHECKS PASSED ===');
}

runManualVerification().catch((err) => {
  console.error('Manual verification FAILED:', err);
  process.exit(1);
});
