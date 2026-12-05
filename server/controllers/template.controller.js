const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { Template, Setting, User, Admin } = require('../models');
const { ensureH264Video } = require('../utils/videoTranscoder');
const { logActivity } = require('../utils/activityLogger');

// Resolve local uploads folder
const uploadsDir = path.join(__dirname, '..', 'uploads');

const AUTH_TRANSLATIONS = {
  en_US: {
    body_base: '{{1}} is your verification code.',
    body_sec: '{{1}} is your verification code. For your security, do not share this code.',
    footer: (mins) => `Expires in ${mins} minutes.`,
    button: 'Copy code'
  },
  en_IN: {
    body_base: '{{1}} is your verification code.',
    body_sec: '{{1}} is your verification code. For your security, do not share this code.',
    footer: (mins) => `Expires in ${mins} minutes.`,
    button: 'Copy code'
  },
  gu: {
    body_base: '{{1}} એ તમારો ખાતરીનો કોડ છે.',
    body_sec: '{{1}} એ તમારો ખાતરીનો કોડ છે. તમારી સુરક્ષા માટે, આ કોડ કોઈની સાથે શેર કરશો નહિ.',
    footer: (mins) => `${mins} મિનિટમાં સમય પૂરો થશે.`,
    button: 'કોડ કોપી કરો'
  },
  hi: {
    body_base: '{{1}} आपका वेरिफ़िकेशन कोड है.',
    body_sec: '{{1}} आपका वेरिफ़िकेशन कोड है. अपनी सुरक्षा के लिए, इस कोड को किसी के साथ शेयर न करें.',
    footer: (mins) => `${mins} मिनट में समय-सीमा समाप्त हो जाएगी.`,
    button: 'कोड कॉपी करें'
  },
  pa: {
    body_base: '{{1}} ਤੁਹਾਡਾ ਵੈਰੀਫਿਕੇਸ਼ਨ ਕੋਡ ਹੈ।',
    body_sec: '{{1}} ਤੁਹਾਡਾ ਵੈਰੀਫਿਕੇਸ਼ਨ ਕੋਡ ਹੈ। ਆਪਣੀ ਸੁਰੱਖਿਆ ਲਈ, ਇਹ ਕੋਡ ਕਿਸੇ ਨਾਲ ਸਾਂਝਾ ਨਾ ਕਰੋ।',
    footer: (mins) => `${mins} ਮਿੰਟਾਂ ਵਿੱਚ ਮਿਆਦ ਖਤਮ ਹੋ ਜਾਵੇਗੀ।`,
    button: 'ਕੋਡ ਕਾਪੀ ਕਰੋ'
  },
  ta: {
    body_base: '{{1}} என்பது உங்களது சரிபார்ப்புக் குறியீடு ஆகும்.',
    body_sec: '{{1}} என்பது உங்களது சரிபார்ப்புக் குறியீடு ஆகும். உங்கள் பாதுகாப்புக்காக, இந்தக் குறியீட்டை யாருடனும் பகிர வேண்டாம்.',
    footer: (mins) => `${mins} நிமிடங்களில் காலாவதியாகிவிடும்.`,
    button: 'குறியீட்டை நகலெடு'
  },
  te: {
    body_base: '{{1}} అనేది మీ ధృవీకరణ కోడ్.',
    body_sec: '{{1}} అనేది మీ ధృవీకరణ కోడ్. మీ భద్రత కోసం, ఈ కోడ్‌ను ఎవరితోనూ భాగస్వామ్యం చేయవద్దు.',
    footer: (mins) => `${mins} నిమిషాల్లో గడువు ముగుస్తుంది.`,
    button: 'కోడ్‌ను కాపీ చేయండి'
  },
  mr: {
    body_base: '{{1}} हा तुमचा पडताळणी कोड आहे.',
    body_sec: '{{1}} हा तुमचा पडताळणी कोड आहे. तुमच्या सुरक्षिततेसाठी, हा कोड कोणासोबतही शेअर करू नका.',
    footer: (mins) => `${mins} मिनिटांत मुदत संपेल.`,
    button: 'कोड कॉपी करा'
  },
  ml: {
    body_base: '{{1}} എന്നത് നിങ്ങളുടെ സ്ഥിരീകരണ കോഡ് ആണ്.',
    body_sec: '{{1}} എന്നത് നിങ്ങളുടെ സ്ഥിരീകരണ കോഡ് ആണ്. നിങ്ങളുടെ സുരക്ഷയ്ക്കായി, ഈ കോഡ് ആരുമായും പങ്കിടരുത്.',
    footer: (mins) => `${mins} മിനിറ്റുകൾക്കുള്ളിൽ കാലഹരണപ്പെടും.`,
    button: 'കോഡ് പകർപ്പ് ചെയ്യുക'
  },
  kn: {
    body_base: '{{1}} ನಿಮ್ಮ ಪರಿಶೀಲನಾ ಕೋಡ್ ಆಗಿದೆ.',
    body_sec: '{{1}} ನಿಮ್ಮ ಪರಿಶೀಲನಾ ಕೋಡ್ ಆಗಿದೆ. ನಿಮ್ಮ ಸುರಕ್ಷತೆಗಾಗಿ, ಈ ಕೋಡ್ ಅನ್ನು ಯಾರೊಂದಿಗೂ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ.',
    footer: (mins) => `${mins} ನಿಮಿಷಗಳಲ್ಲಿ ಅವಧಿ ಮುಗಿಯುತ್ತದೆ.`,
    button: 'ಕೋಡ್ ಕಾಪಿ ಮಾಡಿ'
  },
  bn: {
    body_base: '{{1}} হল আপনার ভেরিফিকেশন কোড।',
    body_sec: '{{1}} হল আপনার ভেরিফিকেশন কোড। আপনার সুরক্ষার জন্য, এই কোডটি কারো সাথে শেয়ার করবেন না।',
    footer: (mins) => `${mins} মিনিটের মধ্যে মেয়াদ শেষ হয়ে যাবে।`,
    button: 'কোড কপি করুন'
  },
  bn_IN: {
    body_base: '{{1}} হল আপনার ভেরিফিকেশন কোড।',
    body_sec: '{{1}} হল আপনার ভেরিফিকেশন কোড। আপনার সুরক্ষার জন্য, এই কোডটি কারো সাথে শেয়ার করবেন না।',
    footer: (mins) => `${mins} মিনিটের মধ্যে মেয়াদ শেষ হয়ে যাবে।`,
    button: 'কোড কপি করুন'
  }
};

