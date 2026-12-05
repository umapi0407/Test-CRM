const assert = require('assert');

// Test the button processing and sorting logic directly
// Replicate logic from template.controller.js to test thoroughly

function processAndFormatTemplateButtons(buttons) {
  if (!buttons || !Array.isArray(buttons) || buttons.length === 0) {
    return { error: null, sortedButtons: [], metaButtons: [] };
  }

  const ctaTypes = ['URL', 'PHONE_NUMBER', 'COPY_CODE'];
  const ctaButtons = [];
  const quickReplyButtons = [];
  const otherButtons = [];

  for (let i = 0; i < buttons.length; i++) {
    const btn = buttons[i];
    if (!btn || !btn.type) continue;

    const rawText = (btn.text || '').trim();
    if (!rawText && btn.type !== 'COPY_CODE') {
      return { error: `Button #${i + 1} requires label text (max 25 characters).` };
    }
    const truncatedText = rawText.substring(0, 25);

    if (ctaTypes.includes(btn.type)) {
      ctaButtons.push({ ...btn, text: truncatedText });
    } else if (btn.type === 'QUICK_REPLY') {
      quickReplyButtons.push({ ...btn, text: truncatedText });
    } else {
      otherButtons.push({ ...btn, text: truncatedText });
    }
  }

  const urlCount = ctaButtons.filter(b => b.type === 'URL').length;
  const phoneCount = ctaButtons.filter(b => b.type === 'PHONE_NUMBER').length;
  const copyCodeCount = ctaButtons.filter(b => b.type === 'COPY_CODE').length;
  const qrCount = quickReplyButtons.length;
  const isMixed = (ctaButtons.length > 0) && (quickReplyButtons.length > 0);

  if (urlCount > 2) {
    return { error: `Meta Cloud API allows a maximum of 2 URL buttons. Found ${urlCount}.` };
  }
  if (phoneCount > 1) {
    return { error: `Meta Cloud API allows a maximum of 1 Call Phone button. Found ${phoneCount}.` };
  }
  if (copyCodeCount > 1) {
    return { error: `Meta Cloud API allows a maximum of 1 Copy Offer Code button. Found ${copyCodeCount}.` };
  }

  const totalButtons = ctaButtons.length + quickReplyButtons.length + otherButtons.length;
  if (isMixed && totalButtons > 5) {
    return { error: `When combining CTA and Quick Reply buttons, Meta limits total buttons to 5. Found ${totalButtons}.` };
  }
  if (!isMixed && quickReplyButtons.length > 10) {
    return { error: `Meta limits Quick Reply buttons to a maximum of 10. Found ${quickReplyButtons.length}.` };
  }
  if (!isMixed && ctaButtons.length > 5) {
    return { error: `Meta limits Call-to-Action buttons to a maximum of 5. Found ${ctaButtons.length}.` };
  }

  // Meta strictly requires CTA buttons FIRST, then Quick Reply buttons
  const sortedButtons = [...ctaButtons, ...quickReplyButtons, ...otherButtons];

  // Build Meta Cloud API payload components
  const metaButtons = sortedButtons.map(btn => {
    const metaBtn = {
      type: btn.type,
      text: btn.text || (btn.type === 'COPY_CODE' ? 'Copy Code' : 'Button')
    };

    if (btn.type === 'PHONE_NUMBER') {
      metaBtn.phone_number = btn.phoneNumber || '';
    } else if (btn.type === 'URL') {
      metaBtn.url = btn.url || '';
      if (btn.url && btn.url.includes('{{')) {
        metaBtn.example = [btn.urlExample || 'https://example.com/sample'];
      }
    } else if (btn.type === 'COPY_CODE') {
      const coupon = (btn.couponCode || btn.text || 'PROMO20').trim();
      metaBtn.example = [coupon];
    }

    return metaBtn;
  });

  return { error: null, sortedButtons, metaButtons };
}

console.log('--- RUNNING MIXED BUTTONS UNIT TESTS ---');

// Test 1: User creates 1 CTA (URL), 1 Quick Reply, 1 Call Button
// Even if passed out-of-order, must sort CTAs first, then Quick Replies
{
  const input = [
    { type: 'URL', text: 'Visit Website', url: 'https://example.com' },
    { type: 'QUICK_REPLY', text: 'Chat with agent' },
    { type: 'PHONE_NUMBER', text: 'Call Support', phoneNumber: '+919876543210' }
  ];

  const result = processAndFormatTemplateButtons(input);
  assert.strictEqual(result.error, null);
  assert.strictEqual(result.metaButtons.length, 3);
  
  // CTAs first: URL and PHONE_NUMBER, then QUICK_REPLY
  assert.strictEqual(result.metaButtons[0].type, 'URL');
  assert.strictEqual(result.metaButtons[0].url, 'https://example.com');
  assert.strictEqual(result.metaButtons[1].type, 'PHONE_NUMBER');
  assert.strictEqual(result.metaButtons[1].phone_number, '+919876543210');
  assert.strictEqual(result.metaButtons[2].type, 'QUICK_REPLY');
  assert.strictEqual(result.metaButtons[2].text, 'Chat with agent');

  console.log('✅ Test 1 Passed: Correctly groups and sorts CTA + Quick Reply buttons');
}

