# Phase 2.6 - Thanh toan hoc phi online (8.4)

Branch: `feat/phase2-online-payments`.

- Added `OnlinePayment` intent model with provider/order idempotency, expiry and webhook metadata.
- Added gateway adapter registry for `MOCK` and signed VNPay redirect. VNPay merchant credentials are configured per school and encrypted at rest; platform environment configuration contains only gateway URLs and the encryption key.
- Added HMAC webhook verification, amount validation and an atomic MongoDB transaction that marks the intent paid, updates the invoice and creates one `Payment` with method `ONLINE`.
- Repeated callbacks and repeated client request ids return the existing result without double charging the invoice.
- Added student/parent permission `PAY_ONLINE`, API routes and a payment action in the fees page.

Validation: `node --test test/online-payment.test.js` -> **2/2**; `npm run build` -> passed. The test covers student and parent scope, invalid signatures, webhook replay and exactly-once invoice/payment updates.

MOCK is intended for local/E2E use. A school must configure its own VNPay merchant before checkout is available. See [VNPay configuration per school](../deployment/phase2-vnpay-per-school.md). MoMo is not enabled for school checkout until per-school merchant settings are implemented.