/**
 * Validates, normalizes, and groups template buttons per Meta WhatsApp Cloud API specifications.
 * Meta Rules:
 * 1. Buttons must be grouped contiguously: CTAs (URL, PHONE_NUMBER, COPY_CODE) first, followed by QUICK_REPLY.
 * 2. Mixed buttons total max: 5.
 * 3. Individual limits: URL max 2, PHONE_NUMBER max 1, COPY_CODE max 1. QUICK_REPLY max 5 in mixed mode (or up to 10 if pure quick reply).
 * 4. Button label text length: max 25 characters.
 * 5. COPY_CODE requires coupon code in example array: example: [couponCode || text].
 * 6. Dynamic URLs with variables {{1}} require urlExample.
 */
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

/**
 * Builds local fields and Meta Graph API components for AUTHENTICATION templates.
 * Meta represents OTP copy-code buttons as URL buttons on its backend, so the local fallback
 * uses type 'URL' with the OTP copy URL template while submitting OTP/COPY_CODE to Meta.
 */
function buildAuthenticationTemplateConfig({ language, addSecurityRecommendation, codeExpirationMinutes }) {
  const langObj = AUTH_TRANSLATIONS[language] || AUTH_TRANSLATIONS.en_US;
  const body = addSecurityRecommendation ? langObj.body_sec : langObj.body_base;
  const footer = codeExpirationMinutes ? langObj.footer(codeExpirationMinutes) : '';
  const defaultButtons = [
    {
      type: 'URL',
      text: langObj.button,
      url: 'https://www.whatsapp.com/otp/copy/{{1}}'
    }
  ];

  const metaComponents = [
    {
      type: 'BODY',
      add_security_recommendation: !!addSecurityRecommendation
    }
  ];

  if (codeExpirationMinutes) {
    metaComponents.push({
      type: 'FOOTER',
      code_expiration_minutes: Number(codeExpirationMinutes)
    });
  }

  metaComponents.push({
    type: 'BUTTONS',
    buttons: [
      {
        type: 'OTP',
        otp_type: 'COPY_CODE',
        text: 'Copy code'
      }
    ]
  });

  return { body, footer, defaultButtons, metaComponents };
}

/**
 * Parses Meta Graph API template BUTTONS component into local Template.buttons format.
 */
function parseMetaTemplateButtons(metaComponents = [], templateCategory = 'MARKETING') {
  if (!Array.isArray(metaComponents)) return [];
  const isAuth = (templateCategory || '').toUpperCase() === 'AUTHENTICATION';
  const buttons = [];

  for (const comp of metaComponents) {
    if (comp.type === 'BUTTONS' && Array.isArray(comp.buttons)) {
      for (const btn of comp.buttons) {
        const rawType = (btn.type || '').toUpperCase();
        const localBtn = {
          type: isAuth && (rawType === 'OTP' || rawType === 'COPY_CODE') ? 'URL' : rawType,
          text: btn.text || ''
        };
        if (localBtn.type === 'PHONE_NUMBER') {
          localBtn.phoneNumber = btn.phone_number || '';
        } else if (localBtn.type === 'URL') {
          localBtn.url = btn.url || (isAuth ? 'https://www.whatsapp.com/otp/copy/{{1}}' : '');
        } else if (localBtn.type === 'COPY_CODE') {
          localBtn.couponCode = Array.isArray(btn.example) ? (btn.example[0] || '') : (btn.coupon_code || '');
        }
        buttons.push(localBtn);
      }
    }
  }

  return buttons;
}