// Test 2: Copy Coupon Code formatting
{
  const input = [
    { type: 'COPY_CODE', text: 'Get Discount', couponCode: 'SAVE50' },
    { type: 'QUICK_REPLY', text: 'Yes, apply' }
  ];

  const result = processAndFormatTemplateButtons(input);
  assert.strictEqual(result.error, null);
  assert.strictEqual(result.metaButtons[0].type, 'COPY_CODE');
  assert.strictEqual(result.metaButtons[0].text, 'Get Discount');
  assert.deepStrictEqual(result.metaButtons[0].example, ['SAVE50']);
  assert.strictEqual(result.metaButtons[1].type, 'QUICK_REPLY');

  console.log('✅ Test 2 Passed: COPY_CODE has proper example array containing couponCode');
}

// Test 3: Dynamic URL with example parameter
{
  const input = [
    { type: 'URL', text: 'Track Order', url: 'https://track.com/{{1}}', urlExample: 'https://track.com/12345' },
    { type: 'QUICK_REPLY', text: 'Help' }
  ];

  const result = processAndFormatTemplateButtons(input);
  assert.strictEqual(result.error, null);
  assert.strictEqual(result.metaButtons[0].type, 'URL');
  assert.deepStrictEqual(result.metaButtons[0].example, ['https://track.com/12345']);

  console.log('✅ Test 3 Passed: Dynamic URL includes urlExample');
}

// Test 4: Enforces Max 2 URLs
{
  const input = [
    { type: 'URL', text: 'Link 1', url: 'https://1.com' },
    { type: 'URL', text: 'Link 2', url: 'https://2.com' },
    { type: 'URL', text: 'Link 3', url: 'https://3.com' }
  ];

  const result = processAndFormatTemplateButtons(input);
  assert(result.error.includes('maximum of 2 URL buttons'));

  console.log('✅ Test 4 Passed: Rejects > 2 URL buttons as per Meta specification');
}

// Test 5: Enforces Max 1 Phone button
{
  const input = [
    { type: 'PHONE_NUMBER', text: 'Call 1', phoneNumber: '+1234' },
    { type: 'PHONE_NUMBER', text: 'Call 2', phoneNumber: '+5678' }
  ];

  const result = processAndFormatTemplateButtons(input);
  assert(result.error.includes('maximum of 1 Call Phone button'));

  console.log('✅ Test 5 Passed: Rejects > 1 Phone button');
}

// Test 6: Enforces Max 1 Copy Code button
{
  const input = [
    { type: 'COPY_CODE', text: 'Code 1', couponCode: 'C1' },
    { type: 'COPY_CODE', text: 'Code 2', couponCode: 'C2' }
  ];

  const result = processAndFormatTemplateButtons(input);
  assert(result.error.includes('maximum of 1 Copy Offer Code button'));

  console.log('✅ Test 6 Passed: Rejects > 1 Copy Code button');
}

// Test 7: Enforces Max 5 buttons in mixed mode
{
  const input = [
    { type: 'URL', text: 'Link 1', url: 'https://1.com' },
    { type: 'URL', text: 'Link 2', url: 'https://2.com' },
    { type: 'PHONE_NUMBER', text: 'Call 1', phoneNumber: '+1234' },
    { type: 'QUICK_REPLY', text: 'QR 1' },
    { type: 'QUICK_REPLY', text: 'QR 2' },
    { type: 'QUICK_REPLY', text: 'QR 3' }
  ]; // Total 6 buttons

  const result = processAndFormatTemplateButtons(input);
  assert(result.error.includes('limits total buttons to 5'));

  console.log('✅ Test 7 Passed: Enforces max 5 buttons in mixed CTA + Quick Reply mode');
}

// Test 8: Allows up to 10 buttons if purely Quick Reply
{
  const input = Array.from({ length: 10 }, (_, i) => ({
    type: 'QUICK_REPLY',
    text: `Option ${i + 1}`
  }));

  const result = processAndFormatTemplateButtons(input);
  assert.strictEqual(result.error, null);
  assert.strictEqual(result.metaButtons.length, 10);

  console.log('✅ Test 8 Passed: Pure Quick Reply allows up to 10 buttons');
}

// Test 9: Truncates button text to 25 chars
{
  const input = [
    { type: 'URL', text: 'This text is way longer than 25 characters!', url: 'https://test.com' }
  ];

  const result = processAndFormatTemplateButtons(input);
  assert.strictEqual(result.error, null);
  assert.strictEqual(result.metaButtons[0].text.length, 25);
  assert.strictEqual(result.sortedButtons[0].text.length, 25);

  console.log('✅ Test 9 Passed: Button text truncated to 25 chars max');
}

console.log('\n🎉 ALL 9 TEST CASES PASSED SUCCESSFULLY!');
