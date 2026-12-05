class MetaError extends Error {
  constructor(message, code = 'META_ERROR', status = 400, originalError = null) {
    super(message);
    this.name = 'MetaError';
    this.code = code;
    this.status = status;
    this.originalError = originalError;
  }
}

class MetaInvalidCatalogError extends MetaError {
  constructor(message = 'Invalid or unlinked Meta Catalog ID.', originalError = null) {
    super(message, 'META_INVALID_CATALOG', 400, originalError);
  }
}

class MetaInvalidProductError extends MetaError {
  constructor(message = 'Invalid product SKU or retailer ID.', originalError = null) {
    super(message, 'META_INVALID_PRODUCT', 400, originalError);
  }
}

class MetaTemplateNotApprovedError extends MetaError {
  constructor(message = 'Template is not approved by Meta yet.', originalError = null) {
    super(message, 'META_TEMPLATE_NOT_APPROVED', 400, originalError);
  }
}

class ValidationError extends Error {
  constructor(message, field = null) {
    super(message);
    this.name = 'ValidationError';
    this.code = 'VALIDATION_ERROR';
    this.field = field;
    this.status = 400;
  }
}

module.exports = {
  MetaError,
  MetaInvalidCatalogError,
  MetaInvalidProductError,
  MetaTemplateNotApprovedError,
  ValidationError
};