class TemplateController {
  /**
   * List all templates for the logged-in user
   * GET /api/templates
   */
  async getTemplates(req, res) {
    try {
      const templates = await Template.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
      res.json(templates);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Add new template and submit to Meta
   * POST /api/templates
   */
  async createTemplate(req, res) {
    const { name, category, language, type, header, body, footer, buttons, bodySamples, headerSamples } = req.body;

    let finalBody = body;
    let finalFooter = footer;
    let finalButtons = buttons;

    const isAuthCategory = category?.toUpperCase() === 'AUTHENTICATION';
    const authConfig = isAuthCategory
      ? buildAuthenticationTemplateConfig({
          language,
          addSecurityRecommendation: req.body.addSecurityRecommendation,
          codeExpirationMinutes: req.body.codeExpirationMinutes
        })
      : null;

    if (isAuthCategory) {
      finalBody = authConfig.body;
      finalFooter = authConfig.footer;
      finalButtons = authConfig.defaultButtons;
    }

    if (!name || !finalBody) {
      return res.status(400).json({ error: 'Template name and body content are required.' });
    }

    const nameRegex = /^[a-z0-9_]+$/;
    if (!nameRegex.test(name)) {
      return res.status(400).json({ error: 'Template name can only contain lowercase alphanumeric characters and underscores.' });
    }

    // Validation for Marketing and Utility templates starting or ending with a variable
    if (category?.toUpperCase() !== 'AUTHENTICATION') {
      if (/^\s*\{\{[a-zA-Z0-9_]+\}\}/.test(finalBody)) {
        return res.status(400).json({ error: 'Template body cannot start with a variable placeholder (e.g., {{1}}). Please add some introductory text first.' });
      }
      if (/\{\{[a-zA-Z0-9_]+\}\}\s*$/.test(finalBody)) {
        return res.status(400).json({ error: 'Template body cannot end with a variable placeholder (e.g., {{1}}). Please add some closing text after it.' });
      }
    }

    try {
      const setting = await Setting.findOne({ userId: req.user._id });
      if (!setting) {
        return res.status(400).json({ error: 'Meta WhatsApp credentials are not configured. Go to Settings tab first.' });
      }

      const isMock = setting.accessToken.startsWith('test_') || setting.accessToken.startsWith('mock_');
      let headerHandle = null;
      let headerType = header?.type || 'NONE';

      if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType) && header?.file) {
        console.log(`[TEMPLATE CREATION] Processing sample media upload for header type: ${headerType}`);
        const fileData = header.file;
        const fileName = header.fileName || 'sample_file';

        let buffer;
        let mimeType = 'image/png';
        if (headerType === 'IMAGE') mimeType = 'image/png';
        else if (headerType === 'VIDEO') mimeType = 'video/mp4';
        else if (headerType === 'DOCUMENT') mimeType = 'application/pdf';

        let base64Content = fileData;
        if (fileData.startsWith('data:')) {
          const commaIdx = fileData.indexOf(',');
          if (commaIdx !== -1) {
            base64Content = fileData.substring(commaIdx + 1);
            const prefix = fileData.substring(0, commaIdx);
            const parts = prefix.split(';');
            if (parts.length > 0) {
              mimeType = parts[0].replace('data:', '') || mimeType;
            }
          }
        }
        buffer = Buffer.from(base64Content, 'base64');

        if (headerType === 'VIDEO') {
          try {
            const tempInputPath = path.join(uploadsDir, `temp_template_input_${Date.now()}.mp4`);
            fs.writeFileSync(tempInputPath, buffer);
            const transcodeResult = await ensureH264Video(tempInputPath);
            if (transcodeResult) {
              buffer = fs.readFileSync(tempInputPath);
            }
            if (fs.existsSync(tempInputPath)) {
              fs.unlinkSync(tempInputPath);
            }
          } catch (transcodeErr) {
            console.error('[TEMPLATE CREATION] Failed to transcode video sample:', transcodeErr.message);
          }
        }

        if (isMock) {
          headerHandle = 'mock_file_handle_123456';
          console.log(`[TEMPLATE CREATION] Mock token detected. Skipping Meta upload, assigned mock handle: ${headerHandle}`);
        } else {
          console.log(`[TEMPLATE CREATION] Initializing resumable upload session with Meta...`);
          const initUrl = `https://graph.facebook.com/v25.0/${setting.appId}/uploads?file_name=${encodeURIComponent(fileName)}&file_length=${buffer.length}&file_type=${encodeURIComponent(mimeType)}`;
          const initRes = await axios.post(initUrl, {}, {
            headers: { Authorization: `Bearer ${setting.accessToken}` }
          });
          const uploadSessionId = initRes.data?.id;

          if (!uploadSessionId) {
            throw new Error('Failed to retrieve upload session ID from Meta');
          }

          console.log(`[TEMPLATE CREATION] Uploading sample media bytes to session ID: ${uploadSessionId}...`);
          const uploadUrl = `https://graph.facebook.com/v25.0/${uploadSessionId}`;
          const uploadRes = await axios.post(uploadUrl, buffer, {
            headers: {
              Authorization: `OAuth ${setting.accessToken}`,
              'Content-Type': mimeType
            }
          });
          headerHandle = uploadRes.data?.h;
          console.log(`[TEMPLATE CREATION] Resumable upload complete. Handle: ${headerHandle}`);
        }
      }

      const parameterFormat = req.body.parameterFormat || 'positional';
      const isNamed = parameterFormat === 'named';

      let components = [];

      if (isAuthCategory) {
        components = authConfig.metaComponents;
      } else {
        const uniqueBodyVars = Array.from(new Set(finalBody.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [])).map(v => v.replace(/[\{\}]/g, '').trim());
        const bodyVarsCount = uniqueBodyVars.length;
        let bodyTextSamples = [];
        let bodyTextNamedParams = [];

        if (bodyVarsCount > 0) {
          const frontendSamples = bodySamples || [];
          for (let i = 0; i < bodyVarsCount; i++) {
            const sampleVal = frontendSamples[i] || `SampleVal${i + 1}`;
            bodyTextSamples.push(sampleVal);
            bodyTextNamedParams.push({
              param_name: uniqueBodyVars[i],
              example: sampleVal
            });
          }
        }

        let headerTextSamples = [];
        let headerTextNamedParams = [];
        let headerVarsCount = 0;
        if (headerType === 'TEXT' && header?.text) {
          const uniqueHeaderVars = Array.from(new Set(header.text.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [])).map(v => v.replace(/[\{\}]/g, '').trim());
          headerVarsCount = uniqueHeaderVars.length;
          if (headerVarsCount > 0) {
            const frontendHeaderSamples = headerSamples || [];
            for (let i = 0; i < headerVarsCount; i++) {
              const sampleVal = frontendHeaderSamples[i] || `HeaderSampleVal${i + 1}`;
              headerTextSamples.push(sampleVal);
              headerTextNamedParams.push({
                param_name: uniqueHeaderVars[i],
                example: sampleVal
              });
            }
          }
        }

        if (headerType !== 'NONE') {
          let headerComponent = {
            type: 'HEADER',
            format: headerType === 'TEXT' ? 'TEXT' : headerType
          };
          if (headerType === 'TEXT') {
            headerComponent.text = header.text;
            if (headerVarsCount > 0) {
              if (isNamed) {
                headerComponent.example = {
                  header_text_named_params: headerTextNamedParams
                };
              } else {
                headerComponent.example = {
                  header_text: headerTextSamples
                };
              }
            }
          } else if (headerHandle) {
            headerComponent.example = {
              header_handle: headerHandle
            };
          }
          components.push(headerComponent);
        }

        let bodyComponent = {
          type: 'BODY',
          text: finalBody
        };
        if (bodyVarsCount > 0) {
          if (isNamed) {
            bodyComponent.example = {
              body_text_named_params: bodyTextNamedParams
            };
          } else {
            bodyComponent.example = {
              body_text: [bodyTextSamples]
            };
          }
        }
        components.push(bodyComponent);

        if (finalFooter) {
          components.push({
            type: 'FOOTER',
            text: finalFooter
          });
        }

        const isCallPerm = req.body.subCategory === 'CALLING_PERMISSION_REQUEST';

        if (isCallPerm) {
          components.push({
            type: 'CALL_PERMISSION_REQUEST'
          });
        } else if (finalButtons && Array.isArray(finalButtons) && finalButtons.length > 0) {
          const buttonResult = processAndFormatTemplateButtons(finalButtons);
          if (buttonResult.error) {
            return res.status(400).json({ error: buttonResult.error });
          }
          finalButtons = buttonResult.sortedButtons;
          components.push({
            type: 'BUTTONS',
            buttons: buttonResult.metaButtons
          });
        }
      }

      const metaPayload = {
        name,
        category: (category || 'MARKETING').toUpperCase(),
        language: 'en_US',
        components
      };
      if (category?.toUpperCase() === 'AUTHENTICATION') {
        if (req.body.messageSendTtlSeconds) {
          metaPayload.message_send_ttl_seconds = Number(req.body.messageSendTtlSeconds);
        }
      } else if (isNamed) {
        metaPayload.parameter_format = 'named';
      }

      console.log(`[TEMPLATE CREATION] Meta Payload:`, JSON.stringify(metaPayload, null, 2));

      let metaTemplateId = `mock_meta_tpl_${Date.now()}`;
      let metaStatus = 'APPROVED';
      let metaCategory = category;

      let storedComponents = components;

      if (isMock) {
        console.log(`[TEMPLATE CREATION] Mock token detected. Skipping Facebook API create template request.`);
      } else {
        const metaCreateUrl = `https://graph.facebook.com/v25.0/${setting.businessAccountId}/message_templates`;
        const metaRes = await axios.post(metaCreateUrl, metaPayload, {
          headers: {
            Authorization: `Bearer ${setting.accessToken}`,
            'Content-Type': 'application/json'
          }
        });
        metaTemplateId = metaRes.data?.id || metaTemplateId;
        metaStatus = metaRes.data?.status || 'PENDING';
        metaCategory = metaRes.data?.category || category;
        console.log(`[TEMPLATE CREATION] Meta Response:`, JSON.stringify(metaRes.data, null, 2));

        // Fetch normalized components from Meta (especially important for AUTHENTICATION URL buttons)
        if (metaRes.data?.id) {
          try {
            const metaGetUrl = `https://graph.facebook.com/v25.0/${metaRes.data.id}?fields=id,status,category,components`;
            const getRes = await axios.get(metaGetUrl, {
              headers: { Authorization: `Bearer ${setting.accessToken}` }
            });
            if (Array.isArray(getRes.data?.components) && getRes.data.components.length > 0) {
              storedComponents = getRes.data.components;
              const parsedMetaButtons = parseMetaTemplateButtons(getRes.data.components, metaCategory);
              if (parsedMetaButtons.length > 0) {
                finalButtons = parsedMetaButtons;
              }
            }
          } catch (fetchErr) {
            console.warn('[TEMPLATE CREATION] Warning: Could not fetch created Meta template components:', fetchErr.message);
          }
        }
      }

      const isCallPerm = req.body.subCategory === 'CALLING_PERMISSION_REQUEST';
      const template = new Template({
        userId: req.user._id,
        name,
        category: metaCategory,
        subCategory: isCallPerm ? 'CALLING_PERMISSION_REQUEST' : 'DEFAULT',
        language,
        type: isCallPerm ? 'CALL_PERMISSION' : (category?.toUpperCase() === 'AUTHENTICATION' ? 'TEXT' : (headerType === 'NONE' ? 'TEXT' : headerType)),
        status: metaStatus.toUpperCase(),
        health: 'UNKNOWN',
        header: isCallPerm || category?.toUpperCase() === 'AUTHENTICATION' ? (headerType === 'TEXT' && header?.text ? { type: 'TEXT', text: header.text } : { type: 'NONE', text: '' }) : {
          type: headerType,
          text: header?.text,
          handle: headerHandle
        },
        body: finalBody,
        footer: finalFooter,
        buttons: isCallPerm ? [] : finalButtons,
        templateId: metaTemplateId,
        wabaId: setting.businessAccountId,
        metaTemplateId: metaTemplateId,
        parameterFormat: category?.toUpperCase() === 'AUTHENTICATION' ? 'positional' : parameterFormat,
        components: storedComponents,
        variables: req.body.variables || {},
        metaStatus: metaStatus.toUpperCase(),
        lastSyncedAt: new Date(),

        // Authentication fields
        addSecurityRecommendation: !!req.body.addSecurityRecommendation,
        codeExpirationMinutes: req.body.codeExpirationMinutes ? Number(req.body.codeExpirationMinutes) : undefined,
        messageSendTtlSeconds: req.body.messageSendTtlSeconds ? Number(req.body.messageSendTtlSeconds) : undefined,
        hasCustomValidityPeriod: !!req.body.hasCustomValidityPeriod
      });

      await template.save();

      await logActivity({
        userId: req.user._id,
        action: 'CREATE_TEMPLATE',
        description: `Created template "${template.name}" (${template.category})`,
        metadata: { templateId: template._id, templateName: template.name, status: template.status },
        type: 'template'
      });

      console.log(`[TEMPLATE CREATION] Saved template. DB ID: ${template._id}`);
      res.status(201).json(template);

    } catch (err) {
      const errorDetails = err.response?.data?.error?.message || err.message;
      console.error(
        '[TEMPLATE CREATION] Full Meta Error:',
        JSON.stringify(err.response?.data, null, 2)
      );
      res.status(500).json({ error: `Meta API Error: ${errorDetails}` });
    }
  }

