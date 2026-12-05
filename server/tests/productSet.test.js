require('dotenv').config();
const assert = require('assert');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const { ProductSet, Product } = require('../models');
const productSetResolver = require('../services/productSetResolver.service');

async function runProductSetTests() {
  console.log('--- Starting Product Set Integration Unit Tests ---');
  await connectDB();

  const mockUserId = new mongoose.Types.ObjectId();
  const mockTenant2Id = new mongoose.Types.ObjectId();
  const mockCatalogId = 'cat_12345';

  // Test 1: Product Set Resolver with missing set
  try {
    await productSetResolver.resolveProducts(mockUserId, mockCatalogId, 'non_existent_set_id');
    assert.fail('Should have failed when resolving non-existent product set');
  } catch (err) {
    assert.strictEqual(err.code === 'VALIDATION_ERROR' || err.name === 'ValidationError', true);
    console.log('✅ Test 1 Passed: Resolving non-existent Product Set throws ValidationError.');
  }

  // Test 2: Product Set DB Creation & Resolution
  try {
    const mockSet = new ProductSet({
      userId: mockUserId,
      catalogId: mockCatalogId,
      metaProductSetId: 'meta_set_1001',
      name: 'Summer Sale',
      status: 'active',
      productCount: 3,
      productRetailerIds: ['SKU_SUMMER_1', 'SKU_SUMMER_2', 'SKU_DELETED']
    });
    await mockSet.save();

    // Create mock active products in DB
    await Product.create([
      { userId: mockUserId, catalogId: mockCatalogId, metaProductId: 'mp_1', retailerId: 'SKU_SUMMER_1', name: 'Summer Shirt', price: 29.99, status: 'active' },
      { userId: mockUserId, catalogId: mockCatalogId, metaProductId: 'mp_2', retailerId: 'SKU_SUMMER_2', name: 'Summer Shorts', price: 19.99, status: 'active' }
      // SKU_DELETED is omitted to test missing/deleted product handling
    ]);

    const resolved = await productSetResolver.resolveProducts(mockUserId, mockCatalogId, 'meta_set_1001');
    assert.strictEqual(resolved.productSet.name, 'Summer Sale');
    assert.strictEqual(resolved.products.length, 2);
    assert.deepStrictEqual(resolved.productRetailerIds, ['SKU_SUMMER_1', 'SKU_SUMMER_2']);
    console.log('✅ Test 2 Passed: Product Set resolved and filtered out deleted/missing products correctly.');

    // Test 3: Multi-tenant Scoping Safety (Tenant 2 cannot access Tenant 1 Product Set)
    try {
      await productSetResolver.resolveProducts(mockTenant2Id, mockCatalogId, 'meta_set_1001');
      assert.fail('Tenant 2 should not be able to resolve Tenant 1 product set');
    } catch (err) {
      assert.strictEqual(err.code === 'VALIDATION_ERROR' || err.name === 'ValidationError', true);
      console.log('✅ Test 3 Passed: Multi-tenant scoping isolates Product Sets correctly.');
    }

    // Cleanup mock data
    await ProductSet.deleteMany({ userId: mockUserId });
    await Product.deleteMany({ userId: mockUserId });

  } catch (err) {
    console.error('Test 2/3 failed:', err);
    throw err;
  } finally {
    await mongoose.connection.close();
  }

  console.log('🎉 All Product Set tests completed successfully!');
}

if (require.main === module) {
  runProductSetTests().catch(console.error);
}

module.exports = { runProductSetTests };
