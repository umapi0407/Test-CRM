const assert = require('assert');
const models = require('../models');
const { MONGO_CONNECT_OPTIONS } = require('../config/db');

function hasIndex(schema, expectedKeys) {
  const indexes = schema.indexes();
  const expectedJson = JSON.stringify(expectedKeys);
  return indexes.some(([fields]) => JSON.stringify(fields) === expectedJson);
}

function runTests() {
  console.log('--- RUNNING PHASE 2 BATCH 2B SCHEMA & POOL TESTS ---');

  assert(hasIndex(models.User.schema, { workspaceId: 1, role: 1, isDeleted: 1, createdAt: -1 }), 'Missing User workspace index');
  assert(hasIndex(models.User.schema, { phone: 1, isDeleted: 1 }), 'Missing User phone/isDeleted index');
  assert(hasIndex(models.Setting.schema, { businessAccountId: 1 }), 'Missing Setting businessAccountId index');

  assert(hasIndex(models.Contact.schema, { userId: 1, phone: 1 }), 'Missing Contact unique phone index');
  assert(hasIndex(models.Contact.schema, { userId: 1, lastActivity: -1, _id: -1 }), 'Missing Contact lastActivity index');
  assert(hasIndex(models.Contact.schema, { userId: 1, assignedAgentId: 1, lastActivity: -1 }), 'Missing Contact agent index');
  assert(hasIndex(models.Contact.schema, { userId: 1, tags: 1, lastActivity: -1 }), 'Missing Contact tags index');
  assert(hasIndex(models.Contact.schema, { userId: 1, createdAt: -1 }), 'Missing Contact createdAt index');
  assert(hasIndex(models.Contact.schema, { userId: 1, isStarred: 1 }), 'Missing Contact isStarred partial index');

  assert(hasIndex(models.Message.schema, { userId: 1, recipientType: 1, createdAt: -1 }), 'Missing Message recipientType compound index');
  assert(hasIndex(models.Message.schema, { userId: 1, groupId: 1, direction: 1, status: 1 }), 'Missing Message group unread index');

  assert(hasIndex(models.Template.schema, { userId: 1, createdAt: -1 }), 'Missing Template userId/createdAt index');
  assert(hasIndex(models.Template.schema, { userId: 1, name: 1 }), 'Missing Template userId/name index');
  assert(hasIndex(models.Template.schema, { userId: 1, status: 1, createdAt: -1 }), 'Missing Template status index');
  assert(hasIndex(models.Template.schema, { userId: 1, templateId: 1 }), 'Missing Template templateId index');

  assert(hasIndex(models.Notification.schema, { userId: 1, createdAt: -1 }), 'Missing Notification index');
  assert(hasIndex(models.BulkCampaign.schema, { status: 1, scheduledAt: 1 }), 'Missing BulkCampaign worker index');
  assert(hasIndex(models.Workflow.schema, { userId: 1, isActive: 1, type: 1 }), 'Missing Workflow userId index');
  assert(hasIndex(models.Workflow.schema, { isActive: 1, type: 1 }), 'Missing Workflow scheduler index');
  assert(hasIndex(models.ActivityLog.schema, { userId: 1, createdAt: -1 }), 'Missing ActivityLog index');
  assert(hasIndex(models.SystemMessage.schema, { isActive: 1, category: 1 }), 'Missing SystemMessage index');
  assert(hasIndex(models.EmailAccount.schema, { status: 1 }), 'Missing EmailAccount status index');
  assert(hasIndex(models.EmailWorkflow.schema, { isActive: 1 }), 'Missing EmailWorkflow isActive index');

  assert.strictEqual(MONGO_CONNECT_OPTIONS.monitorCommands, true);
  assert(MONGO_CONNECT_OPTIONS.maxPoolSize >= 10);
  assert(MONGO_CONNECT_OPTIONS.socketTimeoutMS >= 10000);
  assert(MONGO_CONNECT_OPTIONS.waitQueueTimeoutMS >= 5000);

  console.log('✅ All 22+ schema index definitions and connection pool/timeout configs verified!');
}

runTests();
