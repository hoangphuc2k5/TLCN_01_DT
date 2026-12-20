const { FEE_STATUS } = require('../../../config/constants/status.config');

// Kept separate from gateway I/O so all balance states can be verified directly.
const refreshInvoiceStatus = invoice => {
  if (invoice.paidAmount <= 0) {
    invoice.status = new Date(invoice.dueDate) < new Date() ? FEE_STATUS.OVERDUE : FEE_STATUS.UNPAID;
  } else if (invoice.paidAmount >= invoice.amount) {
    invoice.status = FEE_STATUS.PAID;
  } else {
    invoice.status = FEE_STATUS.PARTIAL;
  }
  return invoice;
};

module.exports = { refreshInvoiceStatus };