  /**
   * Sync templates status with Meta
   * POST /api/templates/sync
   */
  async syncTemplates(req, res) {
    try {
      const setting = await Setting.findOne({ userId: req.user._id });
      if (!setting) {
        return res.status(400).json({ error: 'Meta WhatsApp credentials are not configured.' });
      }

      console.log(`[TEMPLATE SYNC] Fetching templates from Meta...`);
      const metaTemplatesUrl = `https://graph.facebook.com/v25.0/${setting.businessAccountId}/message_templates?limit=100`;
      const response = await axios.get(metaTemplatesUrl, {
        headers: { Authorization: `Bearer ${setting.accessToken}` }
      });

      const metaTemplatesList = response.data?.data || [];
      console.log(`[TEMPLATE SYNC] Retrieved ${metaTemplatesList.length} templates from Meta.`);

      // Pre-fetch existing user templates in one query (eliminates 2N findOne + save round trips)
      const metaNames = metaTemplatesList.map((m) => m.name).filter(Boolean);
      const existingTemplates = metaNames.length > 0
        ? await Template.find({ userId: req.user._id, name: { $in: metaNames } }).lean()
        : [];
      const existingByName = new Map();
      for (const tpl of existingTemplates) {
        existingByName.set(tpl.name, tpl);
      }

      const now = new Date();
      const bulkOps = [];
      let updatedCount = 0;
      let createdCount = 0;

      for (const metaTpl of metaTemplatesList) {
        const name = metaTpl.name;
        const status = metaTpl.status ? metaTpl.status.toUpperCase() : 'PENDING';

        let health = 'UNKNOWN';
        if (metaTpl.quality_score) {
          const score = metaTpl.quality_score.score;
          if (score === 'GREEN') health = 'HIGH';
          else if (score === 'YELLOW') health = 'MEDIUM';
          else if (score === 'RED') health = 'LOW';
        }

        // Parse components from Meta template response
        let body = '';
        let footer = '';
        let headerType = 'NONE';
        let headerText = '';
        const buttons = parseMetaTemplateButtons(metaTpl.components, metaTpl.category);

        if (metaTpl.components && Array.isArray(metaTpl.components)) {
          for (const comp of metaTpl.components) {
            if (comp.type === 'BODY') {
              body = comp.text || '';
            } else if (comp.type === 'FOOTER') {
              footer = comp.text || '';
            } else if (comp.type === 'HEADER') {
              headerType = comp.format || 'TEXT';
              if (headerType === 'TEXT') {
                headerText = comp.text || '';
              }
            }
          }
        }

        const hasCallPerm = (metaTpl.components || []).some(c => c.type === 'call_permission_request' || c.type === 'CALL_PERMISSION_REQUEST');
        const subCategory = hasCallPerm ? 'CALLING_PERMISSION_REQUEST' : 'DEFAULT';
        const localTpl = existingByName.get(name);

        if (localTpl) {
          const updateFields = {
            status,
            health,
            body: body || localTpl.body,
            footer: footer || localTpl.footer,
            header: {
              type: headerType,
              text: headerText || (localTpl.header?.text || '')
            },
            buttons: buttons.length > 0 ? buttons : localTpl.buttons,
            category: metaTpl.category || localTpl.category,
            subCategory,
            language: metaTpl.language || localTpl.language,
            wabaId: setting.businessAccountId,
            parameterFormat: metaTpl.parameter_format ? metaTpl.parameter_format.toLowerCase() : 'positional',
            components: metaTpl.components || [],
            metaStatus: status,
            lastSyncedAt: now,
            updatedAt: now
          };

          if (metaTpl.id) {
            updateFields.templateId = metaTpl.id;
            updateFields.metaTemplateId = metaTpl.id;
          }
          if (hasCallPerm) {
            updateFields.type = 'CALL_PERMISSION';
          }
          if (metaTpl.quality_score) {
            updateFields.qualityRating = metaTpl.quality_score.score;
          }
          if (metaTpl.rejected_reason) {
            updateFields.rejectionReason = metaTpl.rejected_reason;
          }

          bulkOps.push({
            updateOne: {
              filter: { _id: localTpl._id },
              update: { $set: updateFields }
            }
          });
          updatedCount++;
        } else {
          const newDoc = {
            userId: req.user._id,
            name,
            category: metaTpl.category || 'MARKETING',
            subCategory,
            language: metaTpl.language || 'en_US',
            type: hasCallPerm ? 'CALL_PERMISSION' : (headerType === 'NONE' ? 'TEXT' : headerType),
            status,
            health,
            header: {
              type: headerType,
              text: headerText
            },
            body,
            footer,
            buttons,
            templateId: metaTpl.id,
            wabaId: setting.businessAccountId,
            metaTemplateId: metaTpl.id,
            parameterFormat: metaTpl.parameter_format ? metaTpl.parameter_format.toLowerCase() : 'positional',
            components: metaTpl.components || [],
            metaStatus: status,
            qualityRating: metaTpl.quality_score?.score || 'UNKNOWN',
            rejectionReason: metaTpl.rejected_reason || undefined,
            lastSyncedAt: now,
            createdAt: now,
            updatedAt: now
          };

          bulkOps.push({
            insertOne: { document: newDoc }
          });
          existingByName.set(name, newDoc);
          createdCount++;
        }
      }

      if (bulkOps.length > 0) {
        await Template.bulkWrite(bulkOps, { ordered: false });
      }

      console.log(`[TEMPLATE SYNC] Sync complete. Updated: ${updatedCount}, Created: ${createdCount}`);
      const localTemplatesList = await Template.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
      res.json(localTemplatesList);
    } catch (err) {
      const errorDetails = err.response?.data?.error?.message || err.message;
      console.error('[TEMPLATE SYNC] Failed to sync templates:', errorDetails);
      res.status(500).json({ error: `Meta API Sync Error: ${errorDetails}` });
    }
  }

