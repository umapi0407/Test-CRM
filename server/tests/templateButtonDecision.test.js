const assert = require('assert');
const templateValidator = require('../utils/templateValidator');
const templateController = require('../controllers/template.controller');

const {
  buildAuthenticationTemplateConfig,
  parseMetaTemplateButtons,
  processAndFormatTemplateButtons
} = templateController._helpers;

console.log('--- Running Template Button Decision Tests ---');

// 1. Existing DB AUTHENTICATION template stored with legacy COPY_CODE button (e.g. triveni_otp)
{
  const authLegacyTpl = {
    name: 'triveni_otp',
    category: 'AUTHENTICATION',
    parameterFormat: 'positional',
    body: '{{1}} is your verification code. For your security, do not share this code.',
    buttons: [{ type: 'COPY_CODE', text: 'Copy code' }]
  };

  const components = templateValidator.buildMetaComponents({
    template: authLegacyTpl,
    bodyParams: ['1227']
  });

  assert.strictEqual(components.length, 2);
  assert.deepStrictEqual(components[0], {
    type: 'body',
    parameters: [{ type: 'text', text: '1227' }]
  });
  assert.deepStrictEqual(components[1], {
    type: 'button',
    sub_type: 'url',
    index: '0',
    parameters: [{ type: 'text', text: '1227' }]
  });
  console.log('✅ Test 1 Passed: Legacy AUTHENTICATION template with COPY_CODE button sends sub_type=url + text parameter');
}

// 2. Synced / newly created AUTHENTICATION template stored with URL button
{
  const authUrlTpl = {
    name: 'auth_otp_synced',
    category: 'AUTHENTICATION',
    parameterFormat: 'positional',
    body: '{{1}} is your verification code.',
    buttons: [{ type: 'URL', text: 'Copy code', url: 'https://www.whatsapp.com/otp/copy/{{1}}' }]
  };

  const components = templateValidator.buildMetaComponents({
    template: authUrlTpl,
    bodyParams: ['998877']
  });

  assert.deepStrictEqual(components[1], {
    type: 'button',
    sub_type: 'url',
    index: '0',
    parameters: [{ type: 'text', text: '998877' }]
  });
  console.log('✅ Test 2 Passed: Synced/new AUTHENTICATION template with URL button sends sub_type=url + text parameter');
}

// 3. Normal MARKETING template with COPY_CODE coupon button
{
  const marketingCouponTpl = {
    name: 'diwali_offer',
    category: 'MARKETING',
    parameterFormat: 'positional',
    body: 'Hi {{1}}, enjoy festive savings!',
    buttons: [
      { type: 'URL', text: 'Shop Now', url: 'https://example.com/sale' },
      { type: 'COPY_CODE', text: 'Copy Offer', couponCode: 'SAVE50' }
    ]
  };

  const components = templateValidator.buildMetaComponents({
    template: marketingCouponTpl,
    bodyParams: ['Umang', 'SAVE50']
  });

  assert.strictEqual(components.length, 2);
  assert.deepStrictEqual(components[1], {
    type: 'button',
    sub_type: 'copy_code',
    index: '1',
    parameters: [{ type: 'coupon_code', coupon_code: 'SAVE50' }]
  });
  console.log('✅ Test 3 Passed: Normal MARKETING template with COPY_CODE keeps sub_type=copy_code + coupon_code at correct button index');
}

// 4. Normal UTILITY template with dynamic URL and static Quick Reply
{
  const utilityTpl = {
    name: 'order_update',
    category: 'UTILITY',
    parameterFormat: 'positional',
    body: 'Order {{1}} has shipped.',
    buttons: [
      { type: 'QUICK_REPLY', text: 'Support' },
      { type: 'URL', text: 'Track Order', url: 'https://example.com/track/{{1}}' }
    ]
  };

  const components = templateValidator.buildMetaComponents({
    template: utilityTpl,
    bodyParams: ['ORD-42', 'ORD-42']
  });

  assert.strictEqual(components.length, 2);
  assert.deepStrictEqual(components[1], {
    type: 'button',
    sub_type: 'url',
    index: '1',
    parameters: [{ type: 'text', text: 'ORD-42' }]
  });
  console.log('✅ Test 4 Passed: Normal UTILITY template dynamic URL sends sub_type=url + text parameter');
}

// 5. Controller helpers: AUTHENTICATION vs Normal creation & Meta component parsing
{
  const authConfig = buildAuthenticationTemplateConfig({
    language: 'en_US',
    addSecurityRecommendation: true,
    codeExpirationMinutes: 10
  });
  assert.strictEqual(authConfig.defaultButtons[0].type, 'URL');
  assert.strictEqual(authConfig.defaultButtons[0].url, 'https://www.whatsapp.com/otp/copy/{{1}}');
  assert.strictEqual(authConfig.metaComponents[2].buttons[0].type, 'OTP');
  assert.strictEqual(authConfig.metaComponents[2].buttons[0].otp_type, 'COPY_CODE');

  const parsedFromMeta = parseMetaTemplateButtons([
    {
      type: 'BUTTONS',
      buttons: [{ type: 'URL', text: 'Copy code', url: 'https://www.whatsapp.com/otp/code/?otp_type=COPY_CODE' }]
    }
  ], 'AUTHENTICATION');
  assert.deepStrictEqual(parsedFromMeta, [
    { type: 'URL', text: 'Copy code', url: 'https://www.whatsapp.com/otp/code/?otp_type=COPY_CODE' }
  ]);

  const normalFormatted = processAndFormatTemplateButtons([
    { type: 'COPY_CODE', text: 'Copy Coupon', couponCode: 'FESTIVE25' },
    { type: 'QUICK_REPLY', text: 'Help' }
  ]);
  assert.strictEqual(normalFormatted.error, null);
  assert.strictEqual(normalFormatted.sortedButtons[0].type, 'COPY_CODE');
  assert.strictEqual(normalFormatted.metaButtons[0].type, 'COPY_CODE');
  assert.deepStrictEqual(normalFormatted.metaButtons[0].example, ['FESTIVE25']);

  console.log('✅ Test 5 Passed: Controller helpers configure AUTHENTICATION and normal templates independently');
}

console.log('--- All Template Button Decision Tests Passed! ---');
