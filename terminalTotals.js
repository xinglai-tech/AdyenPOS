'use strict';

// Reading the answers to the shift requests: Login, Logout, GetTotals and
// Reconciliation.
//
// GetTotals and Reconciliation both answer with a TransactionTotals array, one
// entry per group the terminal kept apart (payment instrument, card brand,
// operator, shift), each holding its own PaymentTotals lines. That is the right
// shape for a breakdown and the wrong one for "how much did this period take", so
// the lines are also folded into one figure per currency and transaction type.
//
// They are deliberately not folded any further. A net figure would mean deciding
// which transaction types count against which, and the terminal reports more of
// them than Debit and Credit; a wrong sign in a reconciliation figure is worse
// than leaving the subtraction to the person reading it.

// Three decimals covers every currency exponent in use, and is only here to keep
// binary float noise (0.1 + 0.2) out of a figure someone will compare by eye.
const round = n => Math.round(n * 1000) / 1000;

function summariseTotals(transactionTotals) {
  const byKey = new Map();
  for (const group of Array.isArray(transactionTotals) ? transactionTotals : []) {
    const currency = group?.PaymentCurrency || '';
    for (const line of Array.isArray(group?.PaymentTotals) ? group.PaymentTotals : []) {
      const transactionType = line?.TransactionType || 'Unknown';
      const key = `${currency}|${transactionType}`;
      const entry = byKey.get(key) || { currency, transactionType, count: 0, amount: 0 };
      entry.count += Number(line?.TransactionCount) || 0;
      entry.amount = round(entry.amount + (Number(line?.TransactionAmount) || 0));
      byKey.set(key, entry);
    }
  }
  return [...byKey.values()];
}

// Adyen's detail fields are form-encoded ("message=Not%20logged%20in&..."). The
// message is what a person can act on; the raw text is the fallback when there is
// no such key.
function readMessage(text) {
  if (!text) return '';
  let message = '';
  try { message = new URLSearchParams(text).get('message') || ''; } catch { /* not form-encoded */ }
  return message || text;
}

// Returns '' when the request succeeded. Anything else is a refusal, including an
// answer with no Response object at all: Adyen rejects a malformed or unroutable
// request with a body that is not a SaleToPOIResponse, and that must not read as
// a success just because nothing in it says Failure.
function describeServiceFailure(data, responseKey) {
  const response = data?.SaleToPOIResponse?.[responseKey]?.Response;
  if (response?.Result === 'Success') return '';

  if (response) {
    return [response.ErrorCondition, readMessage(response.AdditionalResponse)].filter(Boolean).join(': ') || 'Unknown error';
  }

  const rejection = data?.SaleToPOIRequest?.EventNotification;
  return readMessage(rejection?.EventDetails)
    || rejection?.EventToNotify
    || data?.message
    || data?.error
    || (typeof data?.raw === 'string' && data.raw)
    || 'No answer from the terminal';
}

module.exports = { summariseTotals, describeServiceFailure };
