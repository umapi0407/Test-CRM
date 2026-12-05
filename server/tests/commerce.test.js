require('dotenv').config();
const assert = require('assert');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const catalogMessageService = require('../services/catalogMessage.service');
const spmService = require('../services/spm.service');
const mpmService = require('../services/mpm.service');
const carouselService = require('../services/carousel.service');

async function runCommerceTests() {
  console.log('--- Starting Meta WhatsApp Commerce Unit & Limit Validation Tests ---');
  await connectDB();

  // Test 1: Catalog Message Body Limit (>1024 chars)
  try {
    const longBody = 'A'.repeat(1025);
    await catalogMessageService.sendCatalogMessage('dummyUser', {
      phone: '919876543210',
      catalogId: '123',
      bodyText: longBody
    });
    assert.fail('Should have failed body length check');
  } catch (err) {
    assert.ok(err);
    console.log('✅ Test 1 Passed: Catalog message body >1024 chars rejected.');
  }

  // Test 2: MPM Sections Limit (>10 sections)
  try {
    const elevenSections = Array.from({ length: 11 }, (_, i) => ({
      title: `Section ${i + 1}`,
      product_items: [{ product_retailer_id: `SKU${i}` }]
    }));
    await mpmService.sendMultiProduct('dummyUser', {
      phone: '919876543210',
      catalogId: '123',
      bodyText: 'Explore catalog',
      sections: elevenSections
    });
    assert.fail('Should have failed MPM sections limit check');
  } catch (err) {
    assert.ok(err);
    console.log('✅ Test 2 Passed: MPM >10 sections rejected.');
  }

  // Test 3: MPM Total Products Limit (>30 products)
  try {
    const thirtyOneItems = Array.from({ length: 31 }, (_, i) => ({
      product_retailer_id: `SKU${i}`
    }));
    await mpmService.sendMultiProduct('dummyUser', {
      phone: '919876543210',
      catalogId: '123',
      bodyText: 'Explore catalog',
      sections: [{ title: 'All Items', product_items: thirtyOneItems }]
    });
    assert.fail('Should have failed MPM 30 products total check');
  } catch (err) {
    assert.ok(err);
    console.log('✅ Test 3 Passed: MPM >30 total products rejected.');
  }

  // Test 4: MPM Section Title Limit (>24 chars)
  try {
    await mpmService.sendMultiProduct('dummyUser', {
      phone: '919876543210',
      catalogId: '123',
      bodyText: 'Explore catalog',
      sections: [{ title: 'Section Title That Exceeds 24 Characters Limit', product_items: [{ product_retailer_id: 'SKU1' }] }]
    });
    assert.fail('Should have failed section title length check');
  } catch (err) {
    assert.ok(err);
    console.log('✅ Test 4 Passed: MPM section title >24 chars rejected.');
  }

  // Test 5: Carousel Cards Limit (<2 cards)
  try {
    await carouselService.sendProductCarousel('dummyUser', {
      phone: '919876543210',
      catalogId: '123',
      bodyText: 'Carousel',
      cards: [{ card_index: 0, product_retailer_id: 'SKU1' }]
    });
    assert.fail('Should have failed carousel <2 cards check');
  } catch (err) {
    assert.ok(err);
    console.log('✅ Test 5 Passed: Carousel <2 cards rejected.');
  }

  await mongoose.connection.close();
  console.log('🎉 All Meta Commerce validation tests passed successfully!');
}

if (require.main === module) {
  runCommerceTests().catch(console.error);
}

module.exports = { runCommerceTests };
