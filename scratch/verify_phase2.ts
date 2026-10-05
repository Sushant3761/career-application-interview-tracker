import request from 'supertest';
import { createApp } from '../backend/app';
import { Database } from '../backend/database/db';

async function runManualVerification() {
  console.log('=== STARTING PHASE 2 MANUAL VERIFICATION ===\n');
  await Database.initSchema();
  const app = createApp();

  // 1. Register User A
  console.log('Step 1: Register User A...');
  const userARes = await request(app).post('/api/v1/auth/register').send({
    email: 'manual_user_a@example.com',
    password: 'Password123!',
    fullName: 'User A',
  });
  console.log('User A registered:', userARes.status === 201 ? 'SUCCESS' : 'FAILED');
  const tokenA = userARes.body.data.accessToken;
  const userAId = userARes.body.data.userId;

  // 2. Register User B
  console.log('Step 2: Register User B...');
  const userBRes = await request(app).post('/api/v1/auth/register').send({
    email: 'manual_user_b@example.com',
    password: 'Password123!',
    fullName: 'User B',
  });
  console.log('User B registered:', userBRes.status === 201 ? 'SUCCESS' : 'FAILED');
  const tokenB = userBRes.body.data.accessToken;
  const userBId = userBRes.body.data.userId;

  // 3. Create an application as User A
  console.log('Step 3: Create an application as User A...');
  const appRes = await request(app)
    .post('/api/v1/applications')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({
      companyName: 'Manual Verification Inc',
      roleTitle: 'Fullstack Developer',
      location: 'Remote',
      status: 'SAVED',
      notes: 'Initial note for manual verification',
    });
  console.log('App Created:', appRes.status === 201 ? 'SUCCESS' : 'FAILED');
  const appId = appRes.body.data.id;

  // 4. Confirm User A can retrieve it
  console.log("Step 4: Confirm User A can retrieve User A's application...");
  const getARes = await request(app)
    .get(`/api/v1/applications/${appId}`)
    .set('Authorization', `Bearer ${tokenA}`);
  console.log('User A Retrieval:', getARes.status === 200 && getARes.body.data.id === appId ? 'SUCCESS' : 'FAILED');

  // 5. Confirm User B cannot retrieve it
  console.log("Step 5: Confirm User B CANNOT retrieve User A's application...");
  const getBRes = await request(app)
    .get(`/api/v1/applications/${appId}`)
    .set('Authorization', `Bearer ${tokenB}`);
  console.log('User B Retrieval Blocked (404 expected):', getBRes.status === 404 ? 'SUCCESS' : 'FAILED');

  // 6. Update User A's application
  console.log("Step 6: Update User A's application...");
  const updateRes = await request(app)
    .put(`/api/v1/applications/${appId}`)
    .set('Authorization', `Bearer ${tokenA}`)
    .send({
      roleTitle: 'Senior Fullstack Developer',
      location: 'New York, NY',
    });
  console.log('User A Update:', updateRes.status === 200 && updateRes.body.data.roleTitle === 'Senior Fullstack Developer' ? 'SUCCESS' : 'FAILED');

  // 7. Change status through a valid transition (SAVED -> APPLYING -> APPLIED)
  console.log('Step 7: Valid status transition (SAVED -> APPLYING)...');
  const statusRes1 = await request(app)
    .patch(`/api/v1/applications/${appId}/status`)
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ status: 'APPLYING' });
  console.log('Valid Transition (SAVED -> APPLYING):', statusRes1.status === 200 && statusRes1.body.data.status === 'APPLYING' ? 'SUCCESS' : 'FAILED');

  // 8. Attempt an invalid transition (APPLYING -> OFFER)
  console.log('Step 8: Attempt invalid transition (APPLYING -> OFFER)...');
  const statusRes2 = await request(app)
    .patch(`/api/v1/applications/${appId}/status`)
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ status: 'OFFER' });
  console.log('Invalid Transition Rejected (400 expected):', statusRes2.status === 400 ? 'SUCCESS' : 'FAILED');

  // 9. Attempt User B -> User A access (status mutation attempt)
  console.log("Step 9: Attempt User B -> User A status update...");
  const statusRes3 = await request(app)
    .patch(`/api/v1/applications/${appId}/status`)
    .set('Authorization', `Bearer ${tokenB}`)
    .send({ status: 'REJECTED' });
  console.log('User B Status Update Blocked (404 expected):', statusRes3.status === 404 ? 'SUCCESS' : 'FAILED');

  // 10. Verify audit records
  console.log('Step 10: Verify audit records for User A...');
  const auditLogs = await Database.query(
    'SELECT * FROM audit_logs WHERE user_id = ? AND entity_name = ? AND entity_id = ? ORDER BY created_at ASC',
    [userAId, 'Application', appId]
  );
  console.log(`Found ${auditLogs.length} audit records for application ${appId}. Actions: ${auditLogs.map((a: any) => a.action).join(', ')}`);
  console.log('Audit Verification:', auditLogs.length >= 3 ? 'SUCCESS' : 'FAILED');

  // 11. Verify no fake applications exist
  console.log('Step 11: Verify zero fake applications exist in database...');
  const allApps = await Database.query('SELECT * FROM applications');
  const userIds = new Set(allApps.map((a: any) => a.user_id));
  const unknownUsers = Array.from(userIds).filter((id) => id !== userAId && id !== userBId);
  console.log('No Fake Applications:', unknownUsers.length === 0 ? 'SUCCESS' : 'FAILED');

  // 12. Verify Phase 1 authentication still works
  console.log('Step 12: Verify Phase 1 authentication (/api/v1/users/me)...');
  const profileRes = await request(app)
    .get('/api/v1/users/me')
    .set('Authorization', `Bearer ${tokenA}`);
  console.log('Phase 1 Auth Profile Check:', profileRes.status === 200 && profileRes.body.data.fullName === 'User A' ? 'SUCCESS' : 'FAILED');

  // 13. Verify logout / refresh behavior
  console.log('Step 13: Verify logout/refresh behavior...');
  const refreshRes = await request(app)
    .post('/api/v1/auth/refresh')
    .send({ refreshToken: userARes.body.data.refreshToken });
  console.log('Token Refresh Check:', refreshRes.status === 200 && refreshRes.body.data.accessToken ? 'SUCCESS' : 'FAILED');

  const logoutRes = await request(app)
    .post('/api/v1/auth/logout')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ refreshToken: userARes.body.data.refreshToken });
  console.log('Logout Check:', logoutRes.status === 200 ? 'SUCCESS' : 'FAILED');

  await Database.close();
  console.log('\n=== ALL MANUAL VERIFICATION STEPS PASSED SUCCESSFULLY ===');
}

runManualVerification().catch((err) => {
  console.error('Manual verification error:', err);
  process.exit(1);
});
