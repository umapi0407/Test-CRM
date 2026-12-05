const logger = require('./logger');

/**
 * Utility to validate template requirements and construct compliant Meta WhatsApp API components.
 */
class TemplateValidator {
  /**
   * Count expected body parameters (e.g. {{1}}, {{2}}) in body string
   */
  countBodyParameters(bodyText) {
    if (!bodyText || typeof bodyText !== 'string') return 0;
    const matches = bodyText.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
    const unique = Array.from(new Set(matches));
    
    // If all are numeric, we can do the max index logic for safety
    const isAllNumeric = unique.every(m => /\{\{\d+\}\}/.test(m));
    if (isAllNumeric && unique.length > 0) {
      const indices = unique.map(m => parseInt(m.replace(/\D/g, ''), 10));
      return Math.max(...indices, 0);
    }
    return unique.length;
  }

  /**
   * Validates and builds components array for Meta Graph API payload
   */
  buildMetaComponents({ template, bodyParams = [], headerParam = null, headerMediaId = null }) {
    const components = [];
    const isNamed = template.parameterFormat === 'named';
    const expectedBodyParamCount = this.countBodyParameters(template.body);

    logger.info(`[TEMPLATE VALIDATOR] Template "${template.name}" requires ${expectedBodyParamCount} body parameter(s). Header Type: ${template.header?.type || 'NONE'}, Format: ${template.parameterFormat || 'positional'}`);

    // 1. HEADER COMPONENT
    if (template.header && template.header.type !== 'NONE') {
      const hType = template.header.type.toUpperCase();
      const headerComponent = { type: 'header', parameters: [] };

      if (hType === 'TEXT' && headerParam) {
        const paramObj = {
          type: 'text',
          text: String(headerParam)
        };
        if (isNamed) {
          const headerVars = template.header.text.match(/\{\{([a-zA-Z0-9_]+)\}\}/);
          paramObj.parameter_name = headerVars ? headerVars[1].trim() : 'header_var';
        }
        headerComponent.parameters.push(paramObj);
        components.push(headerComponent);
      } else if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(hType)) {
        const paramKey = hType.toLowerCase();
        const mediaObj = {};

        if (headerMediaId) {
          mediaObj.id = headerMediaId;
        } else if (headerParam) {
          mediaObj.link = headerParam;
        }

        if (hType === 'DOCUMENT') {
          // Add default filename if not provided
          mediaObj.filename = mediaObj.filename || 'document.pdf';
        }

        if (mediaObj.id || mediaObj.link) {
          const paramObj = {
            type: paramKey,
            [paramKey]: mediaObj
          };
          if (isNamed) {
            paramObj.parameter_name = 'header_media';
          }
          headerComponent.parameters.push(paramObj);
          components.push(headerComponent);
        } else {
          logger.warn(`[TEMPLATE VALIDATOR] Template header requires ${hType} media, but no valid link or media ID was provided.`);
        }
      }
    }

    // 2. BODY COMPONENT
    // ONLY include body component if the template actually expects parameters!
    if (expectedBodyParamCount > 0) {
      const bodyComponent = { type: 'body', parameters: [] };
      const normalizedParams = Array.isArray(bodyParams) ? bodyParams : [bodyParams];
      const bodyVarsMatches = template.body.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
      const uniqueBodyVars = Array.from(new Set(bodyVarsMatches)).map(v => v.replace(/[\{\}]/g, '').trim());

      for (let i = 0; i < expectedBodyParamCount; i++) {
        const paramVal = normalizedParams[i] !== undefined && normalizedParams[i] !== null ? String(normalizedParams[i]) : ``;
        const paramObj = {
          type: 'text',
          text: paramVal
        };
        if (isNamed) {
          paramObj.parameter_name = uniqueBodyVars[i] || `body_var_${i + 1}`;
        }
        bodyComponent.parameters.push(paramObj);
      }
      components.push(bodyComponent);
    } else {
      logger.info(`[TEMPLATE VALIDATOR] Template "${template.name}" has 0 body variables. Skipping body parameters component.`);
    }

    // 3. BUTTONS (If applicable)
    const buttonComponents = this.buildButtonComponents(template, bodyParams, expectedBodyParamCount);
    components.push(...buttonComponents);

    return components;
  }

  /**
   * Builds Meta Cloud API button parameter components based on template category and button type.
   * Authentication templates require sub_type 'url' with a 'text' parameter for OTP copy-code buttons,
   * while Marketing/Utility COPY_CODE buttons use sub_type 'copy_code' with 'coupon_code'.
   */
  buildButtonComponents(template, bodyParams = [], expectedBodyParamCount = null) {
    if (!template || !Array.isArray(template.buttons) || template.buttons.length === 0) {
      return [];
    }

    const components = [];
    const isAuthentication = template.category?.toUpperCase() === 'AUTHENTICATION';
    const normalizedParams = Array.isArray(bodyParams)
      ? bodyParams
      : (bodyParams !== undefined && bodyParams !== null ? [bodyParams] : []);
    const bodyCount = expectedBodyParamCount !== null
      ? expectedBodyParamCount
      : this.countBodyParameters(template.body);

    let buttonParamIndex = bodyCount;

    const resolveButtonValue = (fallbackCoupon = '') => {
      let val = '';
      if (normalizedParams[buttonParamIndex] !== undefined && normalizedParams[buttonParamIndex] !== null) {
        val = String(normalizedParams[buttonParamIndex]);
      } else if (normalizedParams.length > 0 && normalizedParams[0] !== undefined && normalizedParams[0] !== null) {
        val = String(normalizedParams[0]);
      } else if (fallbackCoupon) {
        val = String(fallbackCoupon);
      }
      buttonParamIndex++;
      return val;
    };

    template.buttons.forEach((btn, index) => {
      if (!btn || !btn.type) return;
      const btnType = btn.type.toUpperCase();

      if (isAuthentication && ['URL', 'COPY_CODE', 'OTP'].includes(btnType)) {
        const buttonVal = resolveButtonValue();
        components.push({
          type: 'button',
          sub_type: 'url',
          index: String(index),
          parameters: [
            {
              type: 'text',
              text: buttonVal
            }
          ]
        });
      } else if (btnType === 'URL' && btn.url && /\{\{[^}]+\}\}/.test(btn.url)) {
        const buttonVal = resolveButtonValue();
        components.push({
          type: 'button',
          sub_type: 'url',
          index: String(index),
          parameters: [
            {
              type: 'text',
              text: buttonVal
            }
          ]
        });
      } else if (btnType === 'COPY_CODE') {
        const buttonVal = resolveButtonValue(btn.couponCode || '');
        components.push({
          type: 'button',
          sub_type: 'copy_code',
          index: String(index),
          parameters: [
            {
              type: 'coupon_code',
              coupon_code: buttonVal
            }
          ]
        });
      }
    });

    return components;
  }
}

module.exports = new TemplateValidator();