  /**
   * Update template locally
   * PUT /api/templates/:id
   */
  async updateTemplate(req, res) {
    const { category, language, body, footer, buttons, header, bodySamples, headerSamples, parameterFormat } = req.body;
    try {
      const template = await Template.findOne({ _id: req.params.id, userId: req.user._id });
      if (!template) {
        return res.status(404).json({ error: 'Template not found' });
      }

      const finalCategory = category || template.category;
      const finalLanguage = language || template.language;
      const isAuthCategory = finalCategory?.toUpperCase() === 'AUTHENTICATION';
      let finalBody = body || template.body;
      let finalFooter = footer !== undefined ? footer : template.footer;
      let finalButtons = buttons !== undefined ? buttons : template.buttons;
      const finalParameterFormat = isAuthCategory ? 'positional' : (parameterFormat || template.parameterFormat || 'positional');

      const authConfig = isAuthCategory
        ? buildAuthenticationTemplateConfig({
            language: finalLanguage,
            addSecurityRecommendation: req.body.addSecurityRecommendation !== undefined ? !!req.body.addSecurityRecommendation : !!template.addSecurityRecommendation,
            codeExpirationMinutes: req.body.codeExpirationMinutes !== undefined ? req.body.codeExpirationMinutes : template.codeExpirationMinutes
          })
        : null;

      if (isAuthCategory) {
        finalBody = authConfig.body;
        finalFooter = authConfig.footer;
        finalButtons = authConfig.defaultButtons;
      }

      if (finalCategory?.toUpperCase() !== 'AUTHENTICATION' && finalBody) {
        if (/^\s*\{\{[a-zA-Z0-9_]+\}\}/.test(finalBody)) {
          return res.status(400).json({ error: 'Template body cannot start with a variable placeholder (e.g., {{1}}). Please add some introductory text first.' });
        }
        if (/\{\{[a-zA-Z0-9_]+\}\}\s*$/.test(finalBody)) {
          return res.status(400).json({ error: 'Template body cannot end with a variable placeholder (e.g., {{1}}). Please add some closing text after it.' });
        }
      }

      // Check Meta configuration
      const setting = await Setting.findOne({ userId: req.user._id });
      if (!setting) {
        return res.status(400).json({ error: 'Meta WhatsApp credentials are not configured. Go to Settings tab first.' });
      }

      const isMock = setting.accessToken.startsWith('test_') || setting.accessToken.startsWith('mock_');
      let headerHandle = template.header?.handle || null;
      let headerType = header?.type || template.header?.type || 'NONE';
      const headerText = header?.text || template.header?.text || '';

      // Sample media upload handling if updated file is supplied
      if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType) && header?.file) {
        console.log(`[TEMPLATE UPDATE] Processing sample media upload for header type: ${headerType}`);
        const fileData = header.file;
        const fileName = header.fileName || 'sample_file';

        let buffer;
        let mimeType = 'image/png';
        if (headerType === 'IMAGE') mimeType = 'image/png';
        else if (headerType === 'VIDEO') mimeType = 'video/mp4';
        else if (headerType === 'DOCUMENT') mimeType = 'application/pdf';

        let base64Content = fileData;
        if (fileData.startsWith('data:')) {
          const commaIdx = fileData.indexOf(',');
          if (commaIdx !== -1) {
            base64Content = fileData.substring(commaIdx + 1);
            const prefix = fileData.substring(0, commaIdx);
            const parts = prefix.split(';');
            if (parts.length > 0) {
              mimeType = parts[0].replace('data:', '') || mimeType;
            }
          }
        }
        buffer = Buffer.from(base64Content, 'base64');

        if (headerType === 'VIDEO') {
          try {
            const tempInputPath = path.join(uploadsDir, `temp_template_input_${Date.now()}.mp4`);
            fs.writeFileSync(tempInputPath, buffer);
            const transcodeResult = await ensureH264Video(tempInputPath);
            if (transcodeResult) {
              buffer = fs.readFileSync(tempInputPath);
            }
            if (fs.existsSync(tempInputPath)) {
              fs.unlinkSync(tempInputPath);
            }
          } catch (transcodeErr) {
            console.error('[TEMPLATE UPDATE] Failed to transcode video sample:', transcodeErr.message);
          }
        }

        if (isMock) {
          headerHandle = 'mock_file_handle_123456';
          console.log(`[TEMPLATE UPDATE] Mock token detected. Skipping Meta upload, assigned mock handle: ${headerHandle}`);
        } else {
          console.log(`[TEMPLATE UPDATE] Initializing resumable upload session with Meta...`);
          const initUrl = `https://graph.facebook.com/v25.0/${setting.appId}/uploads?file_name=${encodeURIComponent(fileName)}&file_length=${buffer.length}&file_type=${encodeURIComponent(mimeType)}`;
          const initRes = await axios.post(initUrl, {}, {
            headers: { Authorization: `Bearer ${setting.accessToken}` }
          });
          const uploadSessionId = initRes.data?.id;

          if (!uploadSessionId) {
            throw new Error('Failed to retrieve upload session ID from Meta');
          }

          console.log(`[TEMPLATE UPDATE] Uploading sample media bytes to session ID: ${uploadSessionId}...`);
          const uploadUrl = `https://graph.facebook.com/v25.0/${uploadSessionId}`;
          const uploadRes = await axios.post(uploadUrl, buffer, {
            headers: {
              Authorization: `OAuth ${setting.accessToken}`,
              'Content-Type': mimeType
            }
          });
          headerHandle = uploadRes.data?.h;
          console.log(`[TEMPLATE UPDATE] Resumable upload complete. Handle: ${headerHandle}`);
        }
      }

