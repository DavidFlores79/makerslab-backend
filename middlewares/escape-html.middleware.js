// Escapes "<" in every string of the body and the query, so stored text can't be rendered as HTML
const escapeHtml = (value) => JSON.parse(JSON.stringify(value).replace(/</g, '&lt;'));

const escapeInput = (req, res, next) => {
  if (req.body) req.body = escapeHtml(req.body);
  if (req.query) req.query = escapeHtml(req.query);
  next();
};

module.exports = { escapeInput };
