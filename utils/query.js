const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ?page=2&limit=10  ->  { page, limit, skip }
function paging(query, defaultLimit = 10, maxLimit = 50) {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || defaultLimit, 1), maxLimit);
  return { page, limit, skip: (page - 1) * limit };
}

// ?sort=-createdAt  ->  { createdAt: -1 }   (only whitelisted fields are accepted)
function sorting(sort, allowed, fallback = { createdAt: -1 }) {
  if (typeof sort !== "string" || !sort) return fallback;
  const desc = sort.startsWith("-");
  const field = desc ? sort.slice(1) : sort;
  return allowed.includes(field) ? { [field]: desc ? -1 : 1, _id: 1 } : fallback;
}

const pagination = (page, limit, total) => ({ page, limit, total, pages: Math.ceil(total / limit) || 1 });

module.exports = { escapeRegex, paging, sorting, pagination };