      // Build components payload
      let components = [];

      if (isAuthCategory) {
        components = authConfig.metaComponents;
      } else {
        const uniqueBodyVars = Array.from(new Set(finalBody.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [])).map(v => v.replace(/[\{\}]/g, '').trim());
        const bodyVarsCount = uniqueBodyVars.length;
        let bodyTextSamples = [];
        let bodyTextNamedParams = [];

        if (bodyVarsCount > 0) {
          const frontendSamples = bodySamples || [];
          for (let i = 0; i < bodyVarsCount; i++) {
            const sampleVal = frontendSamples[i] || `SampleVal${i + 1}`;
            bodyTextSamples.push(sampleVal);
            bodyTextNamedParams.push({
              param_name: uniqueBodyVars[i],
              example: sampleVal
            });
          }
        }

        let headerTextSamples = [];
        let headerTextNamedParams = [];
        let headerVarsCount = 0;
        if (headerType === 'TEXT' && headerText) {
          const uniqueHeaderVars = Array.from(new Set(headerText.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [])).map(v => v.replace(/[\{\}]/g, '').trim());
          headerVarsCount = uniqueHeaderVars.length;
          if (headerVarsCount > 0) {
            const frontendHeaderSamples = headerSamples || [];
            for (let i = 0; i < headerVarsCount; i++) {
              const sampleVal = frontendHeaderSamples[i] || `HeaderSampleVal${i + 1}`;
              headerTextSamples.push(sampleVal);
              headerTextNamedParams.push({
                param_name: uniqueHeaderVars[i],
                example: sampleVal
              });
            }
          }
        }

        if (headerType !== 'NONE') {
          let headerComponent = {
            type: 'HEADER',
            format: headerType === 'TEXT' ? 'TEXT' : headerType
          };
          if (headerType === 'TEXT') {
            headerComponent.text = headerText;
            if (headerVarsCount > 0) {
              if (finalParameterFormat === 'named') {
                headerComponent.example = {
                  header_text_named_params: headerTextNamedParams
                };
              } else {
                headerComponent.example = {
                  header_text: headerTextSamples
                };
              }
            }
          } else if (headerHandle) {
            headerComponent.example = {
              header_handle: headerHandle
            };
          }
          components.push(headerComponent);
        }

        let bodyComponent = {
          type: 'BODY',
          text: finalBody
        };
        if (bodyVarsCount > 0) {
          if (finalParameterFormat === 'named') {
            bodyComponent.example = {
              body_text_named_params: bodyTextNamedParams
            };
          } else {
            bodyComponent.example = {
              body_text: [bodyTextSamples]
            };
          }
        }
        components.push(bodyComponent);

        if (finalFooter) {
          components.push({
            type: 'FOOTER',
            text: finalFooter
          });
        }

        if (finalButtons && Array.isArray(finalButtons) && finalButtons.length > 0) {
          const buttonResult = processAndFormatTemplateButtons(finalButtons);
          if (buttonResult.error) {
            return res.status(400).json({ error: buttonResult.error });
          }
          finalButtons = buttonResult.sortedButtons;
          components.push({
            type: 'BUTTONS',
            buttons: buttonResult.metaButtons
          });
        }
      }

