// GetTotals and Reconciliation report one entry per group the terminal kept apart.
// The dialog leads with a figure per currency and transaction type, so what is
// pinned down here is that the folding adds what it should and nothing else, and
// that an answer which is not a success is never read as one.
const test = require('node:test');
const assert = require('node:assert');
const { summariseTotals, describeServiceFailure } = require('../terminalTotals');

function group(extra) {
  return { PaymentInstrumentType: 'Card', PaymentCurrency: 'EUR', CardBrand: 'mc', PaymentTotals: [], ...extra };
}

test('lines of the same currency and type are added across groups', () => {
  const summary = summariseTotals([
    group({ PaymentTotals: [{ TransactionType: 'Debit', TransactionCount: 1, TransactionAmount: 100.99 }] }),
    group({ CardBrand: 'visa', PaymentTotals: [{ TransactionType: 'Debit', TransactionCount: 51, TransactionAmount: 1841.52 }] })
  ]);
  assert.deepEqual(summary, [{ currency: 'EUR', transactionType: 'Debit', count: 52, amount: 1942.51 }]);
});

test('debits and credits are kept apart rather than netted', () => {
  const summary = summariseTotals([group({
    PaymentTotals: [
      { TransactionType: 'Debit', TransactionCount: 3, TransactionAmount: 30 },
      { TransactionType: 'Credit', TransactionCount: 1, TransactionAmount: 10 }
    ]
  })]);
  assert.deepEqual(summary.map(s => [s.transactionType, s.amount]), [['Debit', 30], ['Credit', 10]]);
});

test('currencies are never added together', () => {
  const line = { TransactionType: 'Debit', TransactionCount: 1, TransactionAmount: 5 };
  const summary = summariseTotals([
    group({ PaymentTotals: [line] }),
    group({ PaymentCurrency: 'SGD', PaymentTotals: [line] })
  ]);
  assert.deepEqual(summary.map(s => s.currency), ['EUR', 'SGD']);
});

test('float noise does not reach the figure', () => {
  const summary = summariseTotals([group({
    PaymentTotals: [
      { TransactionType: 'Debit', TransactionCount: 1, TransactionAmount: 0.1 },
      { TransactionType: 'Debit', TransactionCount: 1, TransactionAmount: 0.2 }
    ]
  })]);
  assert.equal(summary[0].amount, 0.3);
});

test('a period with no transactions summarises to nothing', () => {
  assert.deepEqual(summariseTotals(undefined), []);
  assert.deepEqual(summariseTotals([]), []);
});

test('a success has no failure text', () => {
  const data = { SaleToPOIResponse: { LoginResponse: { Response: { Result: 'Success' } } } };
  assert.equal(describeServiceFailure(data, 'LoginResponse'), '');
});

test('a failure names the error condition and the message', () => {
  const data = { SaleToPOIResponse: { GetTotalsResponse: { Response: {
    Result: 'Failure', ErrorCondition: 'LoggedOut', AdditionalResponse: 'message=Not%20logged%20in'
  } } } };
  assert.equal(describeServiceFailure(data, 'GetTotalsResponse'), 'LoggedOut: Not logged in');
});

test('an answer that is not a response at all is a failure', () => {
  assert.equal(describeServiceFailure({ raw: 'Unauthorized', status: 401 }, 'LoginResponse'), 'Unauthorized');
  assert.equal(describeServiceFailure({}, 'LoginResponse'), 'No answer from the terminal');
  const rejected = { SaleToPOIRequest: { EventNotification: { EventToNotify: 'Reject', EventDetails: 'message=Did+not+receive+a+response+from+the+POI.' } } };
  assert.equal(describeServiceFailure(rejected, 'LoginResponse'), 'Did not receive a response from the POI.');
});
