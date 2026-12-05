# VNPay configuration per school

VNPay credentials are configured by each school's `SCHOOL_ADMIN` account in **Học phí → Cấu hình nhận thanh toán VNPay**. The school must first register its own merchant with VNPay and obtain a TMN Code and Hash Secret.

## Server setup

Set a stable 32-byte encryption key as 64 hexadecimal characters in `ExpressJS/.env` or the deployment secret store:

```dotenv
PAYMENT_CONFIG_ENCRYPTION_KEY=<64 hex characters>
VNPAY_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
VNPAY_RETURN_URL=https://<frontend-domain>/payments/vnpay-return
```

Generate a key locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Store the key in the deployment secret manager and keep a protected backup. Losing or changing it makes saved merchant secrets unreadable.

## School setup

1. Sign in as the school's principal account (`SCHOOL_ADMIN`).
2. Open **Học phí**, enter the school's VNPay TMN Code and Hash Secret, and save.
3. Register the public HTTPS IPN URL `https://<api-domain>/v1/api/online-payments/vnpay/ipn` with VNPay for that merchant.
4. Run a sandbox checkout before enabling real collections.

Each save creates a new credential version. Existing pending transactions keep referring to the version used at checkout so callbacks remain verifiable after credentials rotate. Disabling VNPay prevents new checkouts but does not invalidate callbacks for transactions already created. The API updates the system `SCHOOL_ADMIN` baseline permission automatically at startup.

If a school has no enabled VNPay configuration, checkout returns **“Trường chưa hỗ trợ thanh toán VNPay”**. There is no shared platform merchant fallback. Merchant secrets are encrypted with AES-256-GCM and never returned by the settings API.