      // Submit update to Meta if not mock and template exists on Meta
      let metaStatus = 'PENDING';
      let storedComponents = components;
      if (template.templateId) {
        if (isMock) {
          console.log(`[TEMPLATE UPDATE] Mock token detected. Skipping Facebook API update.`);
        } else {
          console.log(`[TEMPLATE UPDATE] Submitting update to Meta for template ID: ${template.templateId}...`);
          const metaUpdateUrl = `https://graph.facebook.com/v25.0/${template.templateId}`;
          const metaRes = await axios.post(metaUpdateUrl, {
            category: finalCategory.toUpperCase(),
            components
          }, {
            headers: {
              Authorization: `Bearer ${setting.accessToken}`,
              'Content-Type': 'application/json'
            }
          });
          console.log(`[TEMPLATE UPDATE] Meta Update Response:`, JSON.stringify(metaRes.data, null, 2));

          // Fetch the updated template status & normalized components from Meta
          try {
            const metaGetUrl = `https://graph.facebook.com/v25.0/${template.templateId}?fields=id,status,category,components`;
            const getRes = await axios.get(metaGetUrl, {
              headers: { Authorization: `Bearer ${setting.accessToken}` }
            });
            metaStatus = getRes.data?.status || 'PENDING';
            if (Array.isArray(getRes.data?.components) && getRes.data.components.length > 0) {
              storedComponents = getRes.data.components;
              const parsedMetaButtons = parseMetaTemplateButtons(getRes.data.components, finalCategory);
              if (parsedMetaButtons.length > 0) {
                finalButtons = parsedMetaButtons;
              }
            }
            console.log(`[TEMPLATE UPDATE] Fetched updated Meta status:`, metaStatus);
          } catch (getErr) {
            console.warn(`[TEMPLATE UPDATE] Warning: Failed to fetch updated status from Meta:`, getErr.message);
          }
        }
      }

