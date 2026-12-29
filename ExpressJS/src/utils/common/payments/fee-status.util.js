const { FEE_STATUS } = require('../../../config/constants/status.config');

const effectiveFeeStatus = (invoice, now = new Date()) => {
  const paid = Number(invoice.paidAmount || 0);
  if (paid >= Number(invoice.amount)) return FEE_STATUS.PAID;
  if (new Date(invoice.dueDate) < now) return FEE_STATUS.OVERDUE;
  return paid > 0 ? FEE_STATUS.PARTIAL : FEE_STATUS.UNPAID;
};

// Use the same payment and deadline rules for database filters and dashboard totals.
const effectiveFeeStatusExpression = now => {
  const paid = { $ifNull: ['$paidAmount', 0] };
  return {
    $switch: {
      branches: [
        { case: { $gte: [paid, '$amount'] }, then: FEE_STATUS.PAID },
        { case: { $lt: ['$dueDate', now] }, then: FEE_STATUS.OVERDUE },
        { case: { $gt: [paid, 0] }, then: FEE_STATUS.PARTIAL },
      ],
      default: FEE_STATUS.UNPAID,
    },
  };
};

module.exports = { effectiveFeeStatus, effectiveFeeStatusExpression };
