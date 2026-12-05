/**
 * Checks error messages from Meta API and returns a JSON string containing
 * both a user-friendly message (friendly) and the raw technical error message (raw).
 */
function getDisplayError(errorMsg, defaultMsg, isDev) {
  let friendlyMsg = defaultMsg;
  let rawMsg = errorMsg || defaultMsg;

  const lower = rawMsg.toLowerCase();
  
  const isInvalidRecipient =
    lower.includes('recipient_type or to is invalid') ||
    lower.includes("parameter 'to' is invalid") ||
    lower.includes('not a valid whatsapp user') ||
    lower.includes('param recipient_type') ||
    (lower.includes('invalid') && (lower.includes('recipient') || lower.includes("parameter 'to'")));

  const isInvalidLanguage =
    lower.includes("template['language']['code'] is invalid") ||
    lower.includes('language code is invalid') ||
    (lower.includes('template') && lower.includes('language') && lower.includes('invalid'));

  const isEcoHealth =
    lower.includes('ecosystem health') ||
    lower.includes('eco health') ||
    lower.includes("can't be sent on this number") ||
    lower.includes("cannot be sent to this number") ||
    lower.includes("ecosystem");

  const isTimeout =
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('network');

  const isCatalogParamError =
    lower.includes('131009') ||
    lower.includes('catalog_id') ||
    lower.includes('product_retailer_id') ||
    (lower.includes('catalog') && (lower.includes('not connected') || lower.includes('not linked')));

  const isGeneralParamError =
    lower.includes('parameter value is not valid') ||
    lower.includes('param is invalid') ||
    lower.includes('parameter is invalid');

  if (isInvalidRecipient) {
    friendlyMsg = "Invalid recipient phone number. Please ensure the international number includes the correct country code (e.g. +1 for US/Canada, +44 for UK, +91 for India) without leading 0s or special characters, and that the number is active on WhatsApp.";
  } else if (isInvalidLanguage) {
    friendlyMsg = "Template language mismatch: The selected template language code is not registered or approved in Meta Business Manager for this template.";
  } else if (isEcoHealth) {
    friendlyMsg = "The sending limit from Meta for this number has been reached. Please try sending a template to this number again after some time (1 day / 1 week / 1 month).";
  } else if (isTimeout) {
    friendlyMsg = "Failed to send due to a network/timeout issue. Please check your internet connection or Meta API status and try again.";
  } else if (isCatalogParamError) {
    friendlyMsg = "Meta Catalog Error (#131009): The product SKU or Catalog ID is invalid or not connected to your WhatsApp Business Account in Meta Commerce Manager. Please verify your Meta Settings & Commerce Catalog integration.";
  } else if (isGeneralParamError) {
    friendlyMsg = "Invalid parameter in WhatsApp message request. Please verify the recipient phone number format, country code, or message template parameters.";
  }

  return JSON.stringify({
    friendly: friendlyMsg,
    raw: rawMsg
  });
}

module.exports = { getDisplayError };