      // Update local db template fields
      template.category = finalCategory;
      template.language = finalLanguage;
      template.body = finalBody;
      template.footer = finalFooter;
      template.buttons = finalButtons;
      template.parameterFormat = finalParameterFormat;
      template.components = storedComponents;
      template.header = {
        type: headerType,
        text: headerText,
        handle: headerHandle
      };
      template.status = metaStatus.toUpperCase();
      template.metaStatus = metaStatus.toUpperCase();
      template.lastSyncedAt = new Date();

      if (finalCategory?.toUpperCase() === 'AUTHENTICATION') {
        template.addSecurityRecommendation = req.body.addSecurityRecommendation !== undefined ? !!req.body.addSecurityRecommendation : template.addSecurityRecommendation;
        template.codeExpirationMinutes = req.body.codeExpirationMinutes ? Number(req.body.codeExpirationMinutes) : template.codeExpirationMinutes;
        template.messageSendTtlSeconds = req.body.messageSendTtlSeconds ? Number(req.body.messageSendTtlSeconds) : template.messageSendTtlSeconds;
        template.hasCustomValidityPeriod = req.body.hasCustomValidityPeriod !== undefined ? !!req.body.hasCustomValidityPeriod : template.hasCustomValidityPeriod;
      }

      await template.save();
      console.log(`[TEMPLATE UPDATE] Successfully updated template ID: ${template._id} status: ${template.status}`);
      res.json(template);
    } catch (err) {
      const errorDetails = err.response?.data?.error?.message || err.message;
      console.error(
        '[TEMPLATE UPDATE] Full Meta Update Error:',
        JSON.stringify(err.response?.data, null, 2)
      );
      res.status(500).json({ error: `Meta API Error: ${errorDetails}` });
    }
  }

  /**
   * Delete template
   * DELETE /api/templates/:id
   */
  async deleteTemplate(req, res) {
    try {
      const template = await Template.findOne({ _id: req.params.id, userId: req.user._id });
      if (!template) {
        return res.status(404).json({ error: 'Template not found' });
      }

      if (template.templateId) {
        const setting = await Setting.findOne({ userId: req.user._id });
        if (setting) {
          console.log(`[TEMPLATE DELETE] Attempting to delete template "${template.name}" on Meta...`);
          try {
            const deleteUrl = `https://graph.facebook.com/v25.0/${setting.businessAccountId}/message_templates?name=${template.name}`;
            await axios.delete(deleteUrl, {
              headers: { Authorization: `Bearer ${setting.accessToken}` }
            });
            console.log(`[TEMPLATE DELETE] Successfully deleted template "${template.name}" on Meta.`);
          } catch (metaErr) {
            const errorMsg = metaErr.response?.data?.error?.message || metaErr.message;
            console.warn(`[TEMPLATE DELETE] Warning: Failed to delete on Meta: ${errorMsg}`);
          }
        }
      }

      await Template.deleteOne({ _id: req.params.id });
      res.json({ message: 'Template deleted successfully' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  /**
   * Get all predefined templates created by admins
   * GET /api/templates/predefined
   */
  async getPredefinedTemplates(req, res) {
    try {
      const [adminUsers, admins] = await Promise.all([
        User.find({ role: 'admin' }, '_id').lean(),
        Admin.find({}, '_id').lean()
      ]);

      const allAdminIds = [
        ...adminUsers.map(u => u._id),
        ...admins.map(a => a._id)
      ];

      const templates = await Template.find({ userId: { $in: allAdminIds } }).sort({ createdAt: -1 }).lean();
      res.json(templates);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
}

const templateController = new TemplateController();
templateController._helpers = {
  buildAuthenticationTemplateConfig,
  parseMetaTemplateButtons,
  processAndFormatTemplateButtons
};

module.exports = templateController;
