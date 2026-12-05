const assert = require('assert');
const requireGroupAccess = require('../middleware/groupAuth.middleware');
const { User } = require('../models');

async function testGroupPermissions() {
  console.log('Testing WhatsApp Groups Permission & Access Control...');

  // Mock disabled user
  const originalFindById = User.findById;
  User.findById = (id) => ({
    exec: async () => ({
      _id: id,
      email: 'test@example.com',
      status: 'active',
      isDeleted: false,
      featuresEnabled: { groups: false }
    }),
    then: function(resolve) {
      return resolve({
        _id: id,
        email: 'test@example.com',
        status: 'active',
        isDeleted: false,
        featuresEnabled: { groups: false }
      });
    }
  });

  // Test 1: Access denied when groups: false
  let statusCode = null;
  let responseData = null;
  let nextCalled = false;

  const reqDisabled = { userId: 'user_123', user: { _id: 'user_123' } };
  const resDisabled = {
    status: (code) => {
      statusCode = code;
      return {
        json: (data) => { responseData = data; }
      };
    }
  };

  await requireGroupAccess(reqDisabled, resDisabled, () => { nextCalled = true; });

  assert.strictEqual(statusCode, 403, 'Should return 403 when groups: false');
  assert.strictEqual(responseData.code, 'GROUPS_ACCESS_DISABLED');
  assert.strictEqual(nextCalled, false, 'next() should not be called when permission denied');
  console.log('✅ [Permission Test 1] Passed: Denies access (403 GROUPS_ACCESS_DISABLED) when groups: false');

  // Test 2: Access permitted when groups: true
  User.findById = (id) => ({
    exec: async () => ({
      _id: id,
      email: 'test_allowed@example.com',
      status: 'active',
      isDeleted: false,
      featuresEnabled: { groups: true }
    }),
    then: function(resolve) {
      return resolve({
        _id: id,
        email: 'test_allowed@example.com',
        status: 'active',
        isDeleted: false,
        featuresEnabled: { groups: true }
      });
    }
  });

  statusCode = null;
  responseData = null;
  nextCalled = false;

  const reqEnabled = { userId: 'user_456', user: { _id: 'user_456' } };
  const resEnabled = {
    status: (code) => {
      statusCode = code;
      return { json: (data) => { responseData = data; } };
    }
  };

  await requireGroupAccess(reqEnabled, resEnabled, () => { nextCalled = true; });

  assert.strictEqual(nextCalled, true, 'next() should be called when groups: true');
  assert.strictEqual(statusCode, null, 'No error status when permitted');
  console.log('✅ [Permission Test 2] Passed: Allows access when groups: true');

  // Restore
  User.findById = originalFindById;
  console.log('🎉 All Group Permission Tests Passed Successfully!');
}

testGroupPermissions().catch(err => {
  console.error(err);
  process.exit(1);
});
